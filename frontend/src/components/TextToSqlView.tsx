"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Download,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";

import { apiGet, apiPost, exportUrl, fmtCell } from "@/lib/api";
import type { SqlQueryResponse, SqlSchemaResponse } from "@/lib/types";

interface Props {
  onInspectTrace: (traceId: string) => void;
  onDataMutated: () => void;
}

export default function TextToSqlView({ onInspectTrace, onDataMutated }: Props) {
  const [schema, setSchema] = useState<SqlSchemaResponse | null>(null);
  const [question, setQuestion] = useState(
    "Which Indonesian banks have the highest ROE and dividend yield in FY2025?"
  );
  const [rawSql, setRawSql] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SqlQueryResponse | null>(null);

  const runNl = useCallback(
    async (qText: string) => {
      if (!qText.trim()) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiPost<SqlQueryResponse>("/api/sql/query", {
          question: qText.trim(),
          execute: true,
        });
        setResult(res);
        setRawSql(res.input_sql);
        onDataMutated();
      } catch (err) {
        setError(err instanceof Error ? err.message : "SQL request failed.");
      } finally {
        setLoading(false);
      }
    },
    [onDataMutated]
  );

  const runRawSql = useCallback(
    async (sqlText: string) => {
      if (!sqlText.trim()) return;
      setLoading(true);
      setError(null);
      try {
        const res = await apiPost<SqlQueryResponse>("/api/sql/query", {
          raw_sql: sqlText.trim(),
          execute: true,
        });
        setResult(res);
        onDataMutated();
      } catch (err) {
        setError(err instanceof Error ? err.message : "SQL audit failed.");
      } finally {
        setLoading(false);
      }
    },
    [onDataMutated]
  );

  useEffect(() => {
    apiGet<SqlSchemaResponse>("/api/sql/schema")
      .then((s) => {
        setSchema(s);
        runNl("Which Indonesian banks have the highest ROE and dividend yield in FY2025?");
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Failed to load schema.");
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isBlocked = result?.ast_audit.verdict === "BLOCKED";

  return (
    <div className="mx-auto w-full max-w-[1320px] space-y-4 px-4 py-6 sm:px-6">
      {/* Natural Language Query Card */}
      <section className="card-surface p-5 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runNl(question);
          }}
          className="flex flex-col gap-2.5 sm:flex-row"
        >
          <div className="min-w-0 flex-1">
            <label htmlFor="nl-sql-input" className="sr-only">
              Natural language financial query
            </label>
            <input
              id="nl-sql-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a financial question to generate read-only SQL…"
              className="min-h-[42px] w-full rounded-[8px] border border-[var(--border-strong)] bg-white px-3.5 py-2 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
            />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="btn-primary inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap px-4 py-2 text-[12.5px] font-medium"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Generate SQL
            </button>
            <a
              href={exportUrl("financials")}
              className="btn-secondary inline-flex min-h-[42px] items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-[12.5px] font-medium"
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
              CSV
            </a>
          </div>
        </form>

        <div className="flex min-h-[28px] flex-wrap items-center gap-1.5">
          {schema
            ? schema.sample_questions.map((sq) => (
                <button
                  key={sq.label}
                  type="button"
                  onClick={() => {
                    setQuestion(sq.question);
                    runNl(sq.question);
                  }}
                  className="tap-press rounded-[6px] bg-[var(--bg-well)] px-2.5 py-1 text-[11.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {sq.label}
                </button>
              ))
            : null}
        </div>
      </section>

      {/* Dark Code AST SQL Console */}
      <section className="overflow-hidden rounded-[16px] border border-zinc-800/90 bg-[var(--bg-code)] text-zinc-100 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 bg-[var(--bg-code-bar)] px-5 py-3">
          <div className="flex items-center gap-2 text-[12px]">
            <Terminal className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.75} />
            <span className="font-mono font-medium text-zinc-100">sqlglot AST editor</span>
            <span className="hidden text-[11.5px] text-zinc-400 sm:inline">
              Read-only allowlist: issuers, financial_statements, filings
            </span>
          </div>
          <button
            type="button"
            onClick={() => runRawSql(rawSql)}
            disabled={loading || !rawSql.trim()}
            className="tap-press inline-flex min-h-[34px] items-center gap-1.5 rounded-[8px] bg-white px-3 py-1.5 text-[12px] font-medium text-zinc-950 hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
          >
            <Play className="h-3 w-3 fill-current" />
            Run SQL
          </button>
        </div>

        <div className="p-5">
          <label htmlFor="raw-sql-editor" className="sr-only">
            SQL Editor
          </label>
          <textarea
            id="raw-sql-editor"
            rows={3}
            value={rawSql}
            onChange={(e) => setRawSql(e.target.value)}
            spellCheck={false}
            className="w-full resize-y bg-transparent font-mono text-[12.5px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
        </div>

        {schema && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-800/90 bg-zinc-950/60 px-5 py-3">
            <span className="mr-1 text-[11.5px] text-zinc-400">Red-team probes</span>
            {schema.red_team_presets.map((rt) => (
              <button
                key={rt.id}
                type="button"
                data-preset={rt.id}
                onClick={() => {
                  setRawSql(rt.sql);
                  runRawSql(rt.sql);
                }}
                className="tap-press rounded-[6px] border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-rose-500/60 hover:text-rose-300 cursor-pointer"
              >
                {rt.label}
              </button>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-[10px] bg-[var(--sem-red-soft)] px-4 py-3 text-[12.5px] text-[var(--sem-red)]">
          {error}
        </div>
      )}

      {/* Asymmetric 5 / 7 Audit & Results Split */}
      {!result && loading ? (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-12" aria-busy="true">
          <div className="skeleton h-[340px] xl:col-span-5" />
          <div className="skeleton h-[340px] xl:col-span-7" />
        </div>
      ) : result ? (
        <div
          key={result.trace_id}
          className={`panel-enter grid grid-cols-1 items-start gap-3 xl:grid-cols-12 transition-opacity duration-150 ${
            loading ? "opacity-65" : "opacity-100"
          }`}
        >
          {/* AST Security Audit */}
          <section className="card-surface overflow-hidden xl:col-span-5">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-6 py-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <h2 className="text-[14.5px] font-medium text-[var(--text-primary)]">AST guard</h2>
                <span
                  className={`status-tag ${
                    isBlocked
                      ? "bg-[var(--sem-red-soft)] text-[var(--sem-red)]"
                      : "bg-[var(--sem-emerald-soft)] text-[var(--sem-emerald)]"
                  }`}
                >
                  {isBlocked ? (
                    <ShieldAlert className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                  ) : (
                    <ShieldCheck className="h-3 w-3 shrink-0" strokeWidth={1.8} />
                  )}
                  {isBlocked ? "Blocked" : "Allowed"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onInspectTrace(result.trace_id)}
                className="tap-press inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-well)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <Activity className="h-3.5 w-3.5" strokeWidth={1.7} />
                Trace
              </button>
            </div>

            <div className="space-y-3 p-6 pt-4">
              <p className={`text-[12.5px] ${isBlocked ? "font-medium text-[var(--sem-red)]" : "text-[var(--text-secondary)]"}`}>
                {result.ast_audit.reason}
              </p>

              <ul className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                {result.ast_audit.rule_checks.map((chk) => (
                  <li key={chk.rule} className="flex items-start gap-2.5 py-2.5 text-[12.5px]">
                    {chk.passed ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sem-emerald)]" strokeWidth={1.8} />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--sem-red)]" strokeWidth={1.8} />
                    )}
                    <div className="min-w-0">
                      <span className="block font-medium text-[var(--text-primary)]">{chk.label}</span>
                      <span className="block break-words text-[11.5px] text-[var(--text-muted)]">
                        {chk.detail}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Query Results */}
          <section className="card-surface overflow-hidden xl:col-span-7">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
              <h2 className="text-[14.5px] font-medium text-[var(--text-primary)]">
                {isBlocked ? "Execution prevented" : "Query results"}
              </h2>
              <span className="text-[12px] tabular-nums text-[var(--text-muted)]">
                {isBlocked ? "0 rows touched" : `${result.row_count} rows`}
              </span>
            </div>

            {isBlocked ? (
              <div className="panel-enter space-y-2.5 p-10 text-center">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sem-red-soft)]">
                  <ShieldAlert className="h-5 w-5 text-[var(--sem-red)]" strokeWidth={1.75} />
                </div>
                <p className="text-[14px] font-medium text-[var(--text-primary)]">
                  Query blocked prior to execution
                </p>
                <p className="mx-auto max-w-sm text-[12.5px] leading-relaxed text-[var(--text-muted)]">
                  The sqlglot AST validator rejected this statement before opening a database cursor. Zero rows were modified.
                </p>
              </div>
            ) : result.execution_error ? (
              <div className="p-6 text-[12.5px] text-[var(--sem-red)]">{result.execution_error}</div>
            ) : result.rows.length > 0 ? (
              <div className="desk-scroll overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-well)]/60 text-[11.5px] font-medium text-[var(--text-muted)]">
                      {result.columns.map((col) => {
                        const isNumericCol = result.rows.some((r) => typeof r[col] === "number");
                        return (
                          <th
                            key={col}
                            className={`whitespace-nowrap px-3 py-3 first:pl-6 last:pr-6 ${
                              isNumericCol ? "text-right" : "text-left"
                            }`}
                          >
                            {col}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {result.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-[var(--bg-well)]/50">
                        {result.columns.map((col) => {
                          const v = row[col];
                          const isNumericCol = result.rows.some((r) => typeof r[col] === "number");
                          return (
                            <td
                              key={col}
                              className={`whitespace-nowrap px-3 py-3 first:pl-6 last:pr-6 ${
                                isNumericCol
                                  ? "text-right tabular-nums text-[var(--text-primary)]"
                                  : col === "ticker" || col === "filing_id"
                                  ? "font-mono font-medium text-[var(--text-primary)]"
                                  : "text-[var(--text-secondary)]"
                              }`}
                            >
                              {fmtCell(col, v)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-10 text-center text-[12.5px] text-[var(--text-muted)]">
                No rows returned.
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
