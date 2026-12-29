from __future__ import annotations

from datetime import datetime
from sqlalchemy import (
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Issuer(Base):
    __tablename__ = "issuers"

    ticker: Mapped[str] = mapped_column(String(16), primary_key=True)
    company_name: Mapped[str] = mapped_column(String(120), nullable=False)
    market: Mapped[str] = mapped_column(String(8), nullable=False)  # US | IDX
    sector: Mapped[str] = mapped_column(String(64), nullable=False)
    currency: Mapped[str] = mapped_column(String(8), nullable=False)  # USD | IDR
    market_cap_usd_b: Mapped[float] = mapped_column(Float, nullable=False)

    statements: Mapped[list["FinancialStatement"]] = relationship(back_populates="issuer")
    filings: Mapped[list["Filing"]] = relationship(back_populates="issuer")


class FinancialStatement(Base):
    __tablename__ = "financial_statements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(16), ForeignKey("issuers.ticker"), index=True, nullable=False)
    fiscal_year: Mapped[int] = mapped_column(Integer, nullable=False)
    period: Mapped[str] = mapped_column(String(16), nullable=False)
    revenue_usd_m: Mapped[float] = mapped_column(Float, nullable=False)
    operating_income_usd_m: Mapped[float] = mapped_column(Float, nullable=False)
    net_income_usd_m: Mapped[float] = mapped_column(Float, nullable=False)
    free_cash_flow_usd_m: Mapped[float] = mapped_column(Float, nullable=False)
    total_debt_usd_m: Mapped[float] = mapped_column(Float, nullable=False)
    cash_usd_m: Mapped[float] = mapped_column(Float, nullable=False)
    roe_pct: Mapped[float] = mapped_column(Float, nullable=False)
    operating_margin_pct: Mapped[float] = mapped_column(Float, nullable=False)
    pe_ratio: Mapped[float] = mapped_column(Float, nullable=False)
    pb_ratio: Mapped[float] = mapped_column(Float, nullable=False)
    dividend_yield_pct: Mapped[float] = mapped_column(Float, nullable=False)
    revenue_yoy_pct: Mapped[float] = mapped_column(Float, nullable=False)

    issuer: Mapped["Issuer"] = relationship(back_populates="statements")


class Filing(Base):
    __tablename__ = "filings"

    filing_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    ticker: Mapped[str] = mapped_column(String(16), ForeignKey("issuers.ticker"), index=True, nullable=False)
    fiscal_period: Mapped[str] = mapped_column(String(24), nullable=False)
    filing_type: Mapped[str] = mapped_column(String(32), nullable=False)
    filing_date: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    benchmark_ticker: Mapped[str] = mapped_column(String(16), nullable=False)
    benchmark_return_5d_pct: Mapped[float] = mapped_column(Float, nullable=False)
    car_5d_pct: Mapped[float] = mapped_column(Float, nullable=False)
    car_10d_pct: Mapped[float] = mapped_column(Float, nullable=False)
    car_20d_pct: Mapped[float] = mapped_column(Float, nullable=False)
    sentiment_polarity: Mapped[float] = mapped_column(Float, nullable=False)
    uncertainty_index: Mapped[float] = mapped_column(Float, nullable=False)
    pos_word_count: Mapped[int] = mapped_column(Integer, nullable=False)
    neg_word_count: Mapped[int] = mapped_column(Integer, nullable=False)
    unc_word_count: Mapped[int] = mapped_column(Integer, nullable=False)
    car_path_json: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="seed")
    is_synthetic_car: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

    issuer: Mapped["Issuer"] = relationship(back_populates="filings")
    chunks: Mapped[list["FilingChunk"]] = relationship(back_populates="filing")


class FilingChunk(Base):
    __tablename__ = "filing_chunks"

    chunk_id: Mapped[str] = mapped_column(String(80), primary_key=True)
    filing_id: Mapped[str] = mapped_column(String(64), ForeignKey("filings.filing_id"), index=True, nullable=False)
    ticker: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    fiscal_period: Mapped[str] = mapped_column(String(24), nullable=False)
    section: Mapped[str] = mapped_column(String(48), nullable=False)
    page_number: Mapped[int] = mapped_column(Integer, nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    token_count: Mapped[int] = mapped_column(Integer, nullable=False)
    embedding_json: Mapped[str] = mapped_column(Text, nullable=False)

    filing: Mapped["Filing"] = relationship(back_populates="chunks")


class TraceRun(Base):
    __tablename__ = "trace_runs"

    trace_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    module: Mapped[str] = mapped_column(String(24), index=True, nullable=False)
    operation: Mapped[str] = mapped_column(String(64), nullable=False)
    query_preview: Mapped[str] = mapped_column(String(280), nullable=False)
    runtime_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    total_latency_ms: Mapped[float] = mapped_column(Float, nullable=False)
    input_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    est_cost_usd: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    faithfulness_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now(), nullable=False)

    spans: Mapped[list["TraceSpan"]] = relationship(back_populates="trace", cascade="all, delete-orphan")


class TraceSpan(Base):
    __tablename__ = "trace_spans"

    span_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    trace_id: Mapped[str] = mapped_column(String(64), ForeignKey("trace_runs.trace_id"), index=True, nullable=False)
    parent_span_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    name: Mapped[str] = mapped_column(String(80), nullable=False)
    start_offset_ms: Mapped[float] = mapped_column(Float, nullable=False)
    duration_ms: Mapped[float] = mapped_column(Float, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    attributes_json: Mapped[str] = mapped_column(Text, nullable=False, default="{}")

    trace: Mapped["TraceRun"] = relationship(back_populates="spans")


class EvalRun(Base):
    __tablename__ = "eval_runs"

    run_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now(), nullable=False)
    runtime_mode: Mapped[str] = mapped_column(String(32), nullable=False)
    total_cases: Mapped[int] = mapped_column(Integer, nullable=False)
    summary_json: Mapped[str] = mapped_column(Text, nullable=False)
    cases_json: Mapped[str] = mapped_column(Text, nullable=False)
    trace_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    config_json: Mapped[str | None] = mapped_column(Text, nullable=True)


class CustomEvalCase(Base):
    __tablename__ = "custom_eval_cases"

    id: Mapped[str] = mapped_column(String(48), primary_key=True)
    category: Mapped[str] = mapped_column(String(24), nullable=False)  # RAG | SQL | Security
    subtype: Mapped[str] = mapped_column(String(48), nullable=False, default="custom")
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    expected_chunks_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    gold_sql: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=False), server_default=func.now(), nullable=False)
