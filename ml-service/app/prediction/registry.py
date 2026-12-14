"""Centralized model registry for discovering, validating, and loading saved ML artifacts."""

import io
import json
import logging
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
import joblib

from app.config import ARTIFACTS_BUNDLE_URL, ARTIFACTS_DIR, MODEL_DISPLAY_NAMES, resolve_decision_threshold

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

    def __init__(
        self,
        artifacts_dir: Optional[Path] = None,
        bundle_url: Optional[str] = None,
    ) -> None:
        self.artifacts_dir = Path(artifacts_dir) if artifacts_dir is not None else ARTIFACTS_DIR
        self.bundle_url = bundle_url if bundle_url is not None else ARTIFACTS_BUNDLE_URL
        self._models: Dict[str, LoadedModelBundle] = {}
        self._load_errors: Dict[str, str] = {}
        self._bootstrap_attempted = False
        self.refresh()

    @staticmethod
    def _extract_bundle_safely(archive_bytes: bytes, dest_dir: Path) -> None:
        """Extract a model artifact zip archive after validating all paths against zip-slip."""
        resolved_dest = dest_dir.resolve()
        resolved_dest.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(io.BytesIO(archive_bytes)) as zf:
            for member in zf.infolist():
                normalized = member.filename.replace("\\", "/").lstrip("/")
                if normalized.startswith("app/artifacts/"):
                    normalized = normalized[len("app/artifacts/") :]
                elif normalized.startswith("artifacts/"):
                    normalized = normalized[len("artifacts/") :]
                if not normalized:
                    continue
                target = (resolved_dest / normalized).resolve()
                if not target.is_relative_to(resolved_dest):
                    raise ValueError(f"Unsafe path in artifact bundle: {member.filename}")
                if member.is_dir():
                    target.mkdir(parents=True, exist_ok=True)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(member) as src, open(target, "wb") as dst:
                        dst.write(src.read())

    def _maybe_bootstrap_artifacts(self) -> None:
        """Optionally download a hosted zip of trained artifacts if artifacts_dir has no models."""
        if self._bootstrap_attempted or not self.bundle_url:
            return
        self._bootstrap_attempted = True

        if not self.bundle_url.lower().startswith(("https://", "http://")):
            self._load_errors["_bundle"] = "ARTIFACTS_BUNDLE_URL must start with https:// or http://"
            return

        try:
            with httpx.Client(timeout=60.0, follow_redirects=True) as client:
                response = client.get(self.bundle_url)
                response.raise_for_status()
                content = response.content
            if len(content) > 30 * 1024 * 1024:
                raise ValueError("Artifact bundle exceeds 30 MB safety limit.")
            self._extract_bundle_safely(content, self.artifacts_dir)
        except Exception as exc:
            logger.warning("Failed bootstrapping artifacts bundle: %s", exc)
            self._load_errors["_bundle"] = f"Failed to fetch ARTIFACTS_BUNDLE_URL: {exc}"

    def refresh(self) -> None:
        """Scan artifacts_dir and load only valid, intact model bundles."""
        self._models.clear()
        self._load_errors.clear()

        if not self.artifacts_dir.exists():
            self._maybe_bootstrap_artifacts()
            if not self.artifacts_dir.exists():
                self._load_errors.setdefault(
                    "_artifacts",
                    f"Artifacts directory does not exist: {self.artifacts_dir}",
                )
                return

        has_model_dirs = any(
            d.is_dir() and d.name != "metrics" for d in self.artifacts_dir.iterdir()
        )
        if not has_model_dirs:
            self._maybe_bootstrap_artifacts()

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

        if not self._models and not self._load_errors:
            self._load_errors["_artifacts"] = (
                f"No trained model directories found in {self.artifacts_dir}. "
                "Set ARTIFACTS_BUNDLE_URL to a hosted fraudshield_artifacts_bundle.zip or provision saved model directories in app/artifacts."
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
                    "decision_threshold": resolve_decision_threshold(
                        model_name=bundle.model_name,
                        bundle_default=float(bundle.metadata.get("decision_threshold", 0.5)),
                    ),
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
