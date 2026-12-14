"""Pydantic request and response schemas for the FraudShield FastAPI ML service."""

import math
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.config import FEATURE_COLUMNS, TARGET_COLUMN


class HealthResponse(BaseModel):
    """Health check response contract for the FastAPI ML service."""

    status: str
    service: str
    environment: str
    version: str
    phase: str
    ml_service_available: bool
    models_loaded: bool
    available_models: List[str]
    expected_feature_count: int
    target_column_excluded_from_input: bool
    timestamp: str


class ModelSummaryResponse(BaseModel):
    """Summary of an available model discovered by the ModelRegistry."""

    model_name: str
    display_name: str
    available: bool
    algorithm: Optional[str] = None
    imbalance_strategy: Optional[str] = None
    feature_count: Optional[int] = None
    decision_threshold: float = 0.5
    trained_at: Optional[str] = None
    metrics: Dict[str, Any] = Field(default_factory=dict)


class ModelsListResponse(BaseModel):
    """Response for GET /models listing loadable models."""

    total_models: int
    models: List[ModelSummaryResponse]
    load_errors: Dict[str, str] = Field(default_factory=dict)


class ModelMetricsResponse(BaseModel):
    """Detailed evaluation metrics response for GET /models/{model_name}/metrics."""

    model_name: str
    display_name: str
    metadata: Dict[str, Any]
    metrics: Dict[str, Any]


class TransactionFeatures(BaseModel):
    """30 Kaggle transaction features (Time, V1-V28 PCA components, Amount). Class is excluded."""

    model_config = ConfigDict(extra="forbid")

    Time: float
    V1: float
    V2: float
    V3: float
    V4: float
    V5: float
    V6: float
    V7: float
    V8: float
    V9: float
    V10: float
    V11: float
    V12: float
    V13: float
    V14: float
    V15: float
    V16: float
    V17: float
    V18: float
    V19: float
    V20: float
    V21: float
    V22: float
    V23: float
    V24: float
    V25: float
    V26: float
    V27: float
    V28: float
    Amount: float

    @model_validator(mode="before")
    @classmethod
    def strip_target_class_if_present(cls, raw: Any) -> Any:
        """Exclude Class from inference inputs if accidentally supplied."""
        if isinstance(raw, dict) and TARGET_COLUMN in raw:
            cleaned = dict(raw)
            cleaned.pop(TARGET_COLUMN, None)
            return cleaned
        return raw

    @field_validator(*FEATURE_COLUMNS, mode="after")
    @classmethod
    def ensure_finite_number(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Feature values must be finite numbers (NaN/Inf are not allowed).")
        return float(value)


class SinglePredictRequest(TransactionFeatures):
    """Single-transaction inference request accepting model_name, optional threshold, and 30 features."""

    model_name: str = Field(..., min_length=1, description="Target model identifier from GET /models")
    threshold: Optional[float] = Field(
        default=None,
        gt=0.0,
        lt=1.0,
        description="Optional classification probability threshold in (0, 1).",
    )

    @field_validator("threshold", mode="after")
    @classmethod
    def ensure_finite_threshold(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and not math.isfinite(value):
            raise ValueError("threshold must be a finite number strictly between 0 and 1.")
        return float(value) if value is not None else None


class SinglePredictResponse(BaseModel):
    """Single-transaction inference output."""

    model_name: str
    display_name: str
    prediction: int
    is_fraud: bool
    fraud_probability: float
    risk_level: str
    threshold: float
    risk_thresholds_note: str


class BatchPredictRequest(BaseModel):
    """Batch inference request accepting model_name, optional threshold, and a list of transactions."""

    model_config = ConfigDict(extra="forbid")

    model_name: str = Field(..., min_length=1, description="Target model identifier from GET /models")
    threshold: Optional[float] = Field(
        default=None,
        gt=0.0,
        lt=1.0,
        description="Optional classification probability threshold in (0, 1).",
    )
    transactions: List[TransactionFeatures] = Field(..., min_length=1, max_length=10000)

    @field_validator("threshold", mode="after")
    @classmethod
    def ensure_finite_batch_threshold(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and not math.isfinite(value):
            raise ValueError("threshold must be a finite number strictly between 0 and 1.")
        return float(value) if value is not None else None


class BatchRowPrediction(BaseModel):
    """Per-transaction prediction entry in a batch prediction response."""

    row_index: int
    prediction: int
    is_fraud: bool
    fraud_probability: float
    risk_level: str


class BatchPredictResponse(BaseModel):
    """Batch inference response with per-row predictions and summary counts."""

    model_name: str
    display_name: str
    threshold: float
    total_processed: int
    fraud_count: int
    legitimate_count: int
    fraud_rate: float
    risk_level_counts: Dict[str, int]
    predictions: List[BatchRowPrediction]
    risk_thresholds_note: str


class SampleTransactionResponse(BaseModel):
    """Real dataset transaction sample with target label Class excluded."""

    sample_type: str
    sample_index: int
    total_available: int
    source_split: str
    class_excluded: bool
    features: TransactionFeatures
