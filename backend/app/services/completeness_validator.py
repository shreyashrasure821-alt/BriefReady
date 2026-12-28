import re
from typing import Any


STOP_WORDS = {
    "the", "and", "for", "with", "from", "into",
    "must", "should", "shall", "will", "can",
    "include", "provide", "support", "enable",
    "platform", "system", "application", "app",
    "website", "software", "service", "feature",
    "functionality", "capability", "module",
    "user", "users", "using", "use"
}


def normalize_word(word: str) -> str:
    if len(word) > 4 and word.endswith("ies"):
        return word[:-3] + "y"
    if len(word) > 4 and word.endswith("s") and not word.endswith("ss"):
        return word[:-1]
    return word


def tokenize(text: str) -> set[str]:
    words = re.findall(r"[a-zA-Z0-9]+", text.casefold())
    return {
        normalize_word(word)
        for word in words
        if len(word) > 2 and word not in STOP_WORDS
    }


def split_components(description: str) -> list[str]:
    normalized = description.casefold()

    # Remove generic introductory wording.
    prefixes = [
        "the platform must support ",
        "the platform should support ",
        "the system must support ",
        "the system should support ",
        "the application must support ",
        "the website must support ",
        "must support ",
        "should support ",
        "must provide ",
        "should provide ",
        "include ",
        "provide ",
    ]

    for prefix in prefixes:
        if normalized.startswith(prefix):
            description = description[len(prefix):]
            break

    parts = re.split(
        r"\s+(?:and|or)\s+|[,;]",
        description,
        flags=re.IGNORECASE
    )

    return [
        part.strip()
        for part in parts
        if tokenize(part)
    ]


def validate_requirement_completeness(
    confirmed_requirements: list[dict[str, Any]],
    deliverables: list[str]
) -> dict[str, Any]:

    coverage_details = []
    unmapped_requirements = []
    mapped_count = 0
    partial_count = 0

    deliverable_tokens = [
        tokenize(item) for item in deliverables
    ]

    for requirement in confirmed_requirements:
        description = requirement.get("description", "")
        components = split_components(description)

        covered_components = []
        missing_components = []

        for component in components:
            component_tokens = tokenize(component)

            matched = any(
                component_tokens
                and component_tokens.issubset(tokens)
                for tokens in deliverable_tokens
            )

            if matched:
                covered_components.append(component)
            else:
                missing_components.append(component)

        if not missing_components and covered_components:
            status = "complete"
            mapped_count += 1

        elif covered_components:
            status = "partial"
            partial_count += 1

        else:
            status = "unmapped"
            unmapped_requirements.append({
                "requirement": description,
                "source_quote": requirement.get("source_quote", ""),
                "status": "unmapped"
            })

        coverage_details.append({
            "requirement": description,
            "source_quote": requirement.get("source_quote", ""),
            "status": status,
            "covered_components": covered_components,
            "missing_components": missing_components
        })

    return {
        "total_confirmed_requirements": len(confirmed_requirements),
        "total_deliverables": len(deliverables),
        "mapped_requirements": mapped_count,
        "partially_mapped_requirements": partial_count,
        "unmapped_requirements": unmapped_requirements,
        "coverage_details": coverage_details
    }
