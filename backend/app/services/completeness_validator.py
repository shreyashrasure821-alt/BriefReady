from typing import Any


def validate_requirement_completeness(
    confirmed_requirements: list[dict[str, Any]],
    deliverables: list[str]
) -> dict[str, Any]:

    unmapped_requirements = []

    for requirement in confirmed_requirements:
        description = requirement.get("description", "")

        requirement_words = {
            word.casefold().strip(".,!?()\"'")
            for word in description.split()
            if len(word) > 3
        }

        matched = False

        for deliverable in deliverables:
            deliverable_words = {
                word.casefold().strip(".,!?()\"'")
                for word in deliverable.split()
                if len(word) > 3
            }

            if requirement_words and requirement_words.intersection(
                deliverable_words
            ):
                matched = True
                break

        if not matched:
            unmapped_requirements.append({
                "requirement": description,
                "source_quote": requirement.get("source_quote", ""),
                "status": "unmapped"
            })

    return {
        "total_confirmed_requirements": len(confirmed_requirements),
        "total_deliverables": len(deliverables),
        "mapped_requirements": (
            len(confirmed_requirements) - len(unmapped_requirements)
        ),
        "unmapped_requirements": unmapped_requirements
    }