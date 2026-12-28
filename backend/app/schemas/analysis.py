from pydantic import BaseModel, Field
from typing import Literal


class AnalysisRequest(BaseModel):
    project_request: str = Field(
        ...,
        min_length=20,
        max_length=5000
    )


class Requirement(BaseModel):
    description: str
    source_quote: str
    priority: Literal["high", "medium", "low"]


class UnclearRequirement(BaseModel):
    description: str
    source_quote: str
    ambiguity: str
    clarification_question: str
    priority: Literal["high", "medium", "low"]


class MissingInformation(BaseModel):
    topic: str
    reason: str
    clarification_question: str
    priority: Literal["high", "medium", "low"]


class UnmappedRequirement(BaseModel):
    requirement: str
    source_quote: str = ""
    status: str = "unmapped"


class RequirementCoverage(BaseModel):
    requirement: str
    source_quote: str = ""
    status: Literal["complete", "partial", "unmapped"]
    covered_components: list[str] = Field(default_factory=list)
    missing_components: list[str] = Field(default_factory=list)
    matched_deliverables: list[str] = Field(default_factory=list)
    reason: str


class CompletenessSummary(BaseModel):
    total_confirmed_requirements: int
    total_deliverables: int
    mapped_requirements: int
    partially_mapped_requirements: int = 0
    unmapped_requirements: list[UnmappedRequirement] = Field(
        default_factory=list
    )
    coverage_details: list[RequirementCoverage] = Field(
        default_factory=list
    )


class ValidationSummary(BaseModel):
    confirmed_validated: int
    confirmed_rejected: int
    unclear_validated: int
    unclear_rejected: int
    rejected_items: list[dict] = Field(default_factory=list)
    semantic_rejected: int = 0


class AnalysisResponse(BaseModel):
    confirmed_requirements: list[Requirement]
    unclear_requirements: list[UnclearRequirement]
    missing_information: list[MissingInformation]
    deliverables_checklist: list[str]
    validation: ValidationSummary
    completeness: CompletenessSummary