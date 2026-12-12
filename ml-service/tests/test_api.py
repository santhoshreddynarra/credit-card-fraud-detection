"""API integration tests for FastAPI endpoints backed by trained Phase 2 artifacts."""

import tempfile
import unittest
from pathlib import Path

import httpx

from app.config import FEATURE_COLUMNS
from app.main import app, get_registry
from app.prediction.registry import ModelRegistry


def _build_sample_transaction(is_fraud_like: bool = False) -> dict:
    if is_fraud_like:
        # Sample pattern resembling anomalous PCA coordinates
        tx = {"Time": 406.0, "Amount": 0.0}
        values = {
            "V1": -2.312227, "V2": 1.951992, "V3": -1.609851, "V4": 3.997906,
            "V5": -0.522188, "V6": -1.426545, "V7": -2.537387, "V8": 1.391657,
            "V9": -2.770089, "V10": -2.772272, "V11": 3.202033, "V12": -2.899907,
            "V13": -0.595222, "V14": -4.289254, "V15": 0.389724, "V16": -1.140747,
            "V17": -2.830056, "V18": -0.016822, "V19": 0.416956, "V20": 0.126911,
            "V21": 0.517232, "V22": -0.035049, "V23": -0.465211, "V24": 0.320198,
            "V25": 0.044519, "V26": 0.177840, "V27": 0.261145, "V28": -0.143276,
        }
        tx.update(values)
        return tx

    tx = {"Time": 0.0, "Amount": 149.62}
    values = {
        "V1": -1.359807, "V2": -0.072781, "V3": 2.536347, "V4": 1.378155,
        "V5": -0.338321, "V6": 0.462388, "V7": 0.239599, "V8": 0.098698,
        "V9": 0.363787, "V10": 0.090794, "V11": -0.551600, "V12": -0.617801,
        "V13": -0.991390, "V14": -0.311169, "V15": 1.468177, "V16": -0.470401,
        "V17": 0.207971, "V18": 0.025791, "V19": 0.403993, "V20": 0.251412,
        "V21": -0.018307, "V22": 0.277838, "V23": -0.110474, "V24": 0.066928,
        "V25": 0.128539, "V26": -0.189115, "V27": 0.133558, "V28": -0.021053,
    }
    tx.update(values)
    return tx


class TestFastApiEndpoints(unittest.IsolatedAsyncioTestCase):
    def tearDown(self) -> None:
        app.dependency_overrides.clear()

    async def test_openapi_docs_and_models_endpoints(self) -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            docs_resp = await client.get("/docs")
            self.assertEqual(docs_resp.status_code, 200)

            openapi_resp = await client.get("/openapi.json")
            self.assertEqual(openapi_resp.status_code, 200)
            paths = openapi_resp.json()["paths"]
            for expected_path in ("/health", "/models", "/models/{model_name}/metrics", "/predict", "/predict/batch"):
                self.assertIn(expected_path, paths)

            models_resp = await client.get("/models")
            self.assertEqual(models_resp.status_code, 200)
            models_data = models_resp.json()
            self.assertEqual(models_data["total_models"], 3)
            model_names = {item["model_name"] for item in models_data["models"]}
            self.assertEqual(model_names, {"logistic_regression", "random_forest", "xgboost"})

            for model_name in model_names:
                metrics_resp = await client.get(f"/models/{model_name}/metrics")
                self.assertEqual(metrics_resp.status_code, 200)
                metrics_body = metrics_resp.json()
                self.assertEqual(metrics_body["model_name"], model_name)
                self.assertIn("train_metrics", metrics_body["metrics"])
                self.assertIn("test_metrics", metrics_body["metrics"])

    async def test_single_and_batch_predictions_across_all_trained_models(self) -> None:
        legit_tx = _build_sample_transaction(is_fraud_like=False)
        fraud_tx = _build_sample_transaction(is_fraud_like=True)
        # Include Class intentionally to verify Class is excluded from inference
        fraud_tx_with_class = {**fraud_tx, "Class": 0}

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            probs = {}
            for model_name in ("logistic_regression", "random_forest", "xgboost"):
                single_resp = await client.post(
                    "/predict",
                    json={"model_name": model_name, **fraud_tx_with_class},
                )
                self.assertEqual(single_resp.status_code, 200)
                single_body = single_resp.json()
                self.assertEqual(single_body["model_name"], model_name)
                self.assertIn(single_body["prediction"], (0, 1))
                self.assertGreaterEqual(single_body["fraud_probability"], 0.0)
                self.assertLessEqual(single_body["fraud_probability"], 1.0)
                self.assertIn(single_body["risk_level"], ("LOW", "MEDIUM", "HIGH"))
                probs[model_name] = single_body["fraud_probability"]

                batch_resp = await client.post(
                    "/predict/batch",
                    json={"model_name": model_name, "transactions": [legit_tx, fraud_tx]},
                )
                self.assertEqual(batch_resp.status_code, 200)
                batch_body = batch_resp.json()
                self.assertEqual(batch_body["model_name"], model_name)
                self.assertEqual(batch_body["total_processed"], 2)
                self.assertEqual(len(batch_body["predictions"]), 2)
                self.assertEqual(
                    batch_body["fraud_count"] + batch_body["legitimate_count"],
                    2,
                )

            # Distinct trained models must produce distinct probability scores
            self.assertGreater(len(set(probs.values())), 1)

    async def test_error_handling_unknown_model_invalid_input_and_corrupted_artifact(self) -> None:
        valid_tx = _build_sample_transaction(is_fraud_like=False)
        incomplete_tx = {k: v for k, v in valid_tx.items() if k != FEATURE_COLUMNS[1]}

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            unknown_resp = await client.post(
                "/predict",
                json={"model_name": "nonexistent_model", **valid_tx},
            )
            self.assertEqual(unknown_resp.status_code, 404)

            invalid_resp = await client.post(
                "/predict",
                json={"model_name": "xgboost", **incomplete_tx},
            )
            self.assertEqual(invalid_resp.status_code, 422)

            empty_batch_resp = await client.post(
                "/predict/batch",
                json={"model_name": "xgboost", "transactions": []},
            )
            self.assertEqual(empty_batch_resp.status_code, 422)

        with tempfile.TemporaryDirectory() as tmp:
            broken_dir = Path(tmp) / "broken_model"
            broken_dir.mkdir(parents=True)
            (broken_dir / "model_pipeline.joblib").write_text("corrupt", encoding="utf-8")
            broken_registry = ModelRegistry(artifacts_dir=Path(tmp))
            app.dependency_overrides[get_registry] = lambda: broken_registry

            async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
                models_resp = await client.get("/models")
                self.assertEqual(models_resp.status_code, 200)
                self.assertEqual(models_resp.json()["total_models"], 0)
                self.assertIn("broken_model", models_resp.json()["load_errors"])

                corrupt_metrics_resp = await client.get("/models/broken_model/metrics")
                self.assertEqual(corrupt_metrics_resp.status_code, 503)

    async def test_sample_transaction_retrieval_excludes_class(self) -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            for sample_type in ("legitimate", "fraudulent"):
                resp = await client.get(f"/samples/{sample_type}?index=0")
                self.assertEqual(resp.status_code, 200)
                body = resp.json()
                self.assertEqual(body["sample_type"], sample_type)
                self.assertTrue(body["class_excluded"])
                self.assertEqual(body["source_split"], "held_out_test_split")
                self.assertGreater(body["total_available"], 0)
                self.assertEqual(set(body["features"].keys()), set(FEATURE_COLUMNS))
                self.assertNotIn("Class", body["features"])

            bad_type_resp = await client.get("/samples/unknown")
            self.assertEqual(bad_type_resp.status_code, 400)


if __name__ == "__main__":
    unittest.main()
