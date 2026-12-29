from app.services.validator import (
    validate_source_quotes,
    validate_deliverables
)


def test_valid_quote_is_accepted():

    original = "Build an e-commerce website."

    analysis = {
        "confirmed_requirements": [
            {
                "description": "E-commerce website",
                "source_quote": "Build an e-commerce website.",
                "priority": "high"
            }
        ],
        "unclear_requirements": []
    }

    result = validate_source_quotes(original, analysis)

    assert len(result["confirmed_requirements"]) == 1


def test_invalid_quote_is_rejected():

    original = "Build an e-commerce website."

    analysis = {
        "confirmed_requirements": [
            {
                "description": "Android application",
                "source_quote": "Build an Android application.",
                "priority": "high"
            }
        ],
        "unclear_requirements": []
    }

    result = validate_source_quotes(original, analysis)

    assert len(result["confirmed_requirements"]) == 0
    assert result["validation"]["confirmed_rejected"] == 1


def test_quote_matching_requires_exact_source_context():

    original = "Build an E-commerce website!"

    analysis = {
        "confirmed_requirements": [
            {
                "description": "E-commerce website",
                "source_quote": "build an e-commerce website",
                "priority": "high"
            }
        ],
        "unclear_requirements": []
    }

    result = validate_source_quotes(original, analysis)

    assert result["validation"]["confirmed_validated"] == 0
    assert result["validation"]["confirmed_rejected"] == 1


def test_quote_is_rejected_when_only_a_partial_fragment_matches():
    original = "The website shall support online payments after account verification."
    analysis = {
        "confirmed_requirements": [{
            "description": "Online payments",
            "source_quote": "online payments",
            "priority": "high",
        }],
        "unclear_requirements": [],
    }

    result = validate_source_quotes(original, analysis)

    assert result["validation"]["confirmed_rejected"] == 1
    assert result["confirmed_requirements"] == []


def test_unsupported_deliverable_is_rejected():

    requirements = [
        {
            "description": "Develop an e-commerce website",
            "source_quote": "Build an e-commerce website",
            "priority": "high"
        }
    ]

    deliverables = [
        "Develop an e-commerce website",
        "Implement shipping carrier integration"
    ]

    accepted, rejected = validate_deliverables(
        deliverables,
        requirements
    )

    assert "Develop an e-commerce website" in accepted
    assert "Implement shipping carrier integration" in rejected
