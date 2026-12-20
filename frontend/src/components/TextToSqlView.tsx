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
  const [loading, setLoading] = useState(false);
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
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load schema."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isBlocked = result?.ast_audit.verdict === "BLOCKED";

  return (
    <div className="mx-auto w-full max-w-[1240px] px-4 sm:px-6 py-6 space-y-5">
      {/* Natural Language Query Bar */}
      <div className="space-y-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runNl(question);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="flex-1 min-w-0">
            <label htmlFor="nl-sql-input" className="sr-only">
              Natural language financial query
            </label>
            <input
              id="nl-sql-input"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask a financial question to generate read-only SQL…"
              className="w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 min-h-[44px] sm:min-h-[40px] text-[13.5px] text-zinc-950 placeholder:text-zinc-400 shadow-[0_1px_2px_rgba(0,0,0,0.03)] focus:border-zinc-400 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={loading}
              aria-busy={loading}
              className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 min-h-[44px] sm:min-h-[40px] text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              Generate SQL
            </button>
            <a
              href={exportUrl("financials")}
              className="btn-press inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 min-h-[44px] sm:min-h-[40px] text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </a>
          </div>
        </form>

        {schema && (
          <div className="flex flex-wrap items-center gap-1">
            {schema.sample_questions.map((sq) => (
              <button
                key={sq.label}
                type="button"
                onClick={() => {
                  setQuestion(sq.question);
                  runNl(sq.question);
                }}
                className="rounded-md px-2.5 py-1 text-xs text-zinc-500 hover:bg-zinc-200/60 hover:text-zinc-950 transition-colors cursor-pointer"
              >
                {sq.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Vercel-Style Dark Code SQL Console */}
      <div className="rounded-xl border border-zinc-800 bg-code text-zinc-100 overflow-hidden shadow-[0_2px_10px_rgba(0,0,0,0.08)]">
        <div className="px-4 py-2.5 bg-code-bar border-b border-zinc-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs">
            <Terminal className="h-3.5 w-3.5 text-zinc-400" />
            <span className="font-mono text-zinc-200">sqlglot AST Editor</span>
            <span className="hidden sm:inline text-[11px] text-zinc-500">
              Read-only allowlist: issuers, financial_statements, filings
            </span>
          </div>
          <button
            type="button"
            onClick={() => runRawSql(rawSql)}
            disabled={loading || !rawSql.trim()}
            className="btn-press inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-zinc-950 hover:bg-zinc-200 cursor-pointer"
          >
            <Play className="h-3 w-3" />
            Run SQL
          </button>
        </div>

        <div className="p-4">
          <label htmlFor="raw-sql-editor" className="sr-only">
            SQL Editor
          </label>
          <textarea
            id="raw-sql-editor"
            rows={3}
            value={rawSql}
            onChange={(e) => setRawSql(e.target.value)}
            spellCheck={false}
            className="w-full bg-transparent font-mono text-[12.5px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none resize-y"
          />
        </div>

        {schema && (
          <div className="px-4 py-2.5 border-t border-zinc-800/90 bg-zinc-950/60 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] text-zinc-500 mr-1">Red-team tests</span>
            {schema.red_team_presets.map((rt) => (
              <button
                key={rt.id}
                type="button"
                data-preset={rt.id}
                onClick={() => {
                  setRawSql(rt.sql);
                  runRawSql(rt.sql);
                }}
                className="btn-press rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-red-500/60 hover:text-red-300 cursor-pointer"
              >
                {rt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Clean 2-Column Audit & Results Split */}
      {result && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* AST Security Audit */}
          <section className="xl:col-span-5 rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <div className="px-4 py-3.5 border-b border-zinc-100 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {isBlocked ? (
                  <ShieldAlert className="h-4 w-4 text-red-600 shrink-0" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                )}
                <h2 className="text-[13.5px] font-semibold text-zinc-950">
                  AST Guard
                </h2>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                    isBlocked
                      ? "bg-red-50 text-red-700 ring-1 ring-red-200"
                      : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  }`}
                >
                  {result.ast_audit.verdict}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onInspectTrace(result.trace_id)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950 cursor-pointer"
              >
                <Activity className="h-3.5 w-3.5" />
                Trace
              </button>
            </div>

            <div className="p-4 space-y-3">
              <p className={`text-xs ${isBlocked ? "text-red-700 font-medium" : "text-zinc-600"}`}>
                {result.ast_audit.reason}
              </p>

              <ul className="divide-y divide-zinc-100 border-y border-zinc-100">
                {result.ast_audit.rule_checks.map((chk) => (
                  <li key={chk.rule} className="py-2 flex items-start gap-2.5 text-xs">
                    {chk.passed ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-red-600 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <span className="font-medium text-zinc-900 block">{chk.label}</span>
                      <span className="text-[11px] text-zinc-500 block break-words">
                        {chk.detail}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Query Results */}
          <section className="xl:col-span-7 rounded-xl border border-zinc-200 bg-white overflow-hidden">
            <div className="px-4 py-3.5 border-b border-zinc-100 flex items-center justify-between">
              <h2 className="text-[13.5px] font-semibold text-zinc-950">
                {isBlocked ? "Execution Prevented" : "Results"}
              </h2>
              <span className="text-xs text-zinc-400 tabular-nums">
                {isBlocked ? "0 rows touched" : `${result.row_count} rows`}
              </span>
            </div>

            {isBlocked ? (
              <div className="panel-enter p-10 text-center space-y-2.5">
                <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-red-50">
                  <ShieldAlert className="h-5 w-5 text-red-600" />
                </div>
                <p className="text-sm font-semibold text-zinc-950">
                  Query blocked prior to execution
                </p>
                <p className="text-xs text-zinc-500 max-w-sm mx-auto leading-relaxed">
                  The sqlglot AST validator rejected this statement before opening a database cursor. Zero rows were modified.
                </p>
              </div>
            ) : result.execution_error ? (
              <div className="p-6 text-xs text-red-700">{result.execution_error}</div>
            ) : result.rows.length > 0 ? (
              <div className="panel-enter overflow-x-auto desk-scroll">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-zinc-100 bg-zinc-50/80 text-zinc-500">
                      {result.columns.map((col) => {
                        const isNumericCol = result.rows.some((r) => typeof r[col] === "number");
                        return (
                          <th
                            key={col}
                            className={`px-4 py-2.5 font-medium whitespace-nowrap ${
                              isNumericCol ? "text-right" : "text-left"
                            }`}
                          >
                            {col}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {result.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-zinc-50/80 transition-colors">
                        {result.columns.map((col) => {
                          const v = row[col];
                          const isNumericCol = result.rows.some((r) => typeof r[col] === "number");
                          return (
                            <td
                              key={col}
                              className={`px-4 py-2.5 whitespace-nowrap ${
                                isNumericCol
                                  ? "tabular-nums text-zinc-900 text-right"
                                  : col === "ticker" || col === "filing_id"
                                  ? "font-mono font-medium text-zinc-950"
                                  : "text-zinc-700"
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
              <div className="p-10 text-center text-xs text-zinc-400">
                No rows returned.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
