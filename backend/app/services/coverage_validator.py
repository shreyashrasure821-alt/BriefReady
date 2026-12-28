import json
from typing import Any

from groq import Groq

from app.core.config import settings


COVERAGE_PROMPT = """
You are BriefReady's Requirement-to-Deliverable Coverage Auditor.

Your task is to evaluate whether proposed project deliverables
adequately cover each confirmed client requirement.

For EVERY requirement, return exactly one result.

STATUSES:

complete:
All meaningful aspects of the requirement are represented
by one or more deliverables.

partial:
Some meaningful aspects are represented, but others are missing.

unmapped:
No deliverable meaningfully represents the requirement.

RULES:

1. Compare meaning, not just identical wording.
2. Recognize genuine synonyms and equivalent paraphrases.
3. Do not treat generic shared words as sufficient evidence.
4. A deliverable must meaningfully address the requirement.
5. Do not assume that a deliverable covers functionality
   merely because it belongs to the same industry.
6. Do not invent deliverables or implementation details.
7. A requirement can be covered by multiple deliverables.
8. Do not split cohesive capabilities into artificial components.
9. Identify meaningful covered and missing aspects.
10. Never mark a partially covered requirement as complete.
11. Never mark a requirement complete without identifying
    at least one matching deliverable.
12. Use the exact requirement and deliverable indices supplied.

Return JSON only:

{
  "results": [
    {
      "requirement_index": 0,
      "status": "complete",
      "matched_deliverable_indices": [0],
      "covered_components": ["Customer registration"],
      "missing_components": [],
      "reason": "Explanation"
    }
  ]
}
"""


VALID_STATUSES = {"complete", "partial", "unmapped"}


def validate_coverage_result(
    result: dict[str, Any],
    requirement_count: int,
    deliverable_count: int
) -> list[dict[str, Any]]:

    if not isinstance(result, dict):
        raise ValueError("Invalid coverage response structure.")

    results = result.get("results")

    if not isinstance(results, list):
        raise ValueError("Invalid coverage results.")

    if len(results) != requirement_count:
        raise ValueError("Incomplete coverage results.")

    received_indices = set()
    validated = []

    for item in results:
        if not isinstance(item, dict):
            raise ValueError("Invalid coverage item.")

        index = item.get("requirement_index")
        status = item.get("status")
        matched = item.get("matched_deliverable_indices")
        covered = item.get("covered_components")
        missing = item.get("missing_components")
        reason = item.get("reason")

        if type(index) is not int or not 0 <= index < requirement_count:
            raise ValueError("Invalid requirement index.")

        if index in received_indices:
            raise ValueError("Duplicate requirement result.")

        if not isinstance(status, str) or status not in VALID_STATUSES:
            raise ValueError("Invalid coverage status.")

        if not isinstance(matched, list):
            raise ValueError("Invalid matched deliverable indices.")

        if not isinstance(covered, list) or not all(
            isinstance(value, str) and value.strip()
            for value in covered
        ):
            raise ValueError("Invalid covered components.")

        if not isinstance(missing, list) or not all(
            isinstance(value, str) and value.strip()
            for value in missing
        ):
            raise ValueError("Invalid missing components.")

        if not isinstance(reason, str) or not reason.strip():
            raise ValueError("Missing coverage explanation.")

        for deliverable_index in matched:
            if (
                type(deliverable_index) is not int
                or not 0 <= deliverable_index < deliverable_count
            ):
                raise ValueError("Invalid deliverable index.")

        if len(set(matched)) != len(matched):
            raise ValueError("Duplicate deliverable index.")

        if status == "complete" and (not matched or not covered or missing):
            raise ValueError("Invalid complete classification.")

        if status == "partial" and (
            not matched or not covered or not missing
        ):
            raise ValueError("Invalid partial classification.")

        if status == "unmapped" and (matched or covered):
            raise ValueError("Invalid unmapped classification.")

        received_indices.add(index)
        validated.append(item)

    if received_indices != set(range(requirement_count)):
        raise ValueError("Missing requirement results.")

    return sorted(validated, key=lambda item: item["requirement_index"])


def validate_requirement_coverage(
    confirmed_requirements: list[dict[str, Any]],
    deliverables: list[str]
) -> dict[str, Any]:

    if not confirmed_requirements:
        return {
            "total_confirmed_requirements": 0,
            "total_deliverables": len(deliverables),
            "mapped_requirements": 0,
            "partially_mapped_requirements": 0,
            "unmapped_requirements": [],
            "coverage_details": []
        }

    if not settings.GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not configured.")

    if not all(isinstance(item, str) for item in deliverables):
        raise ValueError("Deliverables must be strings.")

    client = Groq(api_key=settings.GROQ_API_KEY)

    response = client.chat.completions.create(
        model=settings.GROQ_MODEL,
        messages=[
            {
                "role": "system",
                "content": COVERAGE_PROMPT
            },
            {
                "role": "user",
                "content": json.dumps({
                    "confirmed_requirements": confirmed_requirements,
                    "deliverables": [
                        {
                            "deliverable_index": index,
                            "description": description
                        }
                        for index, description in enumerate(deliverables)
                    ]
                })
            }
        ],
        temperature=0,
        max_completion_tokens=4000,
        response_format={"type": "json_object"}
    )

    content = response.choices[0].message.content

    if not content:
        raise RuntimeError("Coverage auditor returned empty response.")

    result = json.loads(content)

    results = validate_coverage_result(
        result,
        len(confirmed_requirements),
        len(deliverables)
    )

    coverage_details = []

    for item in results:
        requirement = confirmed_requirements[
            item["requirement_index"]
        ]

        coverage_details.append({
            "requirement": requirement.get("description", ""),
            "source_quote": requirement.get("source_quote", ""),
            "status": item["status"],
            "covered_components": item["covered_components"],
            "missing_components": item["missing_components"],
            "matched_deliverables": [
                deliverables[index]
                for index in item["matched_deliverable_indices"]
            ],
            "reason": item["reason"]
        })

    mapped = sum(
        item["status"] == "complete"
        for item in coverage_details
    )

    partial = sum(
        item["status"] == "partial"
        for item in coverage_details
    )

    unmapped = [
        {
            "requirement": item["requirement"],
            "source_quote": item["source_quote"],
            "status": "unmapped"
        }
        for item in coverage_details
        if item["status"] == "unmapped"
    ]

    return {
        "total_confirmed_requirements": len(confirmed_requirements),
        "total_deliverables": len(deliverables),
        "mapped_requirements": mapped,
        "partially_mapped_requirements": partial,
        "unmapped_requirements": unmapped,
        "coverage_details": coverage_details
    }
