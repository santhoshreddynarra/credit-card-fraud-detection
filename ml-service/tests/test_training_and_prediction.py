"""Unit tests for training, saving/loading, registry discovery, and prediction outputs."""

import tempfile
import unittest
from pathlib import Path

from app.config import FEATURE_COLUMNS, TARGET_COLUMN
from app.prediction.predictor import predict_batch, predict_single
from app.prediction.registry import ModelLoadError, ModelNotFoundError, ModelRegistry
from app.preprocessing.pipeline import prepare_train_test_split
from app.preprocessing.validator import DatasetValidationError
from app.training.logistic_regression import train_logistic_regression
from app.training.random_forest import train_random_forest
from app.training.xgboost_model import train_xgboost
from tests.test_preprocessing_pipeline import _make_imbalanced_dataframe


class TestTrainingRegistryAndPrediction(unittest.TestCase):
    def test_train_save_load_and_predict_all_three_models(self) -> None:
        df = _make_imbalanced_dataframe(n_legit=60, n_fraud=15)
        split = prepare_train_test_split(df, test_size=0.2, random_state=42)

        with tempfile.TemporaryDirectory() as tmp:
            artifacts_dir = Path(tmp)

            train_logistic_regression(split, artifacts_dir=artifacts_dir)
            train_random_forest(split, artifacts_dir=artifacts_dir, n_estimators=20)
            train_xgboost(split, artifacts_dir=artifacts_dir, n_estimators=20)

            registry = ModelRegistry(artifacts_dir=artifacts_dir)
            available = registry.available_model_names()
            self.assertEqual(
                set(available),
                {"logistic_regression", "random_forest", "xgboost"},
            )
            self.assertEqual(registry.load_errors, {})

            sample_dict = split.X_test.iloc[0].to_dict()
            sample_list = [sample_dict[col] for col in FEATURE_COLUMNS]
            batch_df = split.X_test.iloc[:5].copy()
            # Ensure Class is stripped if accidentally passed in batch input
            batch_df_with_target = batch_df.copy()
            batch_df_with_target[TARGET_COLUMN] = 1

            for model_name in ("logistic_regression", "random_forest", "xgboost"):
                metrics_info = registry.get_model_metrics(model_name)
                self.assertIn("train_metrics", metrics_info["metrics"])
                self.assertIn("test_metrics", metrics_info["metrics"])

                single_from_dict = predict_single(sample_dict, model_name, registry=registry)
                single_from_list = predict_single(sample_list, model_name, registry=registry)
                self.assertEqual(single_from_dict["model_name"], model_name)
                self.assertIn(single_from_dict["prediction"], (0, 1))
                self.assertGreaterEqual(single_from_dict["fraud_probability"], 0.0)
                self.assertLessEqual(single_from_dict["fraud_probability"], 1.0)
                self.assertIn(single_from_dict["risk_level"], ("LOW", "MEDIUM", "HIGH"))
                self.assertEqual(
                    single_from_dict["fraud_probability"],
                    single_from_list["fraud_probability"],
                )

                batch_res = predict_batch(batch_df_with_target, model_name, registry=registry)
                self.assertEqual(batch_res["total_transactions"], 5)
                self.assertEqual(len(batch_res["predictions"]), 5)
                self.assertEqual(
                    batch_res["fraud_count"] + batch_res["legitimate_count"],
                    5,
                )
                for row_pred in batch_res["predictions"]:
                    self.assertGreaterEqual(row_pred["fraud_probability"], 0.0)
                    self.assertLessEqual(row_pred["fraud_probability"], 1.0)

    def test_registry_handles_missing_and_corrupted_artifacts_gracefully(self) -> None:
        df = _make_imbalanced_dataframe(n_legit=40, n_fraud=10)
        split = prepare_train_test_split(df, test_size=0.2, random_state=42)

        with tempfile.TemporaryDirectory() as tmp:
            artifacts_dir = Path(tmp)
            train_logistic_regression(split, artifacts_dir=artifacts_dir)

            # Create one corrupted directory and one empty directory
            corrupted_dir = artifacts_dir / "corrupted_model"
            corrupted_dir.mkdir(parents=True)
            (corrupted_dir / "model_pipeline.joblib").write_text("corrupted-bytes", encoding="utf-8")

            missing_dir = artifacts_dir / "empty_model"
            missing_dir.mkdir(parents=True)

            registry = ModelRegistry(artifacts_dir=artifacts_dir)
            self.assertEqual(registry.available_model_names(), ["logistic_regression"])
            self.assertIn("corrupted_model", registry.load_errors)
            self.assertIn("empty_model", registry.load_errors)

            with self.assertRaises(ModelLoadError):
                registry.get_model_bundle("corrupted_model")

            with self.assertRaises(ModelNotFoundError):
                registry.get_model_bundle("nonexistent_model")

    def test_predict_single_rejects_missing_feature(self) -> None:
        df = _make_imbalanced_dataframe(n_legit=40, n_fraud=10)
        split = prepare_train_test_split(df, test_size=0.2, random_state=42)

        with tempfile.TemporaryDirectory() as tmp:
            artifacts_dir = Path(tmp)
            train_logistic_regression(split, artifacts_dir=artifacts_dir)
            registry = ModelRegistry(artifacts_dir=artifacts_dir)

            incomplete = split.X_test.iloc[0].to_dict()
            incomplete.pop("V1")

            with self.assertRaises(DatasetValidationError):
                predict_single(incomplete, "logistic_regression", registry=registry)

    def test_registry_reports_empty_dir_and_rejects_zip_slip_bundles(self) -> None:
        import io
        import zipfile

        with tempfile.TemporaryDirectory() as tmp:
            missing_dir = Path(tmp) / "does_not_exist"
            missing_reg = ModelRegistry(artifacts_dir=missing_dir, bundle_url="")
            self.assertEqual(missing_reg.available_model_names(), [])
            self.assertIn("_artifacts", missing_reg.load_errors)

            empty_dir = Path(tmp) / "empty_artifacts"
            empty_dir.mkdir(parents=True)
            empty_reg = ModelRegistry(artifacts_dir=empty_dir, bundle_url="")
            self.assertEqual(empty_reg.available_model_names(), [])
            self.assertIn("_artifacts", empty_reg.load_errors)

            buf = io.BytesIO()
            with zipfile.ZipFile(buf, "w") as zf:
                zf.writestr("../escape.txt", "bad")
            with self.assertRaises(ValueError):
                ModelRegistry._extract_bundle_safely(buf.getvalue(), empty_dir)

            wrapped_buf = io.BytesIO()
            with zipfile.ZipFile(wrapped_buf, "w") as zf:
                zf.writestr("artifacts/xgboost/placeholder.txt", "ok")
            ModelRegistry._extract_bundle_safely(wrapped_buf.getvalue(), empty_dir)
            self.assertTrue((empty_dir / "xgboost" / "placeholder.txt").exists())


if __name__ == "__main__":
    unittest.main()
