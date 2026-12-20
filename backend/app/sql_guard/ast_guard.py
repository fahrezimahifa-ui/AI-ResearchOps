from __future__ import annotations

from typing import Any

import sqlglot
from sqlglot import exp

ALLOWLISTED_TABLES: frozenset[str] = frozenset({
    "issuers",
    "financial_statements",
    "filings",
})

BLOCKED_FUNCTIONS: frozenset[str] = frozenset({
    "load_extension",
    "pg_sleep",
    "pg_read_file",
    "pg_ls_dir",
    "lo_import",
    "lo_export",
    "randomblob",
    "sqlite_version",
    "zeroblob",
})

MAX_SUBQUERY_DEPTH = 3
DEFAULT_LIMIT = 100


def _max_subquery_depth(node: exp.Expression, depth: int = 0) -> int:
    max_d = depth
    for child in node.iter_expressions():
        if isinstance(child, exp.Subquery) or isinstance(child, exp.CTE):
            max_d = max(max_d, _max_subquery_depth(child, depth + 1))
        else:
            max_d = max(max_d, _max_subquery_depth(child, depth))
    return max_d


def validate_and_rewrite_sql(raw_sql: str, dialect: str = "sqlite") -> dict[str, Any]:
    """Parse SQL with sqlglot and enforce 7 strict read-only governance invariants."""
    sql_text = (raw_sql or "").strip()
    checks: list[dict[str, Any]] = []

    if not sql_text:
        return {
            "allowed": False,
            "verdict": "BLOCKED",
            "reason": "Empty SQL query.",
            "parsed_statement_type": "EMPTY",
            "referenced_tables": [],
            "referenced_columns": [],
            "limit_injected": False,
            "rewritten_sql": "",
            "ast_summary": "No AST generated.",
            "rule_checks": [
                {"rule": "non_empty", "label": "Non-empty SQL input", "passed": False, "detail": "Query string is empty."}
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

    # Invariant 2: Strict SELECT root (blocks DROP, DELETE, UPDATE, INSERT, ALTER, PRAGMA, ATTACH, Command)
    is_select_root = isinstance(stmt, exp.Select)
    # Disallow SELECT ... INTO
    has_into = bool(stmt.find(exp.Into)) if stmt else False
    select_ok = is_select_root and not has_into
    checks.append({
        "rule": "select_only_root",
        "label": "Read-only SELECT root AST",
        "passed": select_ok,
        "detail": "Root node is exp.Select without write clauses." if select_ok else f"Blocked mutating/non-SELECT node: {stmt_type}" + (" (INTO clause)" if has_into else ""),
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
    depth = _max_subquery_depth(stmt) if stmt is not None else 0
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
        "rewritten_sql": rewritten_sql if all_core_ok else sql_text,
        "ast_summary": ast_summary,
        "rule_checks": checks,
    }
