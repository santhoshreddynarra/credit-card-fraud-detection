# FraudShield — Master Production Audit, ML False-Negative Investigation & Deployment Fix Report

> **Audit Scope & Verification Policy:** Every file path, metric, hyperparameter, HTTP response, DNS result, and test outcome in this report comes strictly from direct inspection of `ml-service/`, `server/`, and `client/`, live execution against saved `.joblib` pipelines and `ml-service/data/creditcard.csv`, and live probes of the deployed endpoints. No secrets, passwords, full MongoDB URIs, or raw dataset rows are included.

---

## 1. Original Problems Identified

During production usage and pre-audit probing, two primary problem tracks were observed:

1. **Production Deployment & Connectivity Failures:**
   - `Unable to reach Express API at https://credit-card-fraud-backend-rx3j.onrender.com`
   - `ML service request timed out.` (`HTTP 504`)
   - `API Offline / ML Offline` (paired with misleading `connected` health checks)
   - `No Trained Models Available` (`HTTP 502` on `GET /api/models`)
   - Dashboard statistics showing `Unavailable` (`HTTP 502` on `GET /api/analytics/dataset`)
   - MongoDB prediction history reported `disconnected` (`querySrv ENOTFOUND _mongodb._tcp.credit-card.zbhrupc.mongodb.net`)

2. **Known Fraudulent Samples Occasionally Predicted as Legitimate (False Negatives):**
   - Repeatedly clicking **Load Sample Fraudulent Transaction** (`GET /api/predictions/samples/fraudulent`) returned `0 = Legitimate` roughly ~`12.6%` (`12/95`) to `27.4%` (`26/95`) of the time depending on the selected model.

---

## 2. Exact Root Cause of Incorrect Fraud Predictions (False Negatives)

### A. Software, Feature Ordering, Leakage & Sample-Loading Audit — **Zero Pipeline Bugs**
Reproducible inspection across all three saved `.joblib` pipelines established that **there is no software bug, missing-feature bug, `Class`-leakage bug, or scaler skew** in the ML pipeline:
- **Exact Class Exclusion:** `Class` is stripped in `client/src/utils/transactionSchema.js`, `server/src/utils/transactionValidator.js` (`delete sanitized[TARGET_COLUMN]`), `ml-service/app/schemas.py` (`strip_target_class_if_present`), `ml-service/app/preprocessing/validator.py` (`validate_inference_dataframe`), and `ml-service/app/prediction/samples.py` (`class_excluded: True`).
- **Feature Schema & Column-Order Invariance:** `FEATURE_COLUMNS` has `30` features (`Time`, `V1`–`V28`, `Amount`). Because `ColumnTransformer` (`ml-service/app/preprocessing/pipeline.py`) selects `SCALED_COLUMNS = ["Time", "Amount"]` (`StandardScaler`) and `PCA_COLUMNS = ["V1"..."V28"]` (`"passthrough"`) **by column name**, reversing column order (`reversed(FEATURE_COLUMNS)`) produces **`max_abs_diff = 0.000000000000`** across all three models.
- **No Unfitted Scaler at Inference:** The entire `Pipeline([("preprocessor", ...), ("classifier", ...)])` is serialized via `joblib.dump` and loaded once into `ModelRegistry`. Inference transforms inputs using the training-fitted `StandardScaler` (`Time mean = 94900.2244, std = 47488.1097`; `Amount mean = 88.3871, std = 245.7665`).
- **`samples.py` Rounding Parity:** `samples.py` rounds exported feature values to `6` decimal places; testing all `95` held-out frauds showed **`0` prediction flips** (`max_prob_delta = 3.07e-7` on Logistic Regression, `0.0` on Random Forest and XGBoost).

### B. Real Root Causes of Fraud False Negatives
Evaluating **all `95` held-out test frauds** in `split.X_test` (`n = 56,746`) revealed three distinct, verified causes:
1. **Samples Come Strictly From Unseen Held-Out Test Frauds (`95` Rows):** `samples.py` (`get_sample_transaction`) queries `split.X_test.loc[split.y_test == 1]`, **not** memorized training frauds (`378` rows). Random Forest and XGBoost achieved `100%` recall (`0` FNs) on `X_train`, whereas test generalization drops to `72.63%` (RF) and `77.89%` (XGB).
2. **Irreducible Feature Overlap (`12/95 = 12.63%` Missed by All 3 Models):** `12` test frauds (`fraud_pool_indices = [4, 6, 34, 39, 45, 47, 67, 68, 75, 90, 91, 94]`) were missed simultaneously by Logistic Regression, Random Forest, and XGBoost at threshold `0.50` because their 30 anonymized PCA features lie inside typical legitimate regions (no velocity, device, IP, or account-history features exist in the dataset).
3. **Tree Overfitting + Uncalibrated Class-Weighted `0.50` Cutoff (`9` Additional Missed Frauds):**
   - `9` held-out frauds (`fraud_pool_indices = [2, 16, 21, 51, 53, 71, 74, 77, 83]`) are **correctly caught by Logistic Regression** (`TP`) yet missed by **both** Random Forest and XGBoost at `0.50`.
   - Furthermore, **Random Forest** missed `9` frauds whose predicted scores fell in `[0.145, 0.480)` (`0.4797`, `0.3531`, `0.3172`, `0.2786`, `0.2712`, `0.2532`, `0.2393`, `0.1789`, `0.1451`) — meaning rows flagged `Risk: MEDIUM` in the UI (`>= 0.30`) still returned `0 = Legitimate` under the fixed `0.50` binary cutoff.
   - Meanwhile, Logistic Regression (`class_weight='balanced'`) shifts log-odds without calibration (`~599.5x` positive weighting), causing `1,393` false positives (`5.62%` precision) at `0.50` while catching `87.37%` (`83/95`).

---

## 3. Exact Root Cause of Deployment & Connectivity Failures

Live HTTP/DNS probes isolated every failure along `React (Vercel) → Express (Render) → FastAPI (Render) / MongoDB Atlas`:

1. **Wrong Live `ML_SERVICE_URL` on Render (`credit-card-fraud-detection-kdkf.onrender.com`):**
   - Live `GET https://credit-card-fraud-backend-rx3j.onrender.com/api/health` showed `ML_SERVICE_URL` pointing to `https://credit-card-fraud-detection-kdkf.onrender.com`.
   - Direct probes proved `kdkf` is an **incompatible legacy Flask service** (`GET /health` returns `{"feature_count":30,"metrics":{"pr_auc":0.879055...},"model_loaded":true,"status":"healthy"}`; `GET /models`, `GET /analytics/dataset`, and `GET /docs` return Flask HTML `404 Not Found`), whereas no Render URL (`fraudshield-ml-service`, `fraudshield-ml`, etc.) is currently serving this repository's `ml-service/` FastAPI app (and `credit-card-fraud-ml.onrender.com` returned `503 Service Suspended`).
   - Meanwhile, Express `checkMlHealth()` (`server/src/services/mlService.js`) checked only HTTP `200` on `/health`, falsely reporting `"mlService": {"status": "connected"}` instead of `"incompatible"`!
2. **Render Cold-Start Timeouts Exceeding Configured Limits (`ML service request timed out.` / `Unable to reach Express API`):**
   - Fresh live probe confirmed `GET /api/models` returned `HTTP 504: {"success":false,"message":"ML service request timed out."}` and `GET /api/health` timed out at `40s` while sleeping Render Free Tier containers woke up.
   - Express defaults (`ML_SERVICE_TIMEOUT_MS = 35000`, `ML_SERVICE_BATCH_TIMEOUT_MS = 60000`) and React Axios defaults (`timeout = 45000`, batch `65000`) were shorter than Render Free Tier combined cold-start latencies (`40–60+s`).
3. **Rigid Exact-Only CORS Blocking New Vercel Deployment URLs:**
   - `server/src/config/env.js` previously restricted production CORS origins to 4 hardcoded hostnames (`PRODUCTION_FRONTEND_ORIGINS`) plus exact `CLIENT_URL`, rejecting any newer Vercel preview URL (`client-<hash>-santhoshreddynarra45-3425s-projects.vercel.app`) with HTTP `403` without `Access-Control-Allow-Origin` (which browsers report to Axios as `"Network Error"` → `"Unable to reach Express API..."`).
4. **Missing Explicit `0.0.0.0` Bind on Express (`server/src/server.js`):**
   - `app.listen(env.port)` lacked explicit `'0.0.0.0'` host binding (`process.env.HOST || '0.0.0.0'`).
5. **Ephemeral Render Disk Missing Gitignored Artifacts & Analytics Data:**
   - `ml-service/data/creditcard.csv` (`143.84 MiB`) and `ml-service/app/artifacts/` (`4.21 MiB` `.joblib` models) are excluded by `.gitignore`. Without `ARTIFACTS_BUNDLE_URL` and aggregate snapshots, a fresh Render `ml-service` container starts with `0` models (`No Trained Models Available`) and fails `/analytics/dataset` (`HTTP 503` → `Dashboard statistics show Unavailable`).
6. **MongoDB Atlas Non-Existent Cluster Hostname (`disconnected`):**
   - Google DNS (`8.8.8.8`) query `nslookup -type=SRV _mongodb._tcp.credit-card.zbhrupc.mongodb.net` returned `Non-existent domain` (`NXDOMAIN`), explaining `querySrv ENOTFOUND _mongodb._tcp.credit-card.zbhrupc.mongodb.net`. `db.js` properly isolates this without crashing predictions (`persisted: false`) or exposing credentials.
7. **Vercel SSO Protection on Pinned URL:**
   - `https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app/` serves Vercel Authentication login HTML, whereas `https://client-taupe-seven-57.vercel.app/` publicly serves the React SPA (`200 OK`).

---

## 4. Files Modified & Created

### Backend (`server/`)
- [server/src/config/env.js](file:///c:/Users/USER/credit-card-fraud/server/src/config/env.js): Added `host` (`process.env.HOST || '0.0.0.0'`), team-scoped Vercel deployment regex (`client-<id>-santhoshreddynarra45-3425s-projects.vercel.app`) in `isOriginAllowed` while blocking arbitrary `.vercel.app` and localhost origins in production, and raised default `mlServiceTimeoutMs` (`35000 -> 60000`) & `mlServiceBatchTimeoutMs` (`60000 -> 90000`).
- [server/src/server.js](file:///c:/Users/USER/credit-card-fraud/server/src/server.js): Bound `app.listen(env.port, env.host, ...)` explicitly on `0.0.0.0:$PORT`.
- [server/src/services/mlService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/mlService.js): Updated `checkMlHealth()` to validate `details.service === 'fraudshield-ml-service'` and `models_loaded === true`, surfacing `'incompatible'` or `'degraded'` instead of falsely reporting `'connected'`.
- [server/src/utils/transactionValidator.js](file:///c:/Users/USER/credit-card-fraud/server/src/utils/transactionValidator.js) & [server/src/services/predictionService.js](file:///c:/Users/USER/credit-card-fraud/server/src/services/predictionService.js): Added strict optional `threshold` validation (`0 < threshold < 1`, finite numeric) and forwarding to FastAPI for single and batch predictions.
- [server/tests/securityAndE2E.test.js](file:///c:/Users/USER/credit-card-fraud/server/tests/securityAndE2E.test.js): Added tests for team-scoped Vercel preview CORS, `checkMlHealth()` incompatible/degraded detection, `threshold` validation/forwarding, and `90000ms` batch timeout.

### ML Service (`ml-service/`)
- [ml-service/app/config.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/config.py): Added `resolve_decision_threshold(...)` supporting per-request override, `DECISION_THRESHOLD_<MODEL_NAME>`, and `DECISION_THRESHOLD` (strictly preserving `0.5` default when unset).
- [ml-service/app/schemas.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/schemas.py), [ml-service/app/prediction/predictor.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/prediction/predictor.py), [ml-service/app/prediction/registry.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/prediction/registry.py), [ml-service/app/main.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/main.py): Exposed validated configurable threshold support end-to-end across `/models`, `/predict`, and `/predict/batch`.
- [ml-service/app/analytics/snapshots.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/snapshots.py), [ml-service/app/analytics/dataset_analytics.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/dataset_analytics.py), [ml-service/app/analytics/model_analytics.py](file:///c:/Users/USER/credit-card-fraud/ml-service/app/analytics/model_analytics.py): Added aggregate-only, zero-raw-row snapshot export/fallback (`dataset_analytics_snapshot.json`, `evaluation_curves_snapshot.json` inside `app/artifacts/metrics/`) when `DEFAULT_DATASET_PATH` is absent on stateless Render containers.
- [ml-service/scripts/build_artifacts_bundle.py](file:///c:/Users/USER/credit-card-fraud/ml-service/scripts/build_artifacts_bundle.py): Packages saved `.joblib` pipelines, metadata, metrics, PNGs, and aggregate snapshots into gitignored `ml-service/dist/fraudshield_artifacts_bundle.zip` (`1.60 MiB`) for `ARTIFACTS_BUNDLE_URL`.
- [ml-service/tests/test_e2e_workflow.py](file:///c:/Users/USER/credit-card-fraud/ml-service/tests/test_e2e_workflow.py): Added tests across `25` held-out fraudulent + `25` legitimate test samples on all 3 models, column permutation invariance, threshold configurability (`request` & env var), and snapshot fallback.

### Frontend (`client/`) & Config
- [client/src/services/api.js](file:///c:/Users/USER/credit-card-fraud/client/src/services/api.js) & [client/src/services/predictionService.js](file:///c:/Users/USER/credit-card-fraud/client/src/services/predictionService.js): Increased Render cold-start timeouts (`75000ms` default, `100000ms` batch) and added optional `threshold` forwarding.
- [client/src/components/layout/DashboardLayout.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/layout/DashboardLayout.jsx) & [client/src/components/dashboard/ServiceConnectivityCard.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/dashboard/ServiceConnectivityCard.jsx): Fixed topbar and connectivity cards to distinguish `'incompatible'` / `'degraded'` ML health instead of falsely displaying `API & ML Online`.
- [client/src/components/models/ModelSelector.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/components/models/ModelSelector.jsx) & [client/src/pages/FraudDetectionPage.jsx](file:///c:/Users/USER/credit-card-fraud/client/src/pages/FraudDetectionPage.jsx): Exposed active backend threshold badge and optional UI decision threshold override (defaulting strictly to `Backend Default (0.5)`).
- [client/tests/apiIntegration.test.mjs](file:///c:/Users/USER/credit-card-fraud/client/tests/apiIntegration.test.mjs) & `client/package-lock.json`: Updated tests for threshold forwarding and `75000ms` timeout; applied non-breaking `npm audit fix` (`0` client vulnerabilities).
- [render.yaml](file:///c:/Users/USER/credit-card-fraud/render.yaml), [server/.env.production.example](file:///c:/Users/USER/credit-card-fraud/server/.env.production.example), [ml-service/.env.production.example](file:///c:/Users/USER/credit-card-fraud/ml-service/.env.production.example): Updated timeout and `DECISION_THRESHOLD` deployment settings.
- [docs/ML_MODEL_EVALUATION_NOTES.md](file:///c:/Users/USER/credit-card-fraud/docs/ML_MODEL_EVALUATION_NOTES.md): Updated Sections 7 & 9 with configurable threshold behavior, updated Render timeouts (`60s`/`90s`), and 5-fold Stratified CV validation results.

---

## 5. Preprocessing Verification

Verified across `ml-service/app/preprocessing/pipeline.py`, `validator.py`, and saved pipelines:
- **Raw Dataset:** `284,807` rows (`284,315` Legitimate, `492` Fraud = `0.1727%`), `0` missing values, `1,081` duplicates removed **prior to splitting**.
- **Deduplicated Stratified Split (80/20, `random_state=42`):** Train = `226,980` (`226,602` legit, `378` fraud, `0.1665%`); Test = `56,746` (`56,651` legit, **`95` fraud**, `0.1674%` test baseline).
- **Pipeline Architecture:** `ColumnTransformer` scales `["Time", "Amount"]` (`StandardScaler`) fitted exclusively on `X_train` and passes `V1`–`V28` unchanged (`remainder="drop"`). All `30` features verified identical across training and inference.

---

## 6. Model Artifact Verification

All three saved `.joblib` pipelines load cleanly from `ml-service/app/artifacts/`:
- **`logistic_regression`** (`LogisticRegression`, `class_weight='balanced'`, `C=1.0`, `lbfgs`): `classes_ = [0, 1]`, `n_features_in_ = 30`, training duration `0.5233s`, distinct outputs (`intercept = -3.783199`).
- **`random_forest`** (`RandomForestClassifier`, `n_estimators=150`, `max_depth=16`, `min_samples_leaf=2`, `class_weight='balanced_subsample'`): `classes_ = [0, 1]`, `n_features_in_ = 30`, training duration `18.8971s`.
- **`xgboost`** (`XGBClassifier`, `n_estimators=200`, `max_depth=6`, `learning_rate=0.1`, `scale_pos_weight=599.4762`, `eval_metric='aucpr'`, `tree_method='hist'`): `classes_ = [0, 1]`, `n_features_in_ = 30`, training duration `2.7510s`.

---

## 7. Saved Model Metrics & Validation CV Ablation

### Held-Out Test Set (`n = 56,746`, `95` Frauds, Prevalence / Random PR Baseline = `0.001674`) at Default `0.50`
*(Saved artifacts were preserved rather than overwritten, because 5-fold CV confirmed our saved configurations already maximized OOF Average Precision for both Random Forest and XGBoost.)*

| Model | Precision | Recall | F1-Score | ROC-AUC | AP (`pr_auc`) | Trap. PR-AUC | FPR | FNR | Confusion `[[TN,FP],[FN,TP]]` | Train Time | Single Inference (50-avg) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression** | `5.62%` | **`87.37%`** | `10.57%` | `0.9658` | `0.6719` | `0.7046` | `2.4589%` | **`12.63%`** | `[[55258,1393],[12,83]]` | **`0.5233 s`** | **`2.708 ms`** |
| **Random Forest** | **`94.52%`** | `72.63%` | `82.14%` | `0.9513` | `0.8155` | `0.8160` | **`0.0071%`** | `27.37%` | `[[56647,4],[26,69]]` | `18.8971 s` | `38.209 ms` |
| **XGBoost** | `91.36%` | `77.89%` | **`84.09%`** | **`0.9783`** | **`0.8290`** | **`0.8289`** | `0.0124%` | `22.11%` | `[[56644,7],[21,74]]` | `2.7510 s` | `3.328 ms` |

### 5-Fold Stratified CV Strictly on `X_train` (`226,980` Rows, `378` Frauds — Retraining Decision Evidence)
- **LR Baseline (`balanced, C=1.0`):** OOF AP=`0.7366`, ROC=`0.9804`, `@0.50` F1=`0.1123`, `Best-F1@0.95`=`0.5464` (vs `C=0.1` OOF AP=`0.7356`).
- **RF Baseline (`150, d=16, leaf=2, balanced_subsample`):** OOF AP=**`0.8415`** (higher than deeper `d=None, leaf=1` `0.8323` and unweighted `0.8380`), `Best-F1@0.35`=`0.8544`.
- **XGB Baseline (`spw=599.48, d=6, mcw=1`):** OOF AP=**`0.8524`** (higher than regularized `d=4, mcw=5` `0.8383` and unweighted `spw=1, d=5` `0.8510`), `@0.50` F1=`0.8654`, `Best-F1@0.60`=`0.8694`.

---

## 8. False-Negative Investigation (`95` Fraud + `25` Legitimate Held-Out Samples)

Testing all `95` held-out frauds (`fraud_idx = 0..94`) and `25` legitimate test rows (`legit_idx = 0..24`) at `threshold = 0.50`:
- **Legitimate (`25` samples):** `0 / 25` false positives across all three models (`25/25` correct).
- **Fraudulent (`95` samples):**
  - **Logistic Regression:** `83 / 95` TP, **`12 / 95` FN (`12.63%`)** (`pool indices [4, 6, 34, 39, 45, 47, 67, 68, 75, 90, 91, 94]`, probabilities `[0.0043..0.2387]`).
  - **XGBoost:** `74 / 95` TP, **`21 / 95` FN (`22.11%`)** (adds `9` misses `[2, 16, 21, 51, 53, 71, 74, 77, 83]` caught by LR; one FN `idx=51` scored `0.4640`, two `0.1314`/`0.1953`, `18` `< 0.1`).
  - **Random Forest:** `69 / 95` TP, **`26 / 95` FN (`27.37%`)** (`3` FNs scored `>= 0.30` [`0.4797`, `0.3531`, `0.3172`], `6` in `[0.145, 0.279]`, `17` `< 0.1`).

*(First 20 held-out frauds `[0..19]` included `1` miss by all 3 [`idx=4, prob LR=0.1022 / RF=0.0065 / XGB=0.0001`], `1` [`idx=6`] missed by all 3, `2` caught by LR but missed by trees [`idx=2, idx=16`], and `1` [`idx=7`] caught by LR/XGB but missed by RF [`prob=0.2393`].)*

---

## 9. Threshold Decisions & Measured Impact

Default threshold remains **`0.50`** across all saved artifacts (**no silent threshold changes**), while configurable backend env vars (`DECISION_THRESHOLD`, `DECISION_THRESHOLD_<MODEL>`) and UI overrides (`FraudDetectionPage`) expose OOF-validated operating points evaluated once on untouched `X_test`:

| Model | Cutoff Source | Threshold | Precision | Recall | F1-Score | `FP` | `FN` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression** | Default (`0.50`) | `0.50` | `5.62%` | `87.37%` | `10.57%` | `1,393` | `12` |
| **Logistic Regression** | OOF Best-F1 (`0.95`) | `0.95` | **`43.93%`** | `80.00%` | **`56.72%`** | **`97`** | `19` |
| **Random Forest** | Default (`0.50`) | `0.50` | **`94.52%`** | `72.63%` | `82.14%` | **`4`** | `26` |
| **Random Forest** | OOF Best-F1 (`0.35`) | `0.35` | `92.21%` | `74.74%` | `82.56%` | `6` | `24` |
| **Random Forest** | OOF Best-F2 (`0.25`) | `0.25` | `88.24%` | **`78.95%`** | **`83.33%`** | `10` | **`20`** |
| **XGBoost** | Default (`0.50`) / OOF (`0.55–0.60`) | `0.50–0.60` | `91.36%` | `77.89%` | `84.09%` | `7` | `21` |

---

## 10. Automated Test & Security Results

- **Python ML Suite (`python -m pytest -v` inside `ml-service/`):** **26 passed**, `0` failed, `0` skipped (`30.21s`). Covers schema validation, leakage-free scaling, `25` fraud + `25` legit test samples across all 3 models, permutation invariance, threshold overrides, bundle security (zip-slip), API key enforcement, and snapshot analytics fallback.
- **Node/Express Suite (`npm test` inside `server/`):** **10 passed**, `0` failed, `0` skipped (`1.82s`). Covers CORS allowlist & Vercel team-scoped preview regex, `OPTIONS` preflight (`204`), `checkMlHealth()` incompatible/degraded detection, `threshold` validation/forwarding, `90000ms` batch timeout, MongoDB error sanitization, and rate limiting.
- **React Client Suite & Production Build (`npm test && npm run build` inside `client/`):** **5 passed**, `0` failed (`274ms`); `vite build` (`v6.4.6`) passed in `4.61s` (`0` errors); `npm audit` **`0` vulnerabilities** after non-breaking `npm audit fix`.
- **Server Dependency Audit (`npm --prefix server audit --omit=dev`):** Still reports transitive `mongodb` advisory under `mongoose 8.x` (requires major upgrade to `mongoose 9.x`, deferred intentionally to avoid breaking ODM changes) plus `body-parser`/`qs`/`follow-redirects` patches available upstream.
- **Live Local Express ↔ FastAPI Loopback Integration (`127.0.0.1:18001 ↔ 127.0.0.1:15001`, `NODE_ENV=production`):** Verified end-to-end `/api/health` (`connected`, 3 models), `OPTIONS` CORS preflight (`204`), untrusted `Origin` rejection (`403`), `/api/models` (3 models), `/api/analytics/dataset` (`284,807`), `Class=0` stripping & scoring on `fraud#0` (`LR=1.0, RF=0.8932, XGB=0.9935`), borderline `fraud#7` RF threshold sensitivity (`@0.5 -> 0` vs `@0.2 -> 1`, `prob=0.2393`), batch prediction, and `HTTP 400` validation rejection.

---

## 11. Live Endpoint Verification Results (Pre-Push Current Deployment)

Probed directly from this workstation before pushing local fixes or editing Render/Vercel dashboards:

- `GET https://client-taupe-seven-57.vercel.app/` → **`HTTP 200`** (Public React SPA served)
- `GET https://client-i15khlx1q-santhoshreddynarra45-3425s-projects.vercel.app/` → **`HTTP 200`** (Vercel Authentication SSO login wall HTML)
- `OPTIONS https://credit-card-fraud-backend-rx3j.onrender.com/api/models` → **`HTTP 204`** (`ACAO: https://client-taupe-seven-57.vercel.app`)
- `GET https://credit-card-fraud-backend-rx3j.onrender.com/api/health` → **Timed out at `40s`** on cold start
- `GET https://credit-card-fraud-backend-rx3j.onrender.com/api/models` → **`HTTP 504`** (`"ML service request timed out."`) during upstream cold start
- `GET https://credit-card-fraud-backend-rx3j.onrender.com/api/analytics/dataset` → **`HTTP 502`** (upstream `kdkf` returned HTML `404` on `GET /analytics/dataset`)
- `GET https://credit-card-fraud-backend-rx3j.onrender.com/api/predictions` → **`HTTP 200`** (`databaseStatus: "disconnected"`, `data: []`)
- `GET https://credit-card-fraud-detection-kdkf.onrender.com/health` → **`HTTP 200`** (Legacy Flask JSON `{model_loaded: true, pr_auc: 0.879055}`)
- `GET https://credit-card-fraud-detection-kdkf.onrender.com/models` → **`HTTP 404`** (HTML `404 Not Found`)

---

## 12. Remaining Manual Configuration Steps (Render, Vercel & MongoDB Atlas)

Because Render, Vercel, and MongoDB Atlas owner credentials are not connected in this local environment, apply these exact manual updates after authorizing `git push`:

### 1) Render — **`fraudshield-ml-service`** (`ml-service/`)
Ensure this repo's `ml-service/` is deployed (either updating `credit-card-fraud-detection-kdkf`'s **Root Directory** & commands to match `ml-service/`, or creating/running `fraudshield-ml-service` per [render.yaml](file:///c:/Users/USER/credit-card-fraud/render.yaml)):
- **Root Directory:** `ml-service`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/health`
- **Environment Variables:**
  - `ENV=production`
  - `ALLOWED_ORIGINS=https://credit-card-fraud-backend-rx3j.onrender.com`
  - `ARTIFACTS_DIR=app/artifacts`
  - `ARTIFACTS_BUNDLE_URL=<https://... URL hosting ml-service/dist/fraudshield_artifacts_bundle.zip>`
  - `ML_SERVICE_API_KEY=<shared secret matching fraudshield-server>`
  - `DECISION_THRESHOLD=0.5` *(or `DECISION_THRESHOLD_RANDOM_FOREST=0.35` if desired)*

### 2) Render — **`fraudshield-server`** (`https://credit-card-fraud-backend-rx3j.onrender.com`)
- **ML_SERVICE_URL:** Update from `https://credit-card-fraud-detection-kdkf.onrender.com` to your deployed **FastAPI `fraudshield-ml-service` HTTPS URL** (no trailing slash).
- **ML_SERVICE_TIMEOUT_MS:** `60000`
- **ML_SERVICE_BATCH_TIMEOUT_MS:** `90000`
- **ML_SERVICE_API_KEY:** Matching shared secret from `fraudshield-ml-service`.
- **CLIENT_URL:** `https://client-taupe-seven-57.vercel.app` (plus any custom domain).
- **MONGODB_URI:** Obtain a live `mongodb+srv://...` URI for an **active** MongoDB Atlas cluster from the Atlas owner (current `credit-card.zbhrupc.mongodb.net` fails DNS `NXDOMAIN`), and allow Render outbound IP access (`0.0.0.0/0`) in Atlas Network Access.

### 3) Vercel — **`client` Frontend Project**
- **Environment Variable (`VITE_API_URL`):** `https://credit-card-fraud-backend-rx3j.onrender.com`
- **Deployment Protection (optional):** Disable Vercel Authentication if visitors on preview/pinned URLs such as `client-i15khlx1q-...` should access the site without a Vercel account, or share the public alias `https://client-taupe-seven-57.vercel.app/`.

---

## 13. Deployment Status Matrix

| Layer | Local Repo Code | Live Production Deployment |
| :--- | :--- | :--- |
| **React Frontend (`client/`)** | Fixed, tested (`5/5`), audited (`0` vulns), built (`vite build`) | Stale pre-fix bundle on `client-taupe-seven-57.vercel.app`; `client-i15khlx1q-...` behind Vercel SSO |
| **Express Gateway (`server/`)** | Fixed, tested (`10/10`), loopback E2E verified (`9/9`) | Live at `credit-card-fraud-backend-rx3j.onrender.com`, stale code + pointing `ML_SERVICE_URL` at `kdkf` |
| **FastAPI ML Service (`ml-service/`)** | Fixed, tested (`26/26`), bundle zip built (`1.60 MiB`) | **Not yet deployed** (`kdkf` still running legacy Flask app) |
| **MongoDB Atlas** | Safe degraded handling verified (`persisted: false`) | Disconnected (`NXDOMAIN` on `credit-card.zbhrupc.mongodb.net`) |

---

## 14. Remaining Known Limitations

1. **Free-Tier Cold Starts:** Render free services spin down after `15` minutes of inactivity; the first request after idle still incurs a `30–60s` container wakeup even with raised timeouts (`60s` Express→FastAPI, `75s` React→Express).
2. **Sample Loader Requires Full Dataset on FastAPI Disk:** Because `creditcard.csv` (`143.84 MiB`) is excluded from Git and exceeds Render Free Tier memory comfort, aggregate dashboard analytics & ROC/PR curves load from `dataset_analytics_snapshot.json` / `evaluation_curves_snapshot.json` inside the `1.60 MiB` artifact zip, while `/api/predictions/samples/:type` requires `creditcard.csv` locally/via persistent disk (returning honest `503 DatasetNotFoundError` otherwise).
3. **Educational Dataset & Uncalibrated Scores:** Models were trained on a static 2-day 2013 European PCA dataset (`284,807` rows) without temporal drift adaptation or post-hoc calibration; false negatives remain possible (`12.6%–27.4%` on unseen test frauds at `0.50`).
