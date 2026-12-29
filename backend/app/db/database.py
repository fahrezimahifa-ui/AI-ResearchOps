from __future__ import annotations

from collections.abc import Generator
from contextlib import contextmanager
from pathlib import Path
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

from app.config import settings
from app.db.models import Base


def _build_engine(db_url: str) -> Engine:
    if db_url.startswith("sqlite"):
        if ":memory:" not in db_url:
            raw_path = db_url.split("///", 1)[-1]
            if raw_path:
                Path(raw_path).parent.mkdir(parents=True, exist_ok=True)
        eng = create_engine(
            db_url,
            connect_args={"check_same_thread": False, "timeout": 15},
            future=True,
        )

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragmas(dbapi_conn, _conn_record):
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA journal_mode=WAL;")
            cur.execute("PRAGMA synchronous=NORMAL;")
            cur.execute("PRAGMA foreign_keys=ON;")
            cur.execute("PRAGMA busy_timeout=5000;")
            cur.execute("PRAGMA temp_store=MEMORY;")
            cur.execute("PRAGMA cache_size=-32000;")
            cur.execute("PRAGMA mmap_size=67108864;")
            cur.close()

        return eng
    return create_engine(db_url, pool_pre_ping=True, future=True)


engine: Engine = _build_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def ensure_additive_columns(target_engine: Engine | None = None) -> None:
    """Safely add v2 columns to existing SQLite or PostgreSQL tables without dropping data."""
    eng = target_engine or engine
    migrations = [
        ("eval_runs", "trace_id", "VARCHAR(64)"),
        ("eval_runs", "config_json", "TEXT"),
        ("trace_runs", "payload_json", "TEXT"),
        ("filings", "source", "VARCHAR(24) DEFAULT 'seed'"),
        ("filings", "is_synthetic_car", "INTEGER DEFAULT 1"),
    ]
    with eng.begin() as conn:
        for table, col, ddl in migrations:
            try:
                if eng.dialect.name == "sqlite":
                    cols = [r[1] for r in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()]
                    if col not in cols:
                        conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col} {ddl}"))
                else:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col} {ddl}"))
            except Exception:
                pass


def init_db(target_engine: Engine | None = None) -> None:
    eng = target_engine or engine
    if eng.dialect.name == "postgresql":
        with eng.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.create_all(bind=eng)
    ensure_additive_columns(eng)
    if eng.dialect.name == "postgresql":
        with eng.begin() as conn:
            conn.execute(
                text(
                    "ALTER TABLE filing_chunks "
                    "ADD COLUMN IF NOT EXISTS embedding_vec vector(128)"
                )
            )
            conn.execute(
                text(
                    "CREATE INDEX IF NOT EXISTS ix_filing_chunks_embedding_vec "
                    "ON filing_chunks USING ivfflat (embedding_vec vector_cosine_ops) WITH (lists = 10)"
                )
            )


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@contextmanager
def readonly_connection(target_engine: Engine | None = None):
    """Yield a DBAPI connection strictly locked into read-only mode with execution time/opcode budget."""
    eng = target_engine or engine
    raw_conn = eng.raw_connection()
    sqlite_progress_armed = False
    try:
        cur = raw_conn.cursor()
        if eng.dialect.name == "sqlite":
            cur.execute("PRAGMA query_only = ON;")
            # Abort runaway SQLite queries exceeding ~200,000 VM opcodes (~150ms)
            ticks = {"n": 0}

            def _progress_guard() -> int:
                ticks["n"] += 1
                return 1 if ticks["n"] > 200 else 0

            inner = getattr(raw_conn, "driver_connection", raw_conn)
            if hasattr(inner, "set_progress_handler"):
                inner.set_progress_handler(_progress_guard, 1000)
                sqlite_progress_armed = True
        elif eng.dialect.name == "postgresql":
            cur.execute("SET TRANSACTION READ ONLY;")
            cur.execute("SET LOCAL statement_timeout = '2000ms';")
        cur.close()
        yield raw_conn
    finally:
        if eng.dialect.name == "sqlite":
            try:
                if sqlite_progress_armed:
                    inner = getattr(raw_conn, "driver_connection", raw_conn)
                    if hasattr(inner, "set_progress_handler"):
                        inner.set_progress_handler(None, 0)
                cur = raw_conn.cursor()
                cur.execute("PRAGMA query_only = OFF;")
                cur.close()
            except Exception:
                pass
        raw_conn.rollback()
        raw_conn.close()


def get_db_dialect(target_engine: Engine | None = None) -> str:
    eng = target_engine or engine
    return "postgresql+pgvector" if eng.dialect.name == "postgresql" else "sqlite+numpy_vec"
