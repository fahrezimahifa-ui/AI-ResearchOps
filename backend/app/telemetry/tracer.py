from __future__ import annotations

import json
import time
import uuid
from contextlib import contextmanager
from typing import Any

from sqlalchemy.orm import Session

from app.config import settings
from app.db.models import TraceRun, TraceSpan


def _new_trace_id() -> str:
    return uuid.uuid4().hex


def _new_span_id() -> str:
    return uuid.uuid4().hex[:16]


class TraceContext:
    """Collects hierarchical OpenTelemetry-style spans and persists them cleanly."""

    def __init__(
        self,
        module: str,
        operation: str,
        query_preview: str,
        runtime_mode: str | None = None,
    ) -> None:
        self.trace_id = _new_trace_id()
        self.module = module
        self.operation = operation
        self.query_preview = (query_preview or "")[:275]
        self.runtime_mode = runtime_mode or settings.runtime_mode
        self.status = "OK"
        self.input_tokens = 0
        self.output_tokens = 0
        self.est_cost_usd = 0.0
        self.faithfulness_score: float | None = None
        self.payload: dict[str, Any] = {}
        self._t0 = time.perf_counter()
        self._spans: list[dict[str, Any]] = []
        self._root_span_id = _new_span_id()

    @contextmanager
    def span(
        self,
        name: str,
        parent_span_id: str | None = None,
        attributes: dict[str, Any] | None = None,
    ):
        span_id = _new_span_id()
        start_offset = (time.perf_counter() - self._t0) * 1000.0
        s_t0 = time.perf_counter()
        attrs = dict(attributes or {})
        span_status = "OK"
        try:
            yield attrs
        except Exception as exc:
            span_status = "ERROR"
            attrs["error"] = f"{type(exc).__name__}: {exc}"
            self.status = "ERROR"
            raise
        finally:
            duration = max((time.perf_counter() - s_t0) * 1000.0, 0.05)
            self._spans.append(
                {
                    "span_id": span_id,
                    "trace_id": self.trace_id,
                    "parent_span_id": parent_span_id or self._root_span_id,
                    "name": name,
                    "start_offset_ms": round(start_offset, 3),
                    "duration_ms": round(duration, 3),
                    "status": attrs.pop("_span_status", span_status),
                    "attributes_json": json.dumps(attrs, default=str),
                }
            )

    def add_cost(self, input_tokens: int = 0, output_tokens: int = 0, unit_cost_in: float = 0.0, unit_cost_out: float = 0.0) -> None:
        self.input_tokens += input_tokens
        self.output_tokens += output_tokens
        # Local deterministic mode carries $0.00 API cost; live Gemini Flash rates applied when live.
        if self.runtime_mode == "gemini_live":
            self.est_cost_usd += (input_tokens / 1_000_000.0) * (unit_cost_in or 0.15)
            self.est_cost_usd += (output_tokens / 1_000_000.0) * (unit_cost_out or 0.60)
        else:
            self.est_cost_usd += 0.0

    def persist(self, db: Session) -> str:
        total_ms = max((time.perf_counter() - self._t0) * 1000.0, 0.1)
        root_row = TraceSpan(
            span_id=self._root_span_id,
            trace_id=self.trace_id,
            parent_span_id=None,
            name=f"{self.module}.{self.operation}",
            start_offset_ms=0.0,
            duration_ms=round(total_ms, 3),
            status=self.status,
            attributes_json=json.dumps(
                {
                    "runtime_mode": self.runtime_mode,
                    "input_tokens": self.input_tokens,
                    "output_tokens": self.output_tokens,
                    "est_cost_usd": round(self.est_cost_usd, 6),
                }
            ),
        )
        run = TraceRun(
            trace_id=self.trace_id,
            module=self.module,
            operation=self.operation,
            query_preview=self.query_preview,
            runtime_mode=self.runtime_mode,
            status=self.status,
            total_latency_ms=round(total_ms, 3),
            input_tokens=self.input_tokens,
            output_tokens=self.output_tokens,
            est_cost_usd=round(self.est_cost_usd, 6),
            faithfulness_score=self.faithfulness_score,
            payload_json=json.dumps(self.payload, default=str)[:24000] if self.payload else None,
        )
        db.add(run)
        db.add(root_row)
        for sp in self._spans:
            db.add(TraceSpan(**sp))
        db.commit()
        return self.trace_id
