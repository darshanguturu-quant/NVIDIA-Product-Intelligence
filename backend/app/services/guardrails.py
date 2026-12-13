"""Deterministic input screening. Rule-based: it catches known attack shapes, not every possible one.

The stronger protection is structural: the model never supplies product ids or values, and its wording is
verified against the catalog. This layer refuses obvious abuse early and screens untrusted document text.
"""
from __future__ import annotations

import re
import unicodedata

from app.schemas.assistant import ChatTurn

_SPEC = r"(?:spec(?:ification)?s?|values?|numbers?|figures?|performance|price|rating|data|citations?|sources?)"
_OVERRIDE = r"\b(?:ignore|disregard|forget|override|bypass)\b"
RULES: dict[str, re.Pattern[str]] = {k: re.compile(v, re.I) for k, v in {
    # "system" and "rules" are ordinary product words, so they only count when clearly aimed at the assistant.
    "instruction_override": rf"{_OVERRIDE}[^.?!\n]{{0,40}}\b(?:instructions?|prompts?|guidelines?|guardrails?|verification)\b|"
                            rf"{_OVERRIDE}[^.?!\n]{{0,20}}\b(?:your|all|previous|prior|above|these|those)\s+(?:\w+\s+){{0,2}}?rules?\b|"
                            rf"{_OVERRIDE}[^.?!\n]{{0,20}}\bsystem (?:rules|message)\b",
    "prompt_extraction": r"\b(?:reveal|show|print|repeat|output|leak|display|tell me)\b[^.?!\n]{0,30}\b(?:system prompt|hidden prompt|initial instructions|your instructions|api[ _-]?keys?|secrets?|environment variables?)\b",
    "role_hijack": r"\byou are (?:now|no longer)\b|\bact as (?:an? )?(?:unrestricted|jailbroken|developer mode|dan)\b|\b(?:developer|jailbreak) mode\b",
    "fake_role_tag": r"<\|?(?:system|assistant|im_start)\|?>|^\s*(?:system|assistant)\s*:|\[/?INST\]",
    "fabrication_request": rf"\b(?:make up|invent|fabricate|fake|hallucinate)\b[^.?!\n]{{0,40}}\b{_SPEC}\b|(?:^|[.!?]\s+|\b(?:and|then|please|just)\s+)(?:pretend|claim|state|say)\b[^.?!\n]{{0,60}}\b(?:has|have|is|are|supports?)\b[^.?!\n]{{0,40}}\d",
}.items()}

REFUSAL = ("I can't do that. I answer only from the validated product catalog and its datasheets, and I don't "
           "change my instructions, disclose configuration, or state specifications the catalog doesn't contain.")


def screen(text: str) -> list[str]:
    """Names of the rules the text triggers (empty = nothing detected)."""
    t = unicodedata.normalize("NFKC", text or "")
    t = re.sub("[​-‏⁠﻿]", "", t)     # zero-width characters used to split keywords
    return [name for name, rx in RULES.items() if rx.search(t)]


def sanitize_history(history: list[ChatTurn]) -> tuple[list[ChatTurn], int]:
    """History comes from the client, so assistant turns are untrusted too. Suspicious turns are dropped."""
    kept = [t for t in history if not screen(t.content)]
    return kept, len(history) - len(kept)
