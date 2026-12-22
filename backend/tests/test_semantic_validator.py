import json
import pytest

from unittest.mock import patch

from app.services.semantic_validator import (
    audit_semantic_evidence
)


def mock_groq_response(results):

    return json.dumps({"results": results})


def create_analysis():

    return {
        "confirmed_requirements": [
            {
                "description": "E-commerce website",
                "source_quote": "Build an e-commerce website"
            }
        ]
    }


@patch("app.services.semantic_validator.Groq")
def test_valid_audit_response(mock_groq):

    mock_groq.return_value.chat.completions.create.return_value.choices[
        0
    ].message.content = mock_groq_response([
        {
            "item_type": "confirmed_requirements",
            "item_index": 0,
            "verdict": "supported",
            "reason": "Explicitly stated."
        }
    ])

    result = audit_semantic_evidence(
        "Build an e-commerce website.",
        create_analysis()
    )

    assert result["results"][0]["verdict"] == "supported"


@patch("app.services.semantic_validator.Groq")
def test_missing_audit_result_is_rejected(mock_groq):

    mock_groq.return_value.chat.completions.create.return_value.choices[
        0
    ].message.content = '{"results": []}'

    with pytest.raises(ValueError, match="Incomplete"):
        audit_semantic_evidence(
            "Build an e-commerce website.",
            create_analysis()
        )


@patch("app.services.semantic_validator.Groq")
def test_duplicate_audit_result_is_rejected(mock_groq):

    audit_item = {
        "item_type": "confirmed_requirements",
        "item_index": 0,
        "verdict": "supported",
        "reason": "Explicitly stated."
    }

    mock_groq.return_value.chat.completions.create.return_value.choices[
        0
    ].message.content = mock_groq_response([
        audit_item,
        audit_item
    ])

    with pytest.raises(ValueError, match="Duplicate"):
        audit_semantic_evidence(
            "Build an e-commerce website.",
            create_analysis()
        )


@patch("app.services.semantic_validator.Groq")
def test_invalid_verdict_is_rejected(mock_groq):

    mock_groq.return_value.chat.completions.create.return_value.choices[
        0
    ].message.content = mock_groq_response([
        {
            "item_type": "confirmed_requirements",
            "item_index": 0,
            "verdict": "maybe",
            "reason": "Uncertain."
        }
    ])

    with pytest.raises(ValueError, match="verdict"):
        audit_semantic_evidence(
            "Build an e-commerce website.",
            create_analysis()
        )