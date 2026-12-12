"""FastAPI application entry point for the FraudShield ML service."""

from datetime import datetime, timezone
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import ALLOWED_ORIGINS, ENV, FEATURE_COLUMNS
from app.schemas import HealthResponse

app = FastAPI(
    title="FraudShield ML Service",
    description=(
        "Python FastAPI machine learning microservice for the FraudShield "
        "Credit Card Fraud Detection System."
    ),
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/", tags=["Service"])
def root() -> dict:
    """Return basic service metadata without exposing internal paths or fake metrics."""
    return {
        "service": "fraudshield-ml-service",
        "version": "0.1.0",
        "phase": "phase-1-foundation",
        "health_endpoint": "/health",
    }


@app.get("/health", response_model=HealthResponse, tags=["Health"])
def health_check() -> HealthResponse:
    """Return live FastAPI service readiness and Phase 1 model status."""
    return HealthResponse(
        status="ok",
        service="fraudshield-ml-service",
        environment=ENV,
        version="0.1.0",
        phase="phase-1-foundation",
        models_loaded=False,
        available_models=[],
        expected_feature_count=len(FEATURE_COLUMNS),
        target_column_excluded_from_input=True,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )
