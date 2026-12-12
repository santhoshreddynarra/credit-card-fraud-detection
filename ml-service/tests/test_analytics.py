"""Integration tests for FastAPI model evaluation, feature importance, and dataset analytics."""

import unittest
import httpx

from app.main import app


class TestFastApiAnalytics(unittest.IsolatedAsyncioTestCase):
    async def test_dataset_analytics_matches_kaggle_dataset(self) -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            resp = await client.get("/analytics/dataset?feature=V17")
            self.assertEqual(resp.status_code, 200)
            body = resp.json()

            overview = body["overview"]
            self.assertEqual(overview["total_transactions"], 284807)
            self.assertEqual(overview["legitimate_transactions"], 284315)
            self.assertEqual(overview["fraudulent_transactions"], 492)
            self.assertAlmostEqual(overview["fraud_percentage"], 0.1727, places=4)
            self.assertEqual(overview["missing_values"], 0)
            self.assertEqual(overview["duplicate_rows"], 1081)

            self.assertEqual(len(body["amount_distribution"]), 7)
            self.assertGreaterEqual(len(body["time_distribution"]), 48)
            self.assertIn("Class", body["correlations"]["heatmap_columns"])
            self.assertEqual(body["selected_feature_distribution"]["feature"], "V17")
            self.assertEqual(len(body["selected_feature_distribution"]["bins"]), 12)

            bad_resp = await client.get("/analytics/dataset?feature=InvalidFeature")
            self.assertEqual(bad_resp.status_code, 400)

    async def test_models_analytics_curves_and_confusion_matrices(self) -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            resp = await client.get("/analytics/models")
            self.assertEqual(resp.status_code, 200)
            body = resp.json()

            self.assertEqual(body["total_models"], 3)
            model_names = {m["model_name"] for m in body["models"]}
            self.assertEqual(model_names, {"logistic_regression", "random_forest", "xgboost"})

            for model in body["models"]:
                self.assertTrue(model["curves_available"])
                self.assertGreater(len(model["roc_curve"]), 10)
                self.assertGreater(len(model["pr_curve"]), 10)
                cm = model["confusion_matrix"]
                self.assertEqual(cm["tn"] + cm["fp"] + cm["fn"] + cm["tp"], 56746)

            cm_resp = await client.get("/analytics/models/xgboost/confusion-matrix")
            self.assertEqual(cm_resp.status_code, 200)
            cm_body = cm_resp.json()
            self.assertEqual(cm_body["test_confusion_matrix"]["tp"], 74)
            self.assertEqual(cm_body["test_confusion_matrix"]["fn"], 21)

            not_found = await client.get("/analytics/models/missing_model/confusion-matrix")
            self.assertEqual(not_found.status_code, 404)

    async def test_feature_importance_for_tree_and_linear_models(self) -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            for tree_model in ("random_forest", "xgboost"):
                resp = await client.get(f"/analytics/models/{tree_model}/feature-importance?top_n=10")
                self.assertEqual(resp.status_code, 200)
                body = resp.json()
                self.assertTrue(body["is_tree_model"])
                self.assertFalse(body["signed_coefficients"])
                self.assertEqual(len(body["top_features"]), 10)
                self.assertEqual(body["total_features"], 30)
                self.assertFalse(body["shap_status"]["available"])

            lr_resp = await client.get("/analytics/models/logistic_regression/feature-importance?top_n=10")
            self.assertEqual(lr_resp.status_code, 200)
            lr_body = lr_resp.json()
            self.assertFalse(lr_body["is_tree_model"])
            self.assertTrue(lr_body["signed_coefficients"])
            self.assertIsNotNone(lr_body["top_features"][0]["coefficient"])


if __name__ == "__main__":
    unittest.main()
