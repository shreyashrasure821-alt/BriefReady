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
    assert len(result["unmapped_requirements"]) == 1