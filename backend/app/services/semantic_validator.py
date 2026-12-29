import json
from groq import Groq

from app.core.config import settings


SEMANTIC_AUDIT_PROMPT = """
You are an independent evidence auditor for BriefReady.

Evaluate every submitted item against the original client request.

VERDICTS:

supported:
The description is logically supported by the source quotation.

unsupported:
The description introduces requirements or functionality
not established by the original request.

needs_clarification:
The source supports a general requirement, but its scope
or interpretation remains ambiguous.

RULES:

1. A quotation existing in the source does not automatically
   prove that its description is supported.

2. Do not invent functionality or technical commitments.

3. Do not treat industry conventions as client requirements.

4. Preserve vague descriptors without inventing their meaning.

5. Return exactly one result for every submitted item.

6. Never create additional item indices.

CONTRADICTION CHECK:
Compare confirmed requirements with one another. Return each pair that
cannot both be satisfied as written, such as explicitly including and
explicitly excluding the same capability, or mutually exclusive values for
the same decision. Do not report mere tension, omission, or unspecified detail.

STRICT DELIVERABLE VERIFICATION RULES:

1. A deliverable must be directly supported by the original client request.

2. Do not assume common industry practices are client requirements.
   For example, an e-commerce website does not automatically require:
   - Responsive design
   - Admin dashboard
   - Shopping cart
   - Shipping integration
   - Inventory management
   - SEO optimization
   - Hosting or domain setup
   - Documentation or user training

3. If a deliverable introduces an unsupported technical,
   functional, or design specification, classify it as
   "unsupported".

4. If a deliverable combines supported and unsupported
   specifications, classify it as "needs_clarification"
   and explain which part lacks evidence.

5. A professional appearance can be supported when the client
   explicitly requests a professional-looking website.
   However, specific design features such as responsive layouts,
   animations, colour schemes, and typography must not be assumed.

6. A modern website can be treated as a stated high-level
   requirement, but its specific technical and visual meaning
   remains unclear unless the client defines it.

7. Never approve a deliverable merely because it is commonly
   expected in that type of project.

Return JSON only:

{
  "results": [
    {
      "item_type": "confirmed_requirements",
      "item_index": 0,
      "verdict": "supported",
      "reason": "Explanation"
    }
  ],
  "contradictions": [
    {
      "first_requirement_index": 0,
      "second_requirement_index": 1,
      "reason": "Explanation of the direct conflict"
    }
  ]
}
"""


VALID_CATEGORIES = {
    "confirmed_requirements",
    "unclear_requirements",
    "missing_information",
    "deliverables_checklist"
}

VALID_VERDICTS = {
    "supported",
    "unsupported",
    "needs_clarification"
}


def audit_semantic_evidence(
    original_request: str,
    analysis: dict
) -> dict:

    if not settings.GROQ_API_KEY:
        raise RuntimeError("GROQ_API_KEY is not configured.")

    items = []

    for category in VALID_CATEGORIES:

        category_items = analysis.get(category, [])

        if not isinstance(category_items, list):
            raise ValueError(f"Invalid category: {category}")

        for index, item in enumerate(category_items):
            items.append({
                "item_type": category,
                "item_index": index,
                "content": item
            })

    if not items:
        return {"results": []}

    client = Groq(api_key=settings.GROQ_API_KEY)

    response = client.chat.completions.create(
        model=settings.GROQ_MODEL,
        messages=[
            {
                "role": "system",
                "content": SEMANTIC_AUDIT_PROMPT
            },
            {
                "role": "user",
                "content": json.dumps({
                    "original_request": original_request,
                    "items_to_audit": items
                })
            }
        ],
        temperature=0,
        max_completion_tokens=4000,
        response_format={"type": "json_object"}
    )

    content = response.choices[0].message.content

    if not content:
        raise RuntimeError("Semantic auditor returned empty response.")

    result = json.loads(content)

    audit_results = result.get("results")

    if not isinstance(audit_results, list):
        raise ValueError("Invalid audit results.")

    expected = {
        (item["item_type"], item["item_index"])
        for item in items
    }

    received = set()

    for audit in audit_results:

        if not isinstance(audit, dict):
            raise ValueError("Invalid audit item.")

        category = audit.get("item_type")
        index = audit.get("item_index")
        verdict = audit.get("verdict")

        if category not in VALID_CATEGORIES:
            raise ValueError("Unknown audit category.")

        if type(index) is not int or index < 0:
            raise ValueError("Invalid audit index.")

        if verdict not in VALID_VERDICTS:
            raise ValueError("Invalid audit verdict.")

        key = (category, index)

        if key not in expected:
            raise ValueError("Unexpected audit result.")

        if key in received:
            raise ValueError("Duplicate audit result.")

        if not isinstance(audit.get("reason"), str):
            raise ValueError("Missing audit reason.")

        received.add(key)

    if received != expected:
        raise ValueError("Incomplete semantic audit.")

    contradictions = result.get("contradictions", [])
    if not isinstance(contradictions, list):
        raise ValueError("Invalid contradiction results.")
    requirement_count = len(analysis.get("confirmed_requirements", []))
    validated_contradictions = []
    seen_pairs = set()
    for contradiction in contradictions:
        if not isinstance(contradiction, dict):
            raise ValueError("Invalid contradiction item.")
        first = contradiction.get("first_requirement_index")
        second = contradiction.get("second_requirement_index")
        reason = contradiction.get("reason")
        if (
            type(first) is not int
            or type(second) is not int
            or first == second
            or not 0 <= first < requirement_count
            or not 0 <= second < requirement_count
            or not isinstance(reason, str)
            or not reason.strip()
        ):
            raise ValueError("Invalid contradiction reference.")
        pair = tuple(sorted((first, second)))
        if pair in seen_pairs:
            raise ValueError("Duplicate contradiction result.")
        seen_pairs.add(pair)
        validated_contradictions.append({
            "first_requirement": analysis["confirmed_requirements"][first],
            "second_requirement": analysis["confirmed_requirements"][second],
            "reason": reason.strip(),
        })
    result["validated_contradictions"] = validated_contradictions

    return result
