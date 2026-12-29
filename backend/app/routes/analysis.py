from fastapi import APIRouter, Depends, HTTPException

from app.core.dependencies import get_current_user
from app.db.models import User
import logging
import traceback

logger = logging.getLogger(__name__)

from app.schemas.analysis import (
    AnalysisRequest,
    AnalysisResponse
)

from app.services.analyzer import analyze_project_request
from app.services.validator import validate_source_quotes
from app.services.semantic_validator import audit_semantic_evidence

from app.services.coverage_validator import (
    validate_requirement_coverage
)


router = APIRouter(
    prefix="/api/v1",
    tags=["Project Analysis"]
)


@router.post("/analyze", response_model=AnalysisResponse)
def analyze_request(payload: AnalysisRequest, _current_user: User = Depends(get_current_user)):

    try:
        # LAYER 1: Generate AI analysis
        analysis = analyze_project_request(
            payload.project_request
        )

        # LAYER 2: Exact quotation validation
        analysis = validate_source_quotes(
            payload.project_request,
            analysis
        )

        # Preserve original category items for audit indexing
        categories = [
            "confirmed_requirements",
            "unclear_requirements",
            "missing_information",
            "deliverables_checklist"
        ]

        original_items = {
            category: list(analysis.get(category, []))
            for category in categories
        }

        # LAYER 3: Independent semantic audit
        audit = audit_semantic_evidence(
            payload.project_request,
            analysis
        )

        audit_lookup = {
            (item["item_type"], item["item_index"]): item
            for item in audit["results"]
        }

        rejected_items = list(
            analysis["validation"]["rejected_items"]
        )

        promoted_to_unclear = []

        # LAYER 4: Apply semantic verdicts
        for category in categories:

            accepted = []

            for index, item in enumerate(original_items[category]):

                result = audit_lookup[(category, index)]
                verdict = result["verdict"]

                if verdict == "unsupported":

                    if isinstance(item, dict):
                        item["evidence_status"] = "unsupported"
                        item["validation_explanation"] = result["reason"]

                    rejected_items.append({
                        "item": item,
                        "reason": result["reason"],
                        "rejection_type": "semantic"
                    })
                    continue
                if verdict == "needs_clarification":
                    item["evidence_status"] = "needs_clarification"
                    item["validation_explanation"] = result["reason"]
                    if isinstance(item, dict):
                        item["evidence_status"] = "needs_clarification"
                        item["validation_explanation"] = result["reason"]
                    if category == "confirmed_requirements":

                        promoted_to_unclear.append({
                            "description": item["description"],
                            "source_quote": item["source_quote"],
                            "ambiguity": result["reason"],
                            "clarification_question": (
                                "Can you clarify this requirement?"
                            ),
                            "priority": item["priority"],
                            "evidence_status": "needs_clarification",
                            "validation_explanation": result["reason"],
                        })

                        continue

                    elif category == "deliverables_checklist":

                        rejected_items.append({
                            "item": item,
                            "reason": result["reason"],
                            "rejection_type": "semantic_needs_clarification"
                        })

                        continue

                accepted.append(item)

            analysis[category] = accepted

        # Add promoted requirements after original unclear audit
        analysis["unclear_requirements"].extend(
            promoted_to_unclear
        )

        # LAYER 5: Semantic requirement-to-deliverable coverage
        completeness = validate_requirement_coverage(
            analysis["confirmed_requirements"],
            analysis["deliverables_checklist"]
        )

        analysis["completeness"] = completeness

        # Update validation summary
        analysis["validation"]["rejected_items"] = rejected_items

        analysis["validation"]["semantic_rejected"] = sum(
            1
            for item in rejected_items
            if item.get("rejection_type") == "semantic"
        )
        analysis["validation"]["contradictions"] = audit.get(
            "validated_contradictions", []
        )

        return analysis

    except RuntimeError as error:
        raise HTTPException(
            status_code=503,
            detail=str(error)
        )

    except Exception as error:
        logger.error(
            "Analysis pipeline failed. Exception type: %s",
            type(error).__name__
        )
        traceback.print_tb(error.__traceback__)

        raise HTTPException(
            status_code=502,
            detail="Analysis or verification failed. Please retry."
        )