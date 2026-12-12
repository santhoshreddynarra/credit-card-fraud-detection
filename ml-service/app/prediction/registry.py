"""Centralized model registry for discovering, validating, and loading saved ML artifacts."""

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib

from app.config import ARTIFACTS_DIR, MODEL_DISPLAY_NAMES

logger = logging.getLogger(__name__)


class ModelNotFoundError(KeyError):
    """Raised when a requested model is not present in the registry."""


class ModelLoadError(RuntimeError):
    """Raised when a model artifact exists but cannot be safely loaded."""


@dataclass
class LoadedModelBundle:
    """In-memory representation of a validated, loadable model artifact."""

    model_name: str
    display_name: str
    pipeline: Any
    metadata: Dict[str, Any]
    metrics: Dict[str, Any]
    artifact_dir: Path


class ModelRegistry:
    """Discovers and caches validated model pipelines from the artifacts directory."""

    def __init__(self, artifacts_dir: Optional[Path] = None) -> None:
        self.artifacts_dir = Path(artifacts_dir) if artifacts_dir is not None else ARTIFACTS_DIR
        self._models: Dict[str, LoadedModelBundle] = {}
        self._load_errors: Dict[str, str] = {}
        self.refresh()

    def refresh(self) -> None:
        """Scan artifacts_dir and load only valid, intact model bundles."""
        self._models.clear()
        self._load_errors.clear()

        if not self.artifacts_dir.exists():
            return

        for candidate_dir in sorted(self.artifacts_dir.iterdir()):
            if not candidate_dir.is_dir() or candidate_dir.name == "metrics":
                continue

            model_name = candidate_dir.name
            pipeline_path = candidate_dir / "model_pipeline.joblib"
            metadata_path = candidate_dir / "metadata.json"
            metrics_path = candidate_dir / "metrics.json"

            if not pipeline_path.exists():
                self._load_errors[model_name] = f"Missing artifact file: {pipeline_path.name}"
                continue

            try:
                pipeline = joblib.load(pipeline_path)
                if not hasattr(pipeline, "predict") or not hasattr(pipeline, "predict_proba"):
                    raise ModelLoadError(
                        f"Loaded object for '{model_name}' lacks predict/predict_proba methods."
                    )

                metadata = self._read_json_file(metadata_path, required=True)
                metrics = self._read_json_file(metrics_path, required=True)
            except Exception as exc:
                logger.warning("Failed to load model '%s': %s", model_name, exc)
                self._load_errors[model_name] = str(exc)
                continue

            display_name = str(
                metadata.get("display_name")
                or MODEL_DISPLAY_NAMES.get(model_name)
                or model_name
            )
            self._models[model_name] = LoadedModelBundle(
                model_name=model_name,
                display_name=display_name,
                pipeline=pipeline,
                metadata=metadata,
                metrics=metrics,
                artifact_dir=candidate_dir,
            )

    @staticmethod
    def _read_json_file(path: Path, required: bool = False) -> Dict[str, Any]:
        if not path.exists():
            if required:
                raise FileNotFoundError(f"Missing required artifact file: {path.name}")
            return {}
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        if not isinstance(data, dict):
            raise ValueError(f"Expected JSON object in {path.name}")
        return data

    @property
    def load_errors(self) -> Dict[str, str]:
        """Return any per-directory load errors encountered during discovery."""
        return dict(self._load_errors)

    def available_model_names(self) -> List[str]:
        """Return names of models that loaded cleanly and are ready for inference."""
        return list(self._models.keys())

    def list_models(self) -> List[Dict[str, Any]]:
        """Return metadata and test-metric summaries for all available models."""
        summaries: List[Dict[str, Any]] = []
        for bundle in self._models.values():
            test_metrics = bundle.metrics.get("test_metrics", {})
            summaries.append(
                {
                    "model_name": bundle.model_name,
                    "display_name": bundle.display_name,
                    "algorithm": bundle.metadata.get("algorithm"),
                    "imbalance_strategy": bundle.metadata.get("imbalance_strategy"),
                    "feature_count": bundle.metadata.get("feature_count"),
                    "decision_threshold": bundle.metadata.get("decision_threshold", 0.5),
                    "trained_at": bundle.metadata.get("trained_at"),
                    "test_metrics": test_metrics,
                }
            )
        return summaries

    def get_model_bundle(self, model_name: str) -> LoadedModelBundle:
        """Retrieve a loaded model bundle by name or raise ModelNotFoundError."""
        if model_name not in self._models:
            if model_name in self._load_errors:
                raise ModelLoadError(
                    f"Model '{model_name}' could not be loaded: {self._load_errors[model_name]}"
                )
            raise ModelNotFoundError(
                f"Model '{model_name}' is not available. Available models: {self.available_model_names()}"
            )
        return self._models[model_name]

    def get_model_metrics(self, model_name: str) -> Dict[str, Any]:
        """Return full training and test evaluation metrics for a registered model."""
        bundle = self.get_model_bundle(model_name)
        return {
            "model_name": bundle.model_name,
            "display_name": bundle.display_name,
            "metadata": bundle.metadata,
            "metrics": bundle.metrics,
        }

    def get_comparison_summary(self) -> Dict[str, Any]:
        """Return comparison metrics across all loadable models plus any discovery warnings."""
        return {
            "available_models": self.available_model_names(),
            "models": self.list_models(),
            "load_errors": self.load_errors,
        }
