"""Pydantic response schemas for the FraudShield ML service."""

from typing import List
from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Health check response contract for the FastAPI ML service."""

    status: str
    service: str
    environment: str
    version: str
    phase: str
    models_loaded: bool
    available_models: List[str]
    expected_feature_count: int
    target_column_excluded_from_input: bool
    timestamp: str
