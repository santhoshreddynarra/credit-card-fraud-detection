"""FastAPI application entry point for the FraudShield ML service."""

import hmac
from datetime import datetime, timezone
from typing import Optional

import pandas as pd
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from app.analytics.dataset_analytics import InvalidFeatureSelectionError, get_dataset_analytics
from app.analytics.feature_importance import get_model_feature_importance
from app.analytics.model_analytics import (
    get_all_models_analytics,
    get_model_confusion_matrix_analytics,
    get_single_model_analytics,
)
from app.config import (
    ALLOWED_ORIGINS,
    ENV,
    FEATURE_COLUMNS,
    ML_SERVICE_API_KEY,
    MODEL_NAME_PATTERN,
)
from app.prediction.predictor import predict_batch, predict_single
from app.prediction.registry import ModelLoadError, ModelNotFoundError, ModelRegistry
from app.prediction.samples import (
    InvalidSampleTypeError,
    SampleIndexOutOfRangeError,
    get_sample_transaction,
)
from app.preprocessing.loader import DatasetNotFoundError
from app.preprocessing.validator import DatasetValidationError
from app.schemas import (
    BatchPredictRequest,
    BatchPredictResponse,
    HealthResponse,
    ModelMetricsResponse,
    ModelsListResponse,
    ModelSummaryResponse,
    SampleTransactionResponse,
    SinglePredictRequest,
    SinglePredictResponse,
)

app = FastAPI(
    title="FraudShield ML Service",
    description=(
        "Python FastAPI machine learning microservice for the FraudShield "
        "Credit Card Fraud Detection System."
    ),
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Internal-Api-Key", "X-Request-Id"],
)

# Shared registry instance initialized on startup; can be overridden in tests.
_model_registry = ModelRegistry()


def get_registry() -> ModelRegistry:
    """Dependency returning the active ModelRegistry instance."""
    return _model_registry


def verify_internal_api_key(
    x_internal_api_key: Optional[str] = Header(default=None, alias="X-Internal-Api-Key"),
) -> None:
    """Verify optional shared secret between Express backend and FastAPI ML service."""
    if not ML_SERVICE_API_KEY:
        return
    if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key, ML_SERVICE_API_KEY):
        raise HTTPException(status_code=401, detail="Unauthorized internal service request.")


def _validate_model_name(model_name: str) -> str:
    if not MODEL_NAME_PATTERN.match(model_name):
        raise HTTPException(
            status_code=400,
            detail="Invalid model_name format. Allowed characters: lowercase letters, digits, underscores.",
        )
    return model_name


@app.get("/", tags=["Service"])
def root() -> dict:
    """Return basic service metadata without exposing internal paths or secrets."""
    return {
        "service": "fraudshield-ml-service",
        "version": "1.0.0",
        "health_endpoint": "/health",
        "docs_url": "/docs",
    }


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check(registry: ModelRegistry = Depends(get_registry)) -> HealthResponse:
    """Return live FastAPI service readiness and loaded model availability."""
    available = registry.available_model_names()
    return HealthResponse(
        status="ok",
        service="fraudshield-ml-service",
        environment=ENV,
        version="1.0.0",
        phase="production-ready",
        ml_service_available=len(available) > 0,
        models_loaded=len(available) > 0,
        available_models=available,
        expected_feature_count=len(FEATURE_COLUMNS),
        target_column_excluded_from_input=True,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@app.get(
    "/models",
    response_model=ModelsListResponse,
    tags=["Models"],
    dependencies=[Depends(verify_internal_api_key)],
)
def list_models(registry: ModelRegistry = Depends(get_registry)) -> ModelsListResponse:
    """Return dynamically discovered, loadable ML models and their test metrics."""
    models = [
        ModelSummaryResponse(
            model_name=item["model_name"],
            display_name=item["display_name"],
            available=True,
            algorithm=item.get("algorithm"),
            imbalance_strategy=item.get("imbalance_strategy"),
            feature_count=item.get("feature_count"),
            decision_threshold=float(item.get("decision_threshold", 0.5)),
            trained_at=item.get("trained_at"),
            metrics=item.get("test_metrics", {}),
        )
        for item in registry.list_models()
    ]
    return ModelsListResponse(
        total_models=len(models),
        models=models,
        load_errors=registry.load_errors,
    )


@app.get(
    "/models/{model_name}/metrics",
    response_model=ModelMetricsResponse,
    tags=["Models"],
    dependencies=[Depends(verify_internal_api_key)],
)
def get_model_metrics(
    model_name: str,
    registry: ModelRegistry = Depends(get_registry),
) -> ModelMetricsResponse:
    """Return saved training and test evaluation metrics for a registered model."""
    _validate_model_name(model_name)
    try:
        result = registry.get_model_metrics(model_name)
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ModelLoadError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    return ModelMetricsResponse(**result)


@app.post(
    "/predict",
    response_model=SinglePredictResponse,
    tags=["Prediction"],
    dependencies=[Depends(verify_internal_api_key)],
)
def predict_single_transaction(
    payload: SinglePredictRequest,
    registry: ModelRegistry = Depends(get_registry),
) -> SinglePredictResponse:
    """Predict fraud probability and risk level for a single transaction."""
    _validate_model_name(payload.model_name)
    features = {col: getattr(payload, col) for col in FEATURE_COLUMNS}
    try:
        result = predict_single(
            features=features,
            model_name=payload.model_name,
            registry=registry,
            threshold=payload.threshold,
        )
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ModelLoadError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (DatasetValidationError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction execution failed: {exc}") from exc

    return SinglePredictResponse(**result)


@app.post(
    "/predict/batch",
    response_model=BatchPredictResponse,
    tags=["Prediction"],
    dependencies=[Depends(verify_internal_api_key)],
)
def predict_batch_transactions(
    payload: BatchPredictRequest,
    registry: ModelRegistry = Depends(get_registry),
) -> BatchPredictResponse:
    """Predict fraud probabilities and risk levels for a batch of transactions."""
    _validate_model_name(payload.model_name)
    batch_df = pd.DataFrame.from_records(
        [tx.model_dump() for tx in payload.transactions],
        columns=FEATURE_COLUMNS,
    )

    try:
        result = predict_batch(
            df=batch_df,
            model_name=payload.model_name,
            registry=registry,
            threshold=payload.threshold,
        )
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ModelLoadError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except (DatasetValidationError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Batch prediction execution failed: {exc}") from exc

    return BatchPredictResponse(
        model_name=result["model_name"],
        display_name=result["display_name"],
        threshold=result["threshold"],
        total_processed=result["total_processed"],
        fraud_count=result["fraud_count"],
        legitimate_count=result["legitimate_count"],
        fraud_rate=result["fraud_rate"],
        risk_level_counts=result["risk_level_counts"],
        predictions=result["predictions"],
        risk_thresholds_note=result["risk_thresholds_note"],
    )


@app.get(
    "/samples/{sample_type}",
    response_model=SampleTransactionResponse,
    tags=["Samples"],
    dependencies=[Depends(verify_internal_api_key)],
)
def fetch_sample_transaction(
    sample_type: str,
    index: Optional[int] = Query(default=None, ge=0),
) -> SampleTransactionResponse:
    """Return a real legitimate or fraudulent sample from the test split (excluding Class)."""
    try:
        result = get_sample_transaction(sample_type=sample_type, index=index)
    except (InvalidSampleTypeError, SampleIndexOutOfRangeError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except DatasetNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to retrieve sample transaction: {exc}") from exc

    return SampleTransactionResponse(**result)


@app.get(
    "/analytics/dataset",
    tags=["Analytics"],
    dependencies=[Depends(verify_internal_api_key)],
)
def dataset_analytics(
    feature: str = Query(default="V14", description="Feature column name for distribution chart"),
) -> dict:
    """Return compact dataset summary statistics, histograms, time activity, and correlations."""
    try:
        return get_dataset_analytics(selected_feature=feature)
    except InvalidFeatureSelectionError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except DatasetNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Dataset analytics computation failed: {exc}") from exc


@app.get(
    "/analytics/models",
    tags=["Analytics"],
    dependencies=[Depends(verify_internal_api_key)],
)
def models_analytics(registry: ModelRegistry = Depends(get_registry)) -> dict:
    """Return evaluation comparison metrics, confusion matrices, and ROC/PR curves for all models."""
    try:
        return get_all_models_analytics(registry=registry)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model analytics computation failed: {exc}") from exc


@app.get(
    "/analytics/models/{model_name}",
    tags=["Analytics"],
    dependencies=[Depends(verify_internal_api_key)],
)
def single_model_analytics(
    model_name: str,
    registry: ModelRegistry = Depends(get_registry),
) -> dict:
    """Return detailed evaluation metrics, confusion matrix, and ROC/PR curves for one model."""
    _validate_model_name(model_name)
    try:
        return get_single_model_analytics(model_name=model_name, registry=registry)
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ModelLoadError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Model analytics failed: {exc}") from exc


@app.get(
    "/analytics/models/{model_name}/confusion-matrix",
    tags=["Analytics"],
    dependencies=[Depends(verify_internal_api_key)],
)
def model_confusion_matrix(
    model_name: str,
    registry: ModelRegistry = Depends(get_registry),
) -> dict:
    """Return saved train/test confusion matrices and derived rates for a model."""
    _validate_model_name(model_name)
    try:
        return get_model_confusion_matrix_analytics(model_name=model_name, registry=registry)
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ModelLoadError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get(
    "/analytics/models/{model_name}/feature-importance",
    tags=["Analytics"],
    dependencies=[Depends(verify_internal_api_key)],
)
def model_feature_importance(
    model_name: str,
    top_n: int = Query(default=15, ge=1, le=30),
    registry: ModelRegistry = Depends(get_registry),
) -> dict:
    """Return tree feature importance or linear coefficients for the requested model."""
    _validate_model_name(model_name)
    try:
        return get_model_feature_importance(model_name=model_name, registry=registry, top_n=top_n)
    except ModelNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ModelLoadError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Feature importance computation failed: {exc}") from exc
