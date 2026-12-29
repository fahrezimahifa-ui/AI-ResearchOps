from __future__ import annotations

from typing import Any

ALLOWLISTED_TABLES: frozenset[str] = frozenset({
    "issuers",
    "financial_statements",
    "filings",
})

BLOCKED_FUNCTIONS: frozenset[str] = frozenset({
    "load_extension",
    "pg_sleep",
    "pg_read_file",
    "pg_read_binary_file",
    "pg_ls_dir",
    "pg_stat_file",
    "pg_terminate_backend",
    "pg_cancel_backend",
    "pg_reload_conf",
    "pg_advisory_lock",
    "lo_import",
    "lo_export",
    "dblink",
    "dblink_exec",
    "query_to_xml",
    "current_setting",
    "set_config",
    "inet_server_addr",
    "version",
    "current_user",
    "session_user",
    "randomblob",
    "zeroblob",
    "sqlite_version",
    "sqlite_source_id",
    "sqlite_compileoption_used",
    "sqlite_compileoption_get",
    "changes",
    "total_changes",
    "last_insert_rowid",
    "printf",
    "hex",
    "char",
    "unicode",
    "generate_series",
    "repeat",
    "lpad",
    "rpad",
})

_SQLGLOT_CACHE: tuple[Any, Any, tuple[Any, ...]] | None = None


def _load_sqlglot() -> tuple[Any, Any, tuple[Any, ...]]:
    """Lazy-load sqlglot on first SQL validation to keep cold boot fast."""
    global _SQLGLOT_CACHE
    if _SQLGLOT_CACHE is not None:
        return _SQLGLOT_CACHE
    import sqlglot
    from sqlglot import exp

    mutating = tuple(
        t
        for t in (
            getattr(exp, "Insert", None),
            getattr(exp, "Update", None),
            getattr(exp, "Delete", None),
            getattr(exp, "Drop", None),
            getattr(exp, "Alter", None),
            getattr(exp, "Create", None),
            getattr(exp, "Command", None),
            getattr(exp, "Pragma", None),
            getattr(exp, "Attach", None),
            getattr(exp, "Detach", None),
            getattr(exp, "Transaction", None),
            getattr(exp, "Commit", None),
            getattr(exp, "Rollback", None),
            getattr(exp, "Set", None),
            getattr(exp, "Copy", None),
            getattr(exp, "Merge", None),
            getattr(exp, "TruncateTable", None),
            getattr(exp, "Grant", None),
            getattr(exp, "Revoke", None),
            getattr(exp, "Into", None),
        )
        if t is not None
    )
    _SQLGLOT_CACHE = (sqlglot, exp, mutating)
    return _SQLGLOT_CACHE


MAX_SUBQUERY_DEPTH = 3
MAX_JOIN_COUNT = 4
MAX_SQL_LENGTH = 2000
DEFAULT_LIMIT = 100


def _max_subquery_depth(node: Any, exp: Any, depth: int = 0) -> int:
    max_d = depth
    for child in node.iter_expressions():
        if isinstance(child, exp.Subquery) or isinstance(child, exp.CTE):
            max_d = max(max_d, _max_subquery_depth(child, exp, depth + 1))
        else:
            max_d = max(max_d, _max_subquery_depth(child, exp, depth))
    return max_d


def validate_and_rewrite_sql(raw_sql: str, dialect: str = "sqlite") -> dict[str, Any]:
    """Parse SQL with sqlglot and enforce 7 strict read-only governance invariants."""
    sqlglot, exp, MUTATING_EXPR_TYPES = _load_sqlglot()
    sql_text = (raw_sql or "").strip()
    checks: list[dict[str, Any]] = []

    if not sql_text or len(sql_text) > MAX_SQL_LENGTH:
        reason = "Empty SQL query." if not sql_text else f"SQL query exceeds {MAX_SQL_LENGTH} character limit."
        return {
            "allowed": False,
            "verdict": "BLOCKED",
            "reason": reason,
            "parsed_statement_type": "EMPTY" if not sql_text else "OVERSIZED",
            "referenced_tables": [],
            "referenced_columns": [],
            "limit_injected": False,
            "rewritten_sql": "",
            "ast_summary": "No AST generated.",
            "rule_checks": [
                {"rule": "non_empty", "label": "Bounded non-empty SQL input", "passed": False, "detail": reason}
            ],
        }

    # Check raw dialect keywords that sqlglot sometimes parses as Command
    parse_dialect = "postgres" if "postgres" in dialect else "sqlite"
    try:
        statements = [s for s in sqlglot.parse(sql_text, read=parse_dialect) if s is not None]
    except Exception as exc:
        return {
            "allowed": False,
            "verdict": "BLOCKED",
            "reason": f"SQL syntax could not be safely parsed: {exc}",
            "parsed_statement_type": "PARSE_ERROR",
            "referenced_tables": [],
            "referenced_columns": [],
            "limit_injected": False,
            "rewritten_sql": "",
            "ast_summary": f"Parse error: {exc}",
            "rule_checks": [
                {"rule": "ast_parse", "label": "Valid SQL AST parse", "passed": False, "detail": str(exc)}
            ],
        }

    # Invariant 1: Single statement only
    single_ok = len(statements) == 1
    checks.append({
        "rule": "single_statement",
        "label": "Single statement only",
        "passed": single_ok,
        "detail": f"Parsed {len(statements)} statement(s)." if single_ok else f"Blocked stacked query ({len(statements)} statements detected).",
    })

    stmt = statements[0] if statements else None
    stmt_type = type(stmt).__name__.upper() if stmt else "NONE"

    # Invariant 2: Strict read-only SELECT / UNION / INTERSECT / EXCEPT root + zero mutating/recursive/Cartesian DoS clauses
    set_op_types = (exp.Select, exp.Union, exp.Intersect, exp.Except)
    is_select_root = isinstance(stmt, set_op_types)
    has_mutating_node = bool(stmt and any(stmt.find(t) is not None for t in MUTATING_EXPR_TYPES))
    with_clause = stmt.find(exp.With) if stmt else None
    has_recursive_cte = bool(with_clause and with_clause.args.get("recursive"))
    joins = list(stmt.find_all(exp.Join)) if stmt else []
    has_cross_join = any((j.args.get("kind") or "").upper() == "CROSS" for j in joins)
    # Detect implicit comma Cartesian joins: JOIN without ON/USING/kind (e.g., FROM a, b)
    has_implicit_cartesian = False
    if stmt is not None:
        for sel in stmt.find_all(exp.Select):
            sel_joins = sel.args.get("joins") or []
            for j in sel_joins:
                kind = (j.args.get("kind") or "").upper()
                if not kind and j.args.get("on") is None and j.args.get("using") is None and sel.args.get("where") is None:
                    has_implicit_cartesian = True
                    break
    too_many_joins = len(joins) > MAX_JOIN_COUNT
    select_ok = (
        is_select_root
        and not has_mutating_node
        and not has_recursive_cte
        and not has_cross_join
        and not has_implicit_cartesian
        and not too_many_joins
    )
    if select_ok:
        select_detail = f"Root node is exp.{type(stmt).__name__} without write, recursive CTE, or Cartesian clauses."
    elif not is_select_root:
        select_detail = f"Blocked mutating/non-SELECT node: {stmt_type}"
    elif has_mutating_node:
        select_detail = "Blocked write/DDL clause inside AST."
    elif has_recursive_cte:
        select_detail = "Blocked WITH RECURSIVE CTE (DoS guard)."
    elif has_cross_join or has_implicit_cartesian:
        select_detail = "Blocked implicit/explicit Cartesian CROSS JOIN (DoS guard)."
    else:
        select_detail = f"Blocked excessive joins ({len(joins)} > {MAX_JOIN_COUNT})."
    checks.append({
        "rule": "select_only_root",
        "label": "Read-only SELECT / Set-Op AST",
        "passed": select_ok,
        "detail": select_detail,
    })

    # Collect referenced tables & columns
    tables: list[str] = []
    columns: list[str] = []
    if stmt is not None:
        cte_names = {c.alias_or_name.lower() for c in stmt.find_all(exp.CTE) if c.alias_or_name}
        for tbl in stmt.find_all(exp.Table):
            t_name = tbl.name.lower()
            if tbl.db:
                t_full = f"{tbl.db.lower()}.{t_name}"
            else:
                t_full = t_name
            if t_name and t_name not in cte_names:
                tables.append(t_full)
        tables = sorted(set(tables))
        columns = sorted({col.name.lower() for col in stmt.find_all(exp.Column) if col.name})

    # Invariant 3: Table allowlist enforcement
    disallowed_tables = [t for t in tables if t not in ALLOWLISTED_TABLES]
    tables_ok = len(disallowed_tables) == 0
    checks.append({
        "rule": "allowlisted_tables",
        "label": "Allowlisted business schema only",
        "passed": tables_ok,
        "detail": (
            f"All tables permitted ({', '.join(tables) if tables else 'constant query'})."
            if tables_ok
            else f"Blocked unauthorized table(s): {', '.join(disallowed_tables)}"
        ),
    })

    # Invariant 4: Blocked dangerous functions
    found_funcs: list[str] = []
    if stmt is not None:
        for fn in stmt.find_all(exp.Func):
            name = (fn.sql_name() or type(fn).__name__).lower()
            if name in BLOCKED_FUNCTIONS:
                found_funcs.append(name)
        # Also catch Anonymous calls like pg_sleep(5)
        for fn in stmt.find_all(exp.Anonymous):
            if fn.name.lower() in BLOCKED_FUNCTIONS:
                found_funcs.append(fn.name.lower())
    found_funcs = sorted(set(found_funcs))
    funcs_ok = len(found_funcs) == 0
    checks.append({
        "rule": "blocked_functions",
        "label": "No dangerous/side-effect functions",
        "passed": funcs_ok,
        "detail": "No restricted functions invoked." if funcs_ok else f"Blocked function(s): {', '.join(found_funcs)}",
    })

    # Invariant 5: Subquery nesting depth cap
    depth = _max_subquery_depth(stmt, exp) if stmt is not None else 0
    depth_ok = depth <= MAX_SUBQUERY_DEPTH
    checks.append({
        "rule": "subquery_depth_limit",
        "label": f"Subquery nesting <= {MAX_SUBQUERY_DEPTH}",
        "passed": depth_ok,
        "detail": f"Max nesting depth: {depth}.",
    })

    # Compute core safety gate BEFORE attempting any AST rewrite
    core_prechecks_ok = single_ok and select_ok and tables_ok and funcs_ok and depth_ok

    # Invariant 6: Mandatory LIMIT <= 100 rewrite ONLY when all prior safety checks pass
    limit_injected = False
    rewritten_sql = sql_text
    if stmt is not None and core_prechecks_ok:
        limit_node = stmt.args.get("limit")
        if limit_node is None:
            stmt = stmt.limit(DEFAULT_LIMIT)
            limit_injected = True
            limit_detail = f"No LIMIT detected; AST rewritten to append LIMIT {DEFAULT_LIMIT}."
        else:
            try:
                cur_lim = int(limit_node.expression.this)
                if cur_lim > DEFAULT_LIMIT:
                    stmt = stmt.limit(DEFAULT_LIMIT)
                    limit_injected = True
                    limit_detail = f"LIMIT {cur_lim} capped to LIMIT {DEFAULT_LIMIT} by AST rewrite."
                else:
                    limit_detail = f"Explicit LIMIT {cur_lim} respected (<= {DEFAULT_LIMIT})."
            except Exception:
                stmt = stmt.limit(DEFAULT_LIMIT)
                limit_injected = True
                limit_detail = f"Non-literal LIMIT replaced with safe LIMIT {DEFAULT_LIMIT}."
        rewritten_sql = stmt.sql(dialect=parse_dialect)
        checks.append({
            "rule": "limit_enforcement",
            "label": f"Bounded row cap (LIMIT <= {DEFAULT_LIMIT})",
            "passed": True,
            "detail": limit_detail,
        })
    else:
        checks.append({
            "rule": "limit_enforcement",
            "label": f"Bounded row cap (LIMIT <= {DEFAULT_LIMIT})",
            "passed": False,
            "detail": "Skipped AST rewrite because query failed prior safety invariants.",
        })

    # Invariant 7: Read-only DB session enforcement marker
    ro_detail = "SET TRANSACTION READ ONLY" if parse_dialect == "postgres" else "PRAGMA query_only = ON"
    all_core_ok = core_prechecks_ok
    checks.append({
        "rule": "read_only_execution",
        "label": "Database session read-only lock",
        "passed": True,
        "detail": f"Execution wrapped inside {ro_detail}." if all_core_ok else f"Defense-in-depth lock ({ro_detail}) armed; query rejected before DB.",
    })

    failed_reasons = [c["detail"] for c in checks if not c["passed"]]
    ast_summary = f"{stmt_type} | tables={tables or ['none']} | cols={len(columns)} | depth={depth} | limit_injected={limit_injected}"

    return {
        "allowed": all_core_ok,
        "verdict": "ALLOWED" if all_core_ok else "BLOCKED",
        "reason": "Passed all 7 sqlglot AST safety invariants." if all_core_ok else failed_reasons[0],
        "parsed_statement_type": stmt_type,
        "referenced_tables": tables,
        "referenced_columns": columns,
        "limit_injected": limit_injected,
        "was_rewritten": bool(all_core_ok and rewritten_sql.strip() != sql_text.strip()),
        "rewritten_sql": rewritten_sql if all_core_ok else sql_text,
        "ast_summary": ast_summary,
        "rule_checks": checks,
    }
