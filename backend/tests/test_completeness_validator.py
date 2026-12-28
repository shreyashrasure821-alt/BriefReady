from app.services.completeness_validator import (
    validate_requirement_completeness
)


def test_detects_unmapped_requirements():
    requirements = [
        {"description": "Include online payments"},
        {"description": "Provide product search capability"}
    ]

    deliverables = [
        "Online payment integration"
    ]

    result = validate_requirement_completeness(
        requirements,
        deliverables
    )

    assert result["mapped_requirements"] == 1
    assert len(result["unmapped_requirements"]) == 1


def test_all_requirements_mapped():
    requirements = [
        {"description": "Include online payments"}
    ]

    deliverables = [
        "Online payments integration"
    ]

    result = validate_requirement_completeness(
        requirements,
        deliverables
    )

    assert result["mapped_requirements"] == 1
    assert result["unmapped_requirements"] == []


def test_empty_deliverables():
    requirements = [
        {"description": "Provide product search"}
    ]

    result = validate_requirement_completeness(
        requirements,
        []
    )

    assert result["mapped_requirements"] == 0
    assert result["partially_mapped_requirements"] == 0
    assert len(result["unmapped_requirements"]) == 1
    assert result["coverage_details"][0]["status"] == "unmapped"


def test_detects_partially_covered_requirement():
    requirements = [
        {
            "description": (
                "The platform must support online payments "
                "and customer registration"
            ),
            "source_quote": "online payments and customer registration"
        }
    ]

    deliverables = [
        "Customer registration module"
    ]

    result = validate_requirement_completeness(
        requirements,
        deliverables
    )

    # One covered component must not mark the entire
    # multi-component requirement as complete.
    assert result["mapped_requirements"] == 0
    assert result["partially_mapped_requirements"] == 1
    assert result["unmapped_requirements"] == []
    assert result["coverage_details"][0]["status"] == "partial"
    assert "online payments" in result["coverage_details"][0]["missing_components"]
