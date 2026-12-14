# FraudShield — Render Production Log Root-Cause & Architecture Fix Report

> **Strict Evidence Statement:** Every route, HTTP status, JSON response, DNS lookup, and test result below comes directly from live HTTP probes, DNS checks, and code execution in this environment. No credentials, URIs, or secrets are exposed. Live cloud verification honestly distinguishes **what is currently broken in Render configuration** from **what passed locally end-to-end**.

---

## 1. Exact Root Cause of All Route & HTTP 404 Failures

Direct live probing of both Render services (`https://credit-card-fraud-backend-rx3j.onrender.com` and `https://credit-card-fraud-detection-kdkf.onrender.com`) revealed a **service-role swap + missing artifact bundle on Render**, explaining every single log entry you shared:

1. **Why FastAPI Logged `404` on `GET /api/health`, `GET /api/models`, `GET /api/analytics/dataset` and `200` on `GET /`:**
   - Live probing established that **`https://credit-card-fraud-backend-rx3j.onrender.com` was reconfigured in Render to run FastAPI (`ml-service/`) instead of Express (`server/`)**!
   - Proof observed live on `https://credit-card-fraud-backend-rx3j.onrender.com`:
     - `GET /` → `HTTP 200`: `{"service":"fraudshield-ml-service","version":"1.0.0","health_endpoint":"/health","docs_url":"/docs"}`
     - `GET /health` → `HTTP 200`: `{"status":"ok","service":"fraudshield-ml-service","environment":"development",...,"models_loaded":false,"available_models":[]}`
     - `GET /models` → `HTTP 200`: `{"total_models":0,"models":[],"load_errors":{"_artifacts":"No trained model directories found in /opt/render/project/src/ml-service/app/artifacts..."}}`
     - `GET /api/health`, `GET /api/models`, `GET /api/analytics/dataset` → `HTTP 404 {"detail":"Not Found"}`
   - Because Vercel React (`VITE_API_URL=https://credit-card-fraud-backend-rx3j.onrender.com`) expects the **Express gateway** (`/api/*`) at `rx3j`, switching `rx3j` to FastAPI caused browser `/api/*` requests to hit FastAPI directly and fail with `404 {"detail":"Not Found"}` and CORS `HTTP 400 Disallowed CORS origin, headers`.

2. **Why Express Previously Logged `Upstream GET /models failed (HTTP 404)` & `Upstream GET /analytics/dataset failed (HTTP 404)`:**
   - Before `rx3j` was switched to FastAPI, Express's `ML_SERVICE_URL` pointed to **`https://credit-card-fraud-detection-kdkf.onrender.com`**.
   - Direct probes proved `kdkf` is **not** this repository's `ml-service/` FastAPI app — it is an **older legacy Flask app**:
     - `GET /health` → `HTTP 200` (`{"feature_count":30,"metrics":{"pr_auc":0.8790551796218564,"roc_auc":0.9725846057331204},"model_loaded":true,"status":"healthy"}`)
     - `POST /predict` → `HTTP 400` (`{"error":"Missing required feature(s): [...]"}`)
     - `GET /models`, `GET /api/models`, `GET /analytics/dataset`, `GET /docs`, `GET /openapi.json` → **Flask HTML `404 Not Found`**.

---

## 2. Verified & Consistent Route Contract (No `/api` Mismatch in Repo Code)

Inspected [ml-service/app/main.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/main.py) (zero `APIRouter` prefix), [server/src/routes/index.js](file:///c:/Users/USER/credit-card-fraud/server/src/routes/index.js), and [server/src/services/mlService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/mlService.js):

| Feature | Frontend → Express (`rx3j`, Root `server`) | Express → FastAPI (`kdkf`, Root `ml-service`) |
| :--- | :--- | :--- |
| Service Root | `GET /` (`fraudshield-backend`) | `GET /` (`fraudshield-ml-service`) |
| Health / Readiness | `GET /api/health` | `GET /health` |
| Model Discovery | `GET /api/models` | `GET /models` |
| Model Metrics | `GET /api/models/:modelName/metrics` | `GET /models/{model_name}/metrics` |
| Dataset Analytics | `GET /api/analytics/dataset` | `GET /analytics/dataset` |
| Model Analytics | `GET /api/analytics/models*` | `GET /analytics/models*` |
| Single Prediction | `POST /api/predictions/single` | `POST /predict` |
| Batch Prediction | `POST /api/predictions/batch` | `POST /predict/batch` |
| Real Samples | `GET /api/predictions/samples/:sampleType` | `GET /samples/{sample_type}` |

---

## 3. Whether `ML_SERVICE_URL` Was Correct

- **No — `ML_SERVICE_URL` was incorrect because of the service deployment mismatch:**
  - Keeping `ML_SERVICE_URL=https://credit-card-fraud-detection-kdkf.onrender.com` **becomes 100% valid without changing any URLs** once:
    1. **`credit-card-fraud-backend-rx3j`** runs **`server/` (Express)** (`Root Directory: server`), and
    2. **`credit-card-fraud-detection-kdkf`** runs **`ml-service/` (FastAPI)** (`Root Directory: ml-service`, `ARTIFACTS_BUNDLE_URL` configured).

---

## 4. Model Loading & Artifact Verification

- **Locally Verified (`3 / 3` models loaded in `ModelRegistry`):** `logistic_regression` (`3.55 KiB`), `random_forest` (`3.70 MiB`), and `xgboost` (`0.51 MiB`), using identical `ColumnTransformer(StandardScaler["Time","Amount"], passthrough["V1".."V28"])`.
- **Live Render FastAPI Observation (`GET https://credit-card-fraud-backend-rx3j.onrender.com/models`):**
  - Currently returns `total_models: 0` because [.gitignore](file:///c:/Users/USER/credit-card-fraud/.gitignore) keeps `ml-service/app/artifacts/*` and `creditcard.csv` out of Git, and `ARTIFACTS_BUNDLE_URL` is unset on Render.
  - Added clearer operator diagnostics in [registry.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/prediction/registry.py) and built the portable `1.60 MiB` archive `ml-service/dist/fraudshield_artifacts_bundle.zip` via [build_artifacts_bundle.py](file:///c:/Users/USER/credit-card-fraud/ml-service/scripts/build_artifacts_bundle.py) containing all `3` `.joblib` pipelines + aggregate-only analytics/curve snapshots (`dataset_analytics_snapshot.json`, `evaluation_curves_snapshot.json`).

---

## 5. MongoDB DNS Root Cause (`querySrv ENOTFOUND`)

- Ran direct DNS check: `nslookup -type=SRV _mongodb._tcp.credit-card.zbhrupc.mongodb.net 8.8.8.8` → **`Non-existent domain` (`NXDOMAIN`)**.
- **Conclusion:** This is **not** a password or IP-allowlist issue; the SRV hostname `credit-card.zbhrupc.mongodb.net` in `MONGODB_URI` does not exist in public DNS (cluster terminated, renamed, or deleted).
- **Graceful Behavior Confirmed:** [db.js](file:///c:/Users/USER/credit-card-fraud/server/src/config/db.js) catches `ENOTFOUND` safely without exposing credentials or crashing predictions (`persisted: false`, `databaseStatus: "disconnected"`).
- **Where to Obtain a New Connection String:** MongoDB Atlas owner must open **MongoDB Atlas → Database (Clusters) → Connect → Drivers (Node.js)** to copy a valid `mongodb+srv://...` URI and ensure **Network Access** permits Render (`0.0.0.0/0`).

---

## 6. CORS Root Cause & Approved Origins

Two separate CORS issues occurred in the logs:
1. Prior to Express commit `7772641`, Express allowed only 4 hardcoded URLs and rejected newer immutable Vercel deployment origins (`https://client-o149ea0fw-santhoshreddynarra45-3425s-projects.vercel.app`, `https://client-nssix9ceu-santhoshreddynarra45-3425s-projects.vercel.app`). Express now allows:
   - Exact production origins (`https://client-taupe-seven-57.vercel.app`, `https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app`, `https://client-santhoshreddynarra45-3425s-projects.vercel.app`, `https://client-git-main-santhoshreddynarra45-3425s-projects.vercel.app`, plus non-localhost `CLIENT_URL` entries).
   - Team-scoped Vercel deployment regex (`/^https:\/\/client-[a-z0-9-]+-santhoshreddynarra45-3425s-projects\.vercel\.app$/i`) in production (`credentials: false`), while rejecting untrusted domains like `https://evil.vercel.app` (`HTTP 403`).
   - Local development (`http://localhost:5173`, `http://127.0.0.1:5173`) when `NODE_ENV !== 'production'`.
2. When `rx3j` was switched to FastAPI, browser `OPTIONS` preflights hit FastAPI's internal `CORSMiddleware` directly and received `HTTP 400 Disallowed CORS origin, headers` — which automatically stops once Express (`server/`) is restored on `rx3j`.

---

## 7. Files Changed

- [ml-service/app/prediction/registry.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/prediction/registry.py): Improved empty-artifacts error message to instruct setting `ARTIFACTS_BUNDLE_URL` when artifacts are absent; normalized optional `artifacts/` zip wrapper paths.
- [server/tests/securityAndE2E.test.js](file:///c:/Users/USER/credit-card-fraud/server/tests/securityAndE2E.test.js): Added explicit CORS test assertions for both logged Vercel origins (`o149ea0fw` and `nssix9ceu`) alongside `/api/health` readiness assertions.
- *(Built atop pushed fixes in [server/src/config/env.js](file:///c:/Users/USER/credit-card-fraud/server/src/config/env.js), [server/src/controllers/healthController.js](file:///c:/Users/USER/credit-card-fraud/server/src/controllers/healthController.js), [server/src/services/mlService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/mlService.js), [ml-service/app/analytics/snapshots.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/snapshots.py), and [client/src/components/dashboard/ServiceConnectivityCard.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/dashboard/ServiceConnectivityCard.jsx)).*

---

## 8. Automated & Loopback Test Results

- **`ml-service` (`python -m pytest -q`):** **`26 passed`** in `26.77s` (`0` failed, `0` skipped).
- **`server` (`npm test`):** **`10 passed`** in `1026.71ms` (`0` failed, `0` skipped), including `client-o149ea0fw` & `client-nssix9ceu` CORS verification, `OPTIONS` preflight, `/api/health` readiness states, and `threshold` forwarding.
- **`client` (`npm test` + `npm run build`):** **`5 passed`** in `282.84ms` (`0` failed, `0` skipped); production `vite build` succeeded in `5.90s`.
- **Live Express ↔ FastAPI Local Loopback (`NODE_ENV=production`, `exit 0`):**
  - `/api/health`: connected with `['logistic_regression', 'random_forest', 'xgboost']`.
  - CORS: `OPTIONS` preflight passed for exact + preview Vercel origins; untrusted origin rejected (`HTTP 403`).
  - `/api/models`: returned `['logistic_regression', 'random_forest', 'xgboost']`; `/api/analytics/dataset`: `total = 284807`.
  - Single fraud sample `#0`: `pred=1` across all 3 models (`logistic_regression` `prob=1`, `random_forest` `prob=0.893185`, `xgboost` `prob=0.993474`).
  - Threshold verification (`random_forest` fraud sample `#7`): `@0.5 → pred=0, prob=0.239316` | `@0.2 → pred=1, thr=0.2`.
  - Batch (`xgboost`, 2 rows): `{'fraud': 1, 'legit': 1}`; invalid payload rejected (`HTTP 400`).

---

## 9. Actual Live Endpoint Probes (Current Un-swapped State)

- **`https://client-taupe-seven-57.vercel.app/`** → `HTTP 200` (Vercel deployment `dpl_AWU26s5oBW9pP8qYT2LzwBe9xaGm`, commit `d80d770`, `READY`).
- **`https://credit-card-fraud-backend-rx3j.onrender.com/`** → FastAPI `ml-service` (`GET /` `200`, `GET /health` `200 models_loaded=false`, `GET /models` `200 total_models=0`, `GET /api/*` `404`, `OPTIONS /api/health` `400`).
- **`https://credit-card-fraud-detection-kdkf.onrender.com/`** → Legacy Flask app (`GET /health` `200`, `POST /predict` `400`, `GET /models` HTML `404`).

---

## 10. Manual Render & Atlas Dashboard Actions Required

No new Render services are needed. Apply these exact settings on your two existing Render services:

| Existing Render Service | Setting / Variable | Exact Value to Set | Redeploy? |
| :--- | :--- | :--- | :---: |
| **`credit-card-fraud-backend-rx3j`** *(Express Gateway)* | Root Directory | `server` | **Yes** |
| **`credit-card-fraud-backend-rx3j`** | Build Command | `npm install` | Auto |
| **`credit-card-fraud-backend-rx3j`** | Start Command | `npm start` | Auto |
| **`credit-card-fraud-backend-rx3j`** | Health Check Path | `/api/health` | Auto |
| **`credit-card-fraud-backend-rx3j`** | `NODE_ENV` | `production` | Auto |
| **`credit-card-fraud-backend-rx3j`** | `ML_SERVICE_URL` | `https://credit-card-fraud-detection-kdkf.onrender.com` | Auto |
| **`credit-card-fraud-backend-rx3j`** | `ML_SERVICE_TIMEOUT_MS` / `_BATCH_` | `60000` / `90000` | Auto |
| **`credit-card-fraud-backend-rx3j`** | `CLIENT_URL` | `https://client-taupe-seven-57.vercel.app` | Auto |
| **`credit-card-fraud-backend-rx3j`** | `ML_SERVICE_API_KEY` | Shared secret matching ML service | Auto |
| **`credit-card-fraud-backend-rx3j`** | `MONGODB_URI` *(optional for History)* | Active Atlas `mongodb+srv://...` URI (Atlas owner: Clusters → Connect → Drivers) | Auto |
| **`credit-card-fraud-detection-kdkf`** *(FastAPI ML)* | Root Directory | `ml-service` | **Yes** |
| **`credit-card-fraud-detection-kdkf`** | Build Command | `pip install -r requirements.txt` | Auto |
| **`credit-card-fraud-detection-kdkf`** | Start Command | `uvicorn app.main:app --host 0.0.0.0 --port $PORT` | Auto |
| **`credit-card-fraud-detection-kdkf`** | Health Check Path | `/health` | Auto |
| **`credit-card-fraud-detection-kdkf`** | `ENV` | `production` | Auto |
| **`credit-card-fraud-detection-kdkf`** | `ALLOWED_ORIGINS` | `https://credit-card-fraud-backend-rx3j.onrender.com` | Auto |
| **`credit-card-fraud-detection-kdkf`** | `ARTIFACTS_DIR` | `app/artifacts` | Auto |
| **`credit-card-fraud-detection-kdkf`** | `ARTIFACTS_BUNDLE_URL` | Public HTTPS download URL of `ml-service/dist/fraudshield_artifacts_bundle.zip` (via GitHub Release) | Auto |
| **`credit-card-fraud-detection-kdkf`** | `DECISION_THRESHOLD` | `0.5` | Auto |
| **`credit-card-fraud-detection-kdkf`** | `ML_SERVICE_API_KEY` | Shared secret matching Express `ML_SERVICE_API_KEY` | Auto |
