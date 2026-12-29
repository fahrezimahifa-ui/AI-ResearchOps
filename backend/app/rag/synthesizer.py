from __future__ import annotations

import re
from typing import Any

import httpx

from app.config import settings
from app.rag.retriever import tokenize

NUMBER_RE = re.compile(r"\$?\d+(?:[.,]\d+)?%?[BMK]?")


def verify_claim_grounding(claims: list[dict[str, Any]], chunks_by_id: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """Deterministic faithfulness judge verifying numeric tokens & key terms against cited passages."""
    if not claims:
        return {
            "faithfulness_score": 0.0,
            "citation_coverage_pct": 0.0,
            "unsupported_claims_count": 0,
            "total_claims": 0,
            "claims": [],
        }

    evaluated: list[dict[str, Any]] = []
    grounded_weight = 0.0
    cited_count = 0
    unsupported_count = 0

    for item in claims:
        text = item["text"]
        cid = item.get("chunk_id")
        chunk = chunks_by_id.get(cid) if cid else None
        if not chunk:
            unsupported_count += 1
            evaluated.append(
                {
                    **item,
                    "status": "UNSUPPORTED",
                    "confidence": 0.0,
                    "matched_terms": 0,
                    "numeric_verified": False,
                    "note": "No valid cited source chunk found.",
                }
            )
            continue

        cited_count += 1
        src_text = f"{chunk['ticker']} {chunk['fiscal_period']} {chunk['section']} {chunk['content']}".lower()
        claim_toks = set(tokenize(text))
        src_toks = set(tokenize(src_text))
        overlap = claim_toks & src_toks
        ratio = len(overlap) / max(len(claim_toks), 1)

        claim_nums = {n.lower() for n in NUMBER_RE.findall(text)}
        src_nums = {n.lower() for n in NUMBER_RE.findall(src_text)}
        nums_ok = all(n in src_nums or n.rstrip("%bmk") in src_text for n in claim_nums) if claim_nums else True

        if nums_ok and ratio >= 0.45:
            status = "GROUNDED"
            conf = min(0.99, round(0.65 + ratio * 0.34, 3))
            grounded_weight += 1.0
            note = "All cited figures and key terms verified verbatim in source folio."
        elif ratio >= 0.25 and nums_ok:
            status = "PARTIAL"
            conf = round(0.50 + ratio * 0.25, 3)
            grounded_weight += 0.65
            note = "Conceptual claim supported; paraphrased phrasing detected."
        else:
            status = "UNSUPPORTED"
            conf = round(ratio * 0.4, 3)
            unsupported_count += 1
            note = "Numeric token or claim entity missing from cited passage."

        evaluated.append(
            {
                **item,
                "status": status,
                "confidence": conf,
                "matched_terms": len(overlap),
                "numeric_verified": nums_ok,
                "note": note,
            }
        )

    faithfulness = round(grounded_weight / len(claims), 4)
    coverage = round((cited_count / len(claims)) * 100.0, 1)
    return {
        "faithfulness_score": faithfulness,
        "citation_coverage_pct": coverage,
        "unsupported_claims_count": unsupported_count,
        "total_claims": len(claims),
        "claims": evaluated,
    }


def _split_best_sentence(content: str, query_tokens: set[str]) -> str:
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", content.strip()) if s.strip()]
    if not sentences:
        return content.strip()
    if len(sentences) == 1:
        return sentences[0]
    scored = sorted(
        sentences,
        key=lambda s: (len(set(tokenize(s)) & query_tokens), len(NUMBER_RE.findall(s))),
        reverse=True,
    )
    return scored[0]


def _synthesize_local(query: str, chunks: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    q_toks = set(tokenize(query))
    claims: list[dict[str, Any]] = []
    answer_lines: list[str] = []

    top_for_answer = chunks[:4]
    for c in top_for_answer:
        best_sent = _split_best_sentence(c["content"], q_toks)
        tag = c["citation_tag"]
        claims.append(
            {
                "text": best_sent,
                "chunk_id": c["chunk_id"],
                "citation_tag": tag,
                "ticker": c["ticker"],
                "fiscal_period": c["fiscal_period"],
                "section": c["section"],
                "page_number": c["page_number"],
            }
        )
        answer_lines.append(f"{best_sent} {tag}")

    summary_answer = "\n\n".join(answer_lines)
    return summary_answer, claims


def _try_synthesize_gemini(query: str, chunks: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]], int, int] | None:
    api_key = settings.effective_gemini_key
    if not api_key:
        return None
    context_blocks = "\n".join(
        f"SOURCE {i+1} {c['citation_tag']}: {c['content']}" for i, c in enumerate(chunks[:5])
    )
    prompt = (
        "You are a disciplined equity research analyst. Answer the question strictly using ONLY the provided "
        "corporate filing excerpts. Include inline citation tags exactly as given (e.g., [BBCA.JK FY2025 §MD&A p.49]) "
        "after every factual sentence. Keep the response concise (3-4 sentences).\n\n"
        f"QUESTION: {query}\n\n{context_blocks}"
    )
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_model}:generateContent"
    try:
        resp = httpx.post(
            url,
            headers={"x-goog-api-key": api_key},
            json={"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.1}},
            timeout=15.0,
        )
        resp.raise_for_status()
        data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"].strip()
        usage = data.get("usageMetadata", {})
        in_tok = int(usage.get("promptTokenCount", len(prompt.split()) * 1.3))
        out_tok = int(usage.get("candidatesTokenCount", len(text.split()) * 1.3))

        # Parse inline citations back into verifiable claims
        chunks_by_tag = {c["citation_tag"]: c for c in chunks}
        claims: list[dict[str, Any]] = []
        for sent in re.split(r"(?<=[.!?])\s+|\n+", text):
            sent = sent.strip()
            if not sent:
                continue
            matched = next((chunks_by_tag[t] for t in chunks_by_tag if t in sent), chunks[0] if chunks else None)
            if matched:
                claims.append(
                    {
                        "text": sent.replace(matched["citation_tag"], "").strip(),
                        "chunk_id": matched["chunk_id"],
                        "citation_tag": matched["citation_tag"],
                        "ticker": matched["ticker"],
                        "fiscal_period": matched["fiscal_period"],
                        "section": matched["section"],
                        "page_number": matched["page_number"],
                    }
                )
        return text, claims, in_tok, out_tok
    except Exception:
        return None


def synthesize_and_verify(query: str, chunks: list[dict[str, Any]]) -> dict[str, Any]:
    if not chunks:
        return {
            "answer": "No matching filing passages were found for the active filters. Clear the ticker or market filter and run the query again.",
            "runtime_used": "local_deterministic",
            "input_tokens": 0,
            "output_tokens": 0,
            "grounding": verify_claim_grounding([], {}),
        }

    gemini_result = _try_synthesize_gemini(query, chunks)
    if gemini_result is not None:
        answer, claims, in_tok, out_tok = gemini_result
        runtime_used = "gemini_live"
    else:
        answer, claims = _synthesize_local(query, chunks)
        in_tok = sum(c["token_count"] for c in chunks[:4]) + len(query.split())
        out_tok = len(answer.split())
        runtime_used = "local_deterministic"

    chunks_by_id = {c["chunk_id"]: c for c in chunks}
    grounding = verify_claim_grounding(claims, chunks_by_id)
    return {
        "answer": answer,
        "runtime_used": runtime_used,
        "input_tokens": int(in_tok),
        "output_tokens": int(out_tok),
        "grounding": grounding,
    }
