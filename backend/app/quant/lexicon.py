from __future__ import annotations

import re

# Curated subset of the Loughran-McDonald (2011) financial sentiment lexicon
LM_POSITIVE: frozenset[str] = frozenset({
    "accelerated", "acceleration", "achieve", "achieved", "achievement", "advances",
    "advantage", "beneficial", "benefit", "benefited", "best", "better", "boost",
    "boosted", "breakthrough", "confident", "constructive", "delivered", "delivering",
    "disciplined", "durable", "efficient", "efficiency", "elevated", "enable", "enabling",
    "enhance", "enhanced", "enhancement", "exceed", "exceeded", "exceeding", "exceptional",
    "expand", "expanded", "expanding", "expansion", "favorable", "gain", "gained", "gains",
    "great", "greater", "growth", "healthy", "high", "highest", "improve", "improved",
    "improvement", "improving", "innovation", "innovative", "leadership", "leading",
    "momentum", "opportunities", "opportunity", "optimal", "outperform", "outperformed",
    "outperforming", "positive", "premier", "profitable", "profitability", "progress",
    "rebound", "record", "resilient", "resilience", "robust", "solid", "stability",
    "stable", "strength", "strengthen", "strengthened", "strengthening", "strong",
    "stronger", "strongest", "succeeded", "success", "successful", "superior", "surged",
    "surpassed", "sustainable", "tailwind", "tailwinds", "thriving", "upside", "win",
    "winning",
})

LM_NEGATIVE: frozenset[str] = frozenset({
    "adverse", "adversely", "challenges", "challenging", "compressed", "compression",
    "concern", "concerns", "constrained", "contraction", "costly", "decline", "declined",
    "declining", "decrease", "decreased", "default", "defaults", "deficit", "delay",
    "delayed", "delays", "delinquency", "delinquencies", "deteriorate", "deteriorated",
    "deterioration", "difficult", "disruption", "disruptions", "downturn", "drag",
    "erosion", "expose", "exposed", "exposure", "fall", "falling", "headwind", "headwinds",
    "impairment", "impairments", "inflationary", "lagging", "litigation", "loss", "losses",
    "lower", "miss", "moderate", "moderated", "negative", "nonperforming", "penalty",
    "pressure", "pressured", "pressures", "recession", "reduced", "reduction", "regulatory",
    "restriction", "restrictions", "restructuring", "risk", "risks", "scrutiny", "shortfall",
    "shrinkage", "slowdown", "slowed", "slowing", "sluggish", "soft", "softening",
    "softness", "strain", "strained", "stress", "stressed", "tariff", "tariffs", "threat",
    "tightening", "unfavorable", "volatile", "volatility", "weak", "weakened", "weaker",
    "weakness", "writedown", "writedowns",
})

LM_UNCERTAINTY: frozenset[str] = frozenset({
    "almost", "ambiguous", "anticipate", "anticipated", "approximately", "assume",
    "assumes", "assumption", "assumptions", "believe", "cautious", "contingent",
    "could", "depend", "depending", "depends", "doubt", "estimate", "estimated",
    "estimates", "expected", "fluctuate", "fluctuation", "fluctuations", "forecast",
    "indefinite", "likely", "may", "might", "pending", "perhaps", "possible",
    "possibly", "predict", "probable", "probably", "projected", "projection",
    "risky", "roughly", "seems", "sensitivity", "somewhat", "suggest", "tentative",
    "uncertain", "uncertainties", "uncertainty", "unclear", "unpredictable", "variable",
    "varies", "vary", "volatile", "volatility",
})

TOKEN_RE = re.compile(r"[a-z]+")


def score_financial_tone(text: str) -> dict[str, float | int]:
    """Compute real Loughran-McDonald sentiment polarity and uncertainty index from raw text."""
    tokens = TOKEN_RE.findall(text.lower())
    total = max(len(tokens), 1)
    pos = sum(1 for t in tokens if t in LM_POSITIVE)
    neg = sum(1 for t in tokens if t in LM_NEGATIVE)
    unc = sum(1 for t in tokens if t in LM_UNCERTAINTY)
    denom = pos + neg
    polarity = (pos - neg) / denom if denom > 0 else 0.0
    uncertainty_index = (unc / total) * 100.0
    return {
        "pos_word_count": pos,
        "neg_word_count": neg,
        "unc_word_count": unc,
        "total_word_count": total,
        "sentiment_polarity": round(polarity, 4),
        "uncertainty_index": round(uncertainty_index, 4),
    }
