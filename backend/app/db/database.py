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
            cur.execute("PRAGMA foreign_keys=ON;")
            cur.execute("PRAGMA busy_timeout=5000;")
            cur.close()

        return eng
    return create_engine(db_url, pool_pre_ping=True, future=True)


engine: Engine = _build_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db(target_engine: Engine | None = None) -> None:
    eng = target_engine or engine
    if eng.dialect.name == "postgresql":
        with eng.begin() as conn:
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector"))
    Base.metadata.create_all(bind=eng)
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
    """Yield a DBAPI connection strictly locked into read-only mode."""
    eng = target_engine or engine
    raw_conn = eng.raw_connection()
    try:
        cur = raw_conn.cursor()
        if eng.dialect.name == "sqlite":
            cur.execute("PRAGMA query_only = ON;")
        elif eng.dialect.name == "postgresql":
            cur.execute("SET TRANSACTION READ ONLY;")
        cur.close()
        yield raw_conn
    finally:
        if eng.dialect.name == "sqlite":
            try:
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
