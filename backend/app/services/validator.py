import re
from typing import Any


def normalize_text(text: str) -> str:
    """Normalize text for reliable quotation matching."""
    text = text.casefold()
    text = re.sub(r"[^\w\s]", " ", text)
    return " ".join(text.split())


def validate_source_quotes(
    original_request: str,
    analysis: dict[str, Any]
) -> dict[str, Any]:

    normalized_source = normalize_text(original_request)

    validated_confirmed = []
    rejected_confirmed = []

    validated_unclear = []
    rejected_unclear = []

    for item in analysis.get("confirmed_requirements", []):
        quote = item.get("source_quote", "")

        if quote and normalize_text(quote) in normalized_source:
            validated_confirmed.append(item)
        else:
            rejected_confirmed.append(item)

    for item in analysis.get("unclear_requirements", []):
        quote = item.get("source_quote", "")

        if quote and normalize_text(quote) in normalized_source:
            validated_unclear.append(item)
        else:
            rejected_unclear.append(item)

    analysis["confirmed_requirements"] = validated_confirmed
    analysis["unclear_requirements"] = validated_unclear

    analysis["validation"] = {
        "confirmed_validated": len(validated_confirmed),
        "confirmed_rejected": len(rejected_confirmed),
        "unclear_validated": len(validated_unclear),
        "unclear_rejected": len(rejected_unclear),
        "rejected_items": rejected_confirmed + rejected_unclear
    }

    return analysis


def validate_deliverables(
    deliverables: list[str],
    confirmed_requirements: list[dict]
) -> tuple[list[str], list[str]]:
    """
    Preliminary lexical screening.

    This function does not establish semantic support.
    It only identifies deliverables that share meaningful
    terms with confirmed requirement descriptions.
    """

    confirmed_text = normalize_text(
        " ".join(
            item["description"]
            for item in confirmed_requirements
        )
    )

    accepted = []
    rejected = []

    for deliverable in deliverables:
        normalized = normalize_text(deliverable)

        words = [
            word for word in normalized.split()
            if len(word) > 3
        ]

        if words and any(word in confirmed_text for word in words):
            accepted.append(deliverable)
        else:
            rejected.append(deliverable)

    return accepted, rejected