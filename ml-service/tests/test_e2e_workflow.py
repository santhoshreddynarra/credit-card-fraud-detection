"""Pytest end-to-end workflow and security tests for the FraudShield ML service."""

import httpx
import pytest

from app import main as ml_main
from app.config import FEATURE_COLUMNS


@pytest.mark.anyio
async def test_e2e_sample_edit_single_and_batch_workflow() -> None:
    transport = httpx.ASGITransport(app=ml_main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        legit_sample = (await client.get("/samples/legitimate?index=0")).json()
        fraud_sample = (await client.get("/samples/fraudulent?index=0")).json()

        assert legit_sample["class_excluded"] is True
        assert fraud_sample["class_excluded"] is True
        assert set(legit_sample["features"].keys()) == set(FEATURE_COLUMNS)

        # Manually edit Amount on the legitimate sample
        edited_legit = dict(legit_sample["features"])
        edited_legit["Amount"] = float(edited_legit["Amount"]) + 25.5

        probs = {}
        for model_name in ("logistic_regression", "random_forest", "xgboost"):
            resp = await client.post("/predict", json={"model_name": model_name, **edited_legit})
            assert resp.status_code == 200
            body = resp.json()
            assert body["model_name"] == model_name
            assert body["prediction"] in (0, 1)
            assert 0.0 <= body["fraud_probability"] <= 1.0
            probs[model_name] = body["fraud_probability"]

        # Verify distinct saved models are used
        assert len(set(probs.values())) > 1

        # Verify multi-transaction batch scoring
        batch_resp = await client.post(
            "/predict/batch",
            json={
                "model_name": "xgboost",
                "transactions": [legit_sample["features"], edited_legit, fraud_sample["features"]],
            },
        )
        assert batch_resp.status_code == 200
        batch_body = batch_resp.json()
        assert batch_body["total_processed"] == 3
        assert batch_body["fraud_count"] + batch_body["legitimate_count"] == 3
        assert len(batch_body["predictions"]) == 3


@pytest.mark.anyio
async def test_security_api_key_and_model_name_validation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(ml_main, "ML_SERVICE_API_KEY", "test-internal-secret")

    transport = httpx.ASGITransport(app=ml_main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        # /health remains reachable for platform liveness checks
        health_resp = await client.get("/health")
        assert health_resp.status_code == 200

        # Missing/wrong key rejected on protected internal routes
        no_key_resp = await client.get("/models")
        assert no_key_resp.status_code == 401

        bad_key_resp = await client.get("/models", headers={"X-Internal-Api-Key": "wrong"})
        assert bad_key_resp.status_code == 401

        ok_resp = await client.get("/models", headers={"X-Internal-Api-Key": "test-internal-secret"})
        assert ok_resp.status_code == 200

        # Invalid model_name rejected safely
        bad_model_resp = await client.get(
            "/models/bad-model!name/metrics",
            headers={"X-Internal-Api-Key": "test-internal-secret"},
        )
        assert bad_model_resp.status_code == 400
