import pytest

from app.services.coverage_validator import (
    validate_coverage_result,
    validate_requirement_coverage
)


def test_validates_complete_coverage():
    result = {
        "results": [{
            "requirement_index": 0,
            "status": "complete",
            "matched_deliverable_indices": [0],
            "covered_components": ["Customer registration"],
            "missing_components": [],
            "reason": "The deliverable provides registration."
        }]
    }

    validated = validate_coverage_result(result, 1, 1)

    assert validated[0]["status"] == "complete"


def test_validates_partial_coverage():
    result = {
        "results": [{
            "requirement_index": 0,
            "status": "partial",
            "matched_deliverable_indices": [0],
            "covered_components": ["Customer registration"],
            "missing_components": ["Online payments"],
            "reason": "Payments are not covered."
        }]
    }

    validated = validate_coverage_result(result, 1, 1)

    assert validated[0]["status"] == "partial"


def test_validates_unmapped_requirement():
    result = {
        "results": [{
            "requirement_index": 0,
            "status": "unmapped",
            "matched_deliverable_indices": [],
            "covered_components": [],
            "missing_components": ["Online payments"],
            "reason": "No deliverable covers payments."
        }]
    }

    validated = validate_coverage_result(result, 1, 1)

    assert validated[0]["status"] == "unmapped"


def test_rejects_invalid_deliverable_index():
    result = {
        "results": [{
            "requirement_index": 0,
            "status": "complete",
            "matched_deliverable_indices": [5],
            "covered_components": ["Registration"],
            "missing_components": [],
            "reason": "Covered."
        }]
    }

    with pytest.raises(ValueError):
        validate_coverage_result(result, 1, 1)


def test_rejects_duplicate_requirement_indices():
    item = {
        "requirement_index": 0,
        "status": "complete",
        "matched_deliverable_indices": [0],
        "covered_components": ["Registration"],
        "missing_components": [],
        "reason": "Covered."
    }

    with pytest.raises(ValueError):
        validate_coverage_result(
            {"results": [item, item]},
            1,
            1
        )


def test_rejects_missing_requirement_result():
    with pytest.raises(ValueError):
        validate_coverage_result({"results": []}, 1, 1)


def test_empty_requirements_do_not_call_groq():
    result = validate_requirement_coverage([], ["Some deliverable"])

    assert result["total_confirmed_requirements"] == 0
    assert result["total_deliverables"] == 1
    assert result["coverage_details"] == []


def test_coverage_service_aggregates_mocked_groq_response(monkeypatch):
    import json
    from types import SimpleNamespace

    import app.services.coverage_validator as coverage

    mocked_result = {
        "results": [
            {
                "requirement_index": 0,
                "status": "complete",
                "matched_deliverable_indices": [0],
                "covered_components": ["Customer registration"],
                "missing_components": [],
                "reason": "Registration is covered."
            },
            {
                "requirement_index": 1,
                "status": "partial",
                "matched_deliverable_indices": [1],
                "covered_components": ["Payment initiation"],
                "missing_components": ["Payment confirmation"],
                "reason": "Confirmation is not covered."
            },
            {
                "requirement_index": 2,
                "status": "unmapped",
                "matched_deliverable_indices": [],
                "covered_components": [],
                "missing_components": ["Order tracking"],
                "reason": "No matching deliverable."
            }
        ]
    }

    class FakeGroq:
        def __init__(self, api_key):
            pass

        class chat:
            class completions:
                @staticmethod
                def create(**kwargs):
                    return SimpleNamespace(
                        choices=[
                            SimpleNamespace(
                                message=SimpleNamespace(
                                    content=json.dumps(mocked_result)
                                )
                            )
                        ]
                    )

    monkeypatch.setattr(coverage, "Groq", FakeGroq)
    monkeypatch.setattr(
        coverage.settings,
        "GROQ_API_KEY",
        "test-key"
    )

    requirements = [
        {"description": "Customer registration", "source_quote": "registration"},
        {"description": "Online payment confirmation", "source_quote": "payments"},
        {"description": "Order tracking", "source_quote": "tracking"}
    ]

    deliverables = [
        "Registration module",
        "Payment initiation module"
    ]

    result = coverage.validate_requirement_coverage(
        requirements,
        deliverables
    )

    assert result["mapped_requirements"] == 1
    assert result["partially_mapped_requirements"] == 1
    assert len(result["unmapped_requirements"]) == 1

    assert result["coverage_details"][0]["matched_deliverables"] == [
        "Registration module"
    ]

    assert result["coverage_details"][1]["missing_components"] == [
        "Payment confirmation"
    ]


def test_rejects_non_dictionary_response():
    with pytest.raises(ValueError, match="Invalid coverage response structure"):
        validate_coverage_result([], 1, 1)


def test_rejects_non_string_status():
    result = {
        "results": [{
            "requirement_index": 0,
            "status": ["complete"],
            "matched_deliverable_indices": [0],
            "covered_components": ["Registration"],
            "missing_components": [],
            "reason": "Covered."
        }]
    }

    with pytest.raises(ValueError, match="Invalid coverage status"):
        validate_coverage_result(result, 1, 1)


def test_rejects_complete_without_covered_components():
    result = {
        "results": [{
            "requirement_index": 0,
            "status": "complete",
            "matched_deliverable_indices": [0],
            "covered_components": [],
            "missing_components": [],
            "reason": "Covered."
        }]
    }

    with pytest.raises(ValueError, match="Invalid complete classification"):
        validate_coverage_result(result, 1, 1)


def test_rejects_complete_without_matched_deliverables():
    result = {
        "results": [{
            "requirement_index": 0,
            "status": "complete",
            "matched_deliverable_indices": [],
            "covered_components": ["Registration"],
            "missing_components": [],
            "reason": "Covered."
        }]
    }

    with pytest.raises(ValueError, match="Invalid complete classification"):
        validate_coverage_result(result, 1, 1)
