"""Health check and schema configuration tests for the FastAPI ML service."""

import unittest
import httpx

from app.config import FEATURE_COLUMNS, TARGET_COLUMN
from app.main import app


class TestMlServiceHealth(unittest.IsolatedAsyncioTestCase):
    """Verify health endpoint contract and Kaggle feature schema invariants."""

    async def test_health_endpoint_returns_ok(self) -> None:
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://testserver") as client:
            response = await client.get("/health")

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["service"], "fraudshield-ml-service")
        self.assertIsInstance(payload["models_loaded"], bool)
        self.assertIsInstance(payload["available_models"], list)
        self.assertEqual(payload["ml_service_available"], len(payload["available_models"]) > 0)
        self.assertEqual(payload["models_loaded"], len(payload["available_models"]) > 0)
        self.assertEqual(payload["expected_feature_count"], 30)
        self.assertTrue(payload["target_column_excluded_from_input"])

    def test_feature_columns_exclude_target_class(self) -> None:
        self.assertEqual(len(FEATURE_COLUMNS), 30)
        self.assertEqual(FEATURE_COLUMNS[0], "Time")
        self.assertEqual(FEATURE_COLUMNS[-1], "Amount")
        self.assertNotIn(TARGET_COLUMN, FEATURE_COLUMNS)


if __name__ == "__main__":
    unittest.main()
