# FraudShield — HTTP 404, Model Discovery & Dashboard Fix Report

> **Verification Policy:** All route contracts, live HTTP probes, Vercel API metadata, artifact statuses, and automated test results in this document were directly observed during inspection. Local commits (`git push` deferred pending authorization) contain all code fixes; external Render/Vercel/Atlas dashboard settings require manual user updates.

---

## 1. Exact Cause of HTTP 404 (`GET /models`)

Live probing paired with route inspection across `ml-service/app/main.py` and `server/src/services/mlService.js` proved the exact root cause:
- `GET https://credit-card-fraud-backend-rx3j.onrender.com/api/health` returned **`mlService.url = "https://credit-card-fraud-detection-kdkf.onrender.com"`**.
- Direct probes against `https://credit-card-fraud-detection-kdkf.onrender.com` revealed it is **not** this repository's `ml-service/` FastAPI app — it is an **older legacy single-model Flask/Werkzeug service**:
  - `GET /health` → `HTTP 200` (`{"feature_count":30,"metrics":{"pr_auc":0.8790551796218564,"roc_auc":0.9725846057331204},"model_loaded":true,"status":"healthy"}`)
  - `POST /predict` → `HTTP 400` (`{"error":"Missing required feature(s): [...]"}`)
  - `GET /models`, `GET /api/models`, `GET /analytics/dataset`, `GET /docs`, `GET /openapi.json` → All return **Flask HTML `404 Not Found`** (`<!doctype html><html lang=en><title>404 Not Found</title>`).
- **Root Cause:** Render's `ML_SERVICE_URL` on `fraudshield-server` still points to the legacy Flask deployment (`kdkf`) instead of a Render deployment of `ml-service/app/main.py`. There was **no** `/api` prefix mismatch inside this repo's Express ↔ FastAPI code.
- **Why the UI Simultaneously Said `API & ML Online`:** The deployed Express backend (`commit 29e14ea`) checked only whether `GET /health` returned `HTTP 200`, so `kdkf` returning `{status: "healthy"}` falsely triggered `mlService.status = "connected"` → `API & ML Online` in `TopNavbar`, even though `/models` and `/analytics/*` do not exist on `kdkf`.

---

## 2. Actual FastAPI Endpoints Discovered (`ml-service/app/main.py`)

Verified directly from [ml-service/app/main.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/main.py) (zero `APIRouter` prefix):
- `GET /` — Service metadata (`"service": "fraudshield-ml-service"`)
- `GET /health` — `HealthResponse` (`service`, `ml_service_available`, `models_loaded`, `available_models`)
- `GET /models` — Discovers & lists loaded models (`total_models`, `models`, `load_errors`)
- `GET /models/{model_name}/metrics` — Saved train/test evaluation metrics and split metadata
- `POST /predict` — Single transaction inference (`model_name`, optional `threshold` in `(0, 1)`, `30` features)
- `POST /predict/batch` — Batch inference (`model_name`, optional `threshold` in `(0, 1)`, up to `10,000` rows)
- `GET /samples/{sample_type}` — Real held-out test sample (`class_excluded: true`)
- `GET /analytics/dataset` — Dataset stats, dollar/hourly bins, correlations, feature histograms
- `GET /analytics/models`, `GET /analytics/models/{model_name}`, `.../confusion-matrix`, `.../feature-importance`

---

## 3. Express Gateway Contract & Readiness Improvements

- **Express Routes Preserved ([server/src/routes/](file:///c:/Users/USER/credit-card-fraud/server/src/routes/index.js)):** React calls `/api/health`, `/api/models`, `/api/models/:modelName/metrics`, `/api/predictions/*`, and `/api/analytics/*` cleanly. Express [mlService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/mlService.js) forwards directly to FastAPI `/health`, `/models`, `/models/:modelName/metrics`, `/predict`, `/predict/batch`, `/samples/:sampleType`, and `/analytics/*`.
- **Fixed False-Positive `API & ML Online` Indicator:**
  - [mlService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/mlService.js) `checkMlHealth()` now validates `details.service === 'fraudshield-ml-service'`, `typeof details.models_loaded === 'boolean'`, and `Array.isArray(details.available_models)`:
    - Returns **`incompatible`** when `/health` does not match FraudShield FastAPI (such as legacy Flask `kdkf`).
    - Returns **`degraded`** when FastAPI is reachable but `models_loaded === false` (`available_models.length === 0`).
    - Returns **`connected`** only when FastAPI is compatible **and** `>= 1` model is loaded.
  - [healthController.js](file:///c:/Users/USER/credit-card-fraud/server/src/controllers/healthController.js) now returns an explicit `readiness` object separating `expressReachable`, `mlReachable`, `mlServiceCompatible`, `modelsLoaded`, `availableModelsCount`, and `databaseConnected`.
  - [DashboardLayout.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/layout/DashboardLayout.jsx) & [ServiceConnectivityCard.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/dashboard/ServiceConnectivityCard.jsx) now display **`API Online • ML Misconfigured`** or **`API Online • ML Degraded`** instead of claiming `API & ML Online` unless models are genuinely loaded.

---

## 4. Model Artifact Loading Status

Inspected `ml-service/app/artifacts/`, [.gitignore](file:///c:/Users/USER/credit-card-fraud/.gitignore), and [registry.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/prediction/registry.py):
- **Locally Verified & Loaded (`3 / 3` models):**
  - `logistic_regression` (`3.55 KiB`, `LogisticRegression`, `class_weight='balanced'`)
  - `random_forest` (`3.70 MiB`, `RandomForestClassifier`, `150` trees, `class_weight='balanced_subsample'`)
  - `xgboost` (`0.51 MiB`, `XGBClassifier`, `200` trees, `scale_pos_weight=599.4762`)
- **Why Artifacts Would Be Missing on Render Without Provisioning:** [.gitignore](file:///c:/Users/USER/credit-card-fraud/.gitignore) intentionally excludes `ml-service/app/artifacts/*` (except `.gitkeep`) and `*.csv` datasets. A fresh Render container therefore relies on `ARTIFACTS_BUNDLE_URL` (auto-extracted cleanly by `ModelRegistry._extract_bundle_safely`, now also stripping optional `app/artifacts/` or `artifacts/` archive prefixes).
- **Portable Bundle Built Locally (Gitignored):** Created `ml-service/dist/fraudshield_artifacts_bundle.zip` (`1.60 MiB`) via [build_artifacts_bundle.py](file:///c:/Users/USER/credit-card-fraud/ml-service/scripts/build_artifacts_bundle.py) containing all `3` `.joblib` pipelines, metadata/metrics JSONs, PNG plots, and aggregate-only analytics/curve snapshots.

---

## 5. Dashboard Statistics Root Cause

Investigated why **Total Transactions**, **Legitimate Transactions**, **Fraudulent Transactions**, **Fraud Percentage**, and **Fraud vs Legitimate Distribution** showed **`Unavailable`**:
1. In [DashboardPage.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/pages/DashboardPage.jsx) & [DatasetStatsGrid.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/dashboard/DatasetStatsGrid.jsx), dashboard metrics draw from **two non-MongoDB sources**:
   - `GET /api/analytics/dataset` (dataset overview & binned charts, independent of MongoDB)
   - `GET /api/models/:modelName/metrics` (`metadata.split_summary` fallback, also independent of MongoDB)
2. Both failed with **`HTTP 502`** because live Render `ML_SERVICE_URL` pointed to legacy Flask `kdkf`, which returned HTML `404` on `/models` and `/analytics/dataset`.
3. Even after pointing Render to `ml-service/`, Render Free Tier has ephemeral storage and gitignores `creditcard.csv` (`143.84 MiB`). Therefore, added compact **zero-raw-row** aggregate fallback snapshots ([snapshots.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/snapshots.py), [dataset_analytics.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/dataset_analytics.py), [model_analytics.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/model_analytics.py)) packaged inside `fraudshield_artifacts_bundle.zip` (`dataset_analytics_snapshot.json`, `evaluation_curves_snapshot.json`), plus added `datasetOverview` fallback to [ClassDistributionChart.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/charts/ClassDistributionChart.jsx). MongoDB is **not** required for dataset or model analytics.

---

## 6. Files Changed Across This End-to-End Fix

- **ML Service:** [config.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/config.py), [schemas.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/schemas.py), [predictor.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/prediction/predictor.py), [registry.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/prediction/registry.py), [main.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/main.py), [snapshots.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/snapshots.py), [dataset_analytics.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/dataset_analytics.py), [model_analytics.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/model_analytics.py), [build_artifacts_bundle.py](file:///c:/Users/USER/credit-card-fraud/ml-service/scripts/build_artifacts_bundle.py), [.env.production.example](file:///c:/Users/USER/credit-card-fraud/ml-service/.env.production.example), [test_e2e_workflow.py](file:///c:/Users/USER/credit-card-fraud/ml-service/tests/test_e2e_workflow.py), [test_training_and_prediction.py](file:///c:/Users/USER/credit-card-fraud/ml-service/tests/test_training_and_prediction.py)
- **Express Backend:** [env.js](file:///c:/Users/USER/credit-card-fraud/server/src/config/env.js), [server.js](file:///c:/Users/USER/credit-card-fraud/server/src/server.js), [healthController.js](file:///c:/Users/USER/credit-card-fraud/server/src/controllers/healthController.js), [mlService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/mlService.js), [predictionService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/predictionService.js), [transactionValidator.js](file:///c:/Users/USER/credit-card-fraud/server/src/utils/transactionValidator.js), [render.yaml](file:///c:/Users/USER/credit-card-fraud/render.yaml), [.env.production.example](file:///c:/Users/USER/credit-card-fraud/server/.env.production.example), [securityAndE2E.test.js](file:///c:/Users/USER/credit-card-fraud/server/tests/securityAndE2E.test.js)
- **React Frontend:** [api.js](file:///c:/Users/USER/credit-card-fraud/client/src/services/api.js), [predictionService.js](file:///c:/Users/USER/credit-card-fraud/client/src/services/predictionService.js), [DashboardLayout.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/layout/DashboardLayout.jsx), [ServiceConnectivityCard.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/dashboard/ServiceConnectivityCard.jsx), [ClassDistributionChart.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/charts/ClassDistributionChart.jsx), [DashboardPage.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/pages/DashboardPage.jsx), [ModelSelector.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/models/ModelSelector.jsx), [FraudDetectionPage.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/pages/FraudDetectionPage.jsx), [apiIntegration.test.mjs](file:///c:/Users/USER/credit-card-fraud/client/tests/apiIntegration.test.mjs), `client/package-lock.json`

---

## 7. Automated & Loopback Tests Executed (Post-Edit)

- **`cd ml-service; python -m pytest -q`:** **`26 passed`** in `28.12s` (`0` failed, `0` skipped) — covers health/schema contracts, `Class` exclusion, column permutation invariance, `25` held-out fraud + `25` legitimate test rows across all `3` models, threshold configurability, snapshot fallback, zip-slip protection, and `artifacts/` prefix extraction.
- **`cd server; npm test`:** **`10 passed`** in `969ms` (`0` failed, `0` skipped) — covers `/api/health` readiness flags (`incompatible`/`degraded`/`connected`), team-scoped Vercel preview CORS & `OPTIONS` preflight, invalid `threshold` rejection (`400`), `90000ms` batch timeout, MongoDB credential redaction, and rate limiting.
- **`cd client; npm test && npm run build`:** **`5 passed`** (`322ms`), Vite `v6.4.6` production build passed in `5.04s` (`0` vulnerabilities).
- **Live Local Loopback Integration (`127.0.0.1:18001 ↔ 127.0.0.1:15001` under `NODE_ENV=production`):** Verified `/api/health` (`connected`, 3 models), `OPTIONS` CORS preflight (`204`), `403` untrusted origin, `GET /api/models` (`3` models), `GET /api/analytics/dataset` (`284,807` transactions), single scoring with injected `Class: 0` stripped on `LR` (`1.0`), `RF` (`0.893185`), `XGB` (`0.993474`), borderline RF threshold `@0.5 -> 0` vs `@0.2 -> 1`, CSV batch prediction, and `HTTP 400` validation error.

---

## 8. Production Endpoints & Vercel Inspection Verified

Direct live HTTP probes + Vercel MCP inspection (`prj_G1kfVBq6PucqWz1Zy3tnCfHB1JFU`) confirmed current live state:
- **`https://client-taupe-seven-57.vercel.app/`** → `HTTP 200` (Public React SPA; custom domain excluded from Vercel SSO, `VITE_API_URL` configured for `production` & `preview`, latest deployment `257dd58` is `READY`).
- **`https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app/`** → `HTTP 200` returning Vercel Authentication SSO login HTML (`ssoProtection.enabled: true`, `deploymentType: "all_except_custom_domains"`).
- **`GET https://credit-card-fraud-backend-rx3j.onrender.com/api/health`** → `HTTP 200` (`ACAO: https://client-taupe-seven-57.vercel.app`), currently reporting `database.status = "disconnected"` (`querySrv ENOTFOUND _mongodb._tcp.credit-card.zbhrupc.mongodb.net`) and legacy `mlService.url = "https://credit-card-fraud-detection-kdkf.onrender.com"`.
- **`OPTIONS /api/models`** → `HTTP 204` (`ACAO: https://client-taupe-seven-57.vercel.app`).
- **`GET /api/models` & `GET /api/analytics/dataset`** → `HTTP 502` because `kdkf` returns Flask HTML `404 Not Found`.
- **`GET /api/predictions`** → `HTTP 200` (`databaseStatus: "disconnected"`, `data: []`).
- **`GET /health` vs `GET /models` on `kdkf`** → Confirmed `kdkf` is an incompatible legacy Flask single-model service (`404` on `/models`, `/api/models`, `/docs`, `/openapi.json`; `400` on empty `POST /predict`).

---

## 9. Environment Variables Requiring Manual Dashboard Updates

1. **Render — FastAPI ML Service (`fraudshield-ml-service` or reconfigured `credit-card-fraud-detection-kdkf`):**
   - Root Directory: `ml-service`
   - Build Command: `pip install -r requirements.txt`
   - Start Command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Health Check Path: `/health`
   - Env vars: `ENV=production`, `ALLOWED_ORIGINS=https://credit-card-fraud-backend-rx3j.onrender.com`, `ARTIFACTS_DIR=app/artifacts`, `ARTIFACTS_BUNDLE_URL=<https://... URL to ml-service/dist/fraudshield_artifacts_bundle.zip>`, `ML_SERVICE_API_KEY=<shared secret>`, `DECISION_THRESHOLD=0.5`.
2. **Render — Express Backend (`fraudshield-server`, `credit-card-fraud-backend-rx3j`):**
   - `ML_SERVICE_URL` → Set to deployed **FastAPI `ml-service` HTTPS URL** (replace `https://credit-card-fraud-detection-kdkf.onrender.com`).
   - `ML_SERVICE_TIMEOUT_MS=60000`, `ML_SERVICE_BATCH_TIMEOUT_MS=90000`
   - `ML_SERVICE_API_KEY` → Matching shared secret from `ml-service`.
   - `CLIENT_URL=https://client-taupe-seven-57.vercel.app`
   - `MONGODB_URI` → Valid active MongoDB Atlas `mongodb+srv://...` connection string (supplied via Render dashboard; `credit-card.zbhrupc.mongodb.net` is currently `NXDOMAIN`).
3. **Vercel — `client` (`prj_G1kfVBq6PucqWz1Zy3tnCfHB1JFU`):**
   - `VITE_API_URL=https://credit-card-fraud-backend-rx3j.onrender.com` *(already set; project will auto-build once Git commits are pushed)*.
   - Optional: Disable Vercel Authentication SSO if you need public unauthenticated access on pinned preview URLs like `client-i15khlx1q-...` rather than `client-taupe-seven-57.vercel.app`.

---

## 10. Services Requiring Redeployment (After You Authorize `git push`)

1. **`fraudshield-ml-service` (Render):** Configure & deploy `ml-service/` with `ARTIFACTS_BUNDLE_URL`.
2. **`fraudshield-server` (Render):** Redeploy latest commit + update `ML_SERVICE_URL`.
3. **`client` (Vercel):** Auto-redeploys cleanly once commits are pushed (`VITE_API_URL` already configured).

---

## 11. Remaining Issues

- Live Vercel and Render services still run pre-push code and old Render dashboard env vars because `git push` is withheld pending authorization and Render/Atlas dashboards require manual credentials.
- `/api/predictions/samples/:type` requires `creditcard.csv` (`143.84 MiB`, gitignored) on FastAPI disk/persistent storage and will return `503 DatasetNotFoundError` cleanly if omitted on stateless Render Free Tier, whereas model predictions, model comparison (`metrics` + ROC/PR curves), and dashboard dataset statistics work cleanly via `fraudshield_artifacts_bundle.zip`.
