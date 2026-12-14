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


@pytest.mark.anyio
async def test_20_plus_held_out_samples_column_order_and_threshold_configurability(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    transport = httpx.ASGITransport(app=ml_main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
        fraud_samples = [
            (await client.get(f"/samples/fraudulent?index={idx}")).json()["features"]
            for idx in range(25)
        ]
        legit_samples = [
            (await client.get(f"/samples/legitimate?index={idx}")).json()["features"]
            for idx in range(25)
        ]

        for model_name in ("logistic_regression", "random_forest", "xgboost"):
            fraud_batch = await client.post(
                "/predict/batch",
                json={"model_name": model_name, "transactions": fraud_samples},
            )
            legit_batch = await client.post(
                "/predict/batch",
                json={"model_name": model_name, "transactions": legit_samples},
            )
            assert fraud_batch.status_code == 200
            assert legit_batch.status_code == 200

            f_body = fraud_batch.json()
            l_body = legit_batch.json()
            assert f_body["total_processed"] == 25
            assert l_body["total_processed"] == 25
            assert f_body["threshold"] == 0.5
            # Real held-out models should catch majority of the 25 fraud samples without flagging all legit samples
            assert f_body["fraud_count"] >= 15
            assert l_body["legitimate_count"] >= 20
            for pred in f_body["predictions"] + l_body["predictions"]:
                assert 0.0 <= pred["fraud_probability"] <= 1.0
                assert pred["prediction"] == (1 if pred["fraud_probability"] >= 0.5 else 0)

        # Column permutation invariance on single transaction
        sample_tx = fraud_samples[0]
        reversed_tx = {col: sample_tx[col] for col in reversed(FEATURE_COLUMNS)}
        p1 = (await client.post("/predict", json={"model_name": "xgboost", **sample_tx})).json()
        p2 = (await client.post("/predict", json={"model_name": "xgboost", **reversed_tx})).json()
        assert p1["fraud_probability"] == p2["fraud_probability"]

        # Threshold configurability (explicit request & env override) + strict rejection of out-of-range
        rf_borderline = fraud_samples[7]  # RF prob ~0.2393
        r_low = await client.post(
            "/predict",
            json={"model_name": "random_forest", "threshold": 0.2, **rf_borderline},
        )
        r_high = await client.post(
            "/predict",
            json={"model_name": "random_forest", "threshold": 0.5, **rf_borderline},
        )
        assert r_low.status_code == 200 and r_high.status_code == 200
        assert r_low.json()["fraud_probability"] == r_high.json()["fraud_probability"]
        assert r_low.json()["threshold"] == 0.2
        assert r_high.json()["threshold"] == 0.5
        if r_low.json()["fraud_probability"] >= 0.2 and r_high.json()["fraud_probability"] < 0.5:
            assert r_low.json()["prediction"] == 1
            assert r_high.json()["prediction"] == 0

        bad_thr = await client.post(
            "/predict",
            json={"model_name": "xgboost", "threshold": 1.5, **sample_tx},
        )
        assert bad_thr.status_code == 422

        monkeypatch.setenv("DECISION_THRESHOLD_RANDOM_FOREST", "0.35")
        models_resp = (await client.get("/models")).json()
        rf_entry = next(m for m in models_resp["models"] if m["model_name"] == "random_forest")
        assert rf_entry["decision_threshold"] == 0.35
        env_pred = (await client.post("/predict", json={"model_name": "random_forest", **sample_tx})).json()
        assert env_pred["threshold"] == 0.35


@pytest.mark.anyio
async def test_analytics_snapshot_fallback_when_csv_absent(tmp_path: pytest.TempPathFactory, monkeypatch: pytest.MonkeyPatch) -> None:
    from app.analytics import dataset_analytics, snapshots

    metrics_tmp = tmp_path / "metrics"
    snap_path = snapshots.export_dataset_analytics_snapshot(metrics_dir=metrics_tmp)
    assert snap_path.exists()

    missing_csv = tmp_path / "nonexistent_creditcard.csv"
    monkeypatch.setattr(dataset_analytics, "DEFAULT_DATASET_PATH", missing_csv)
    monkeypatch.setattr(dataset_analytics, "METRICS_DIR", metrics_tmp)

    fallback = dataset_analytics.get_dataset_analytics(selected_feature="V14")
    assert fallback["overview"]["total_transactions"] == 284807
    assert fallback["selected_feature_distribution"]["feature"] == "V14"
    assert len(fallback["selected_feature_distribution"]["bins"]) == 12

    # Explicit non-existent path must still raise DatasetNotFoundError
    with pytest.raises(dataset_analytics.DatasetNotFoundError):
        dataset_analytics.get_dataset_analytics(selected_feature="V14", dataset_path=missing_csv)
