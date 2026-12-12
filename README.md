# FraudShield — Credit Card Fraud Detection System

A full-stack **MERN + Python FastAPI** machine learning platform for credit card fraud risk scoring, batch CSV screening, model benchmarking, and dataset analytics.

---

## 1. Project Overview

**FraudShield** evaluates credit card transaction risk using a decoupled three-tier architecture:

- **React SPA (`client/`)** provides an enterprise fintech dashboard, interactive model selector, single-transaction scoring form, CSV batch upload/export workflow, model comparison leaderboard, and dataset analytics.
- **Node.js / Express API Gateway (`server/`)** validates requests, enforces rate limits and CORS policies, persists non-sensitive prediction metadata to **MongoDB**, and communicates exclusively with the internal ML microservice.
- **Python FastAPI ML Service (`ml-service/`)** manages dataset validation, leakage-free preprocessing pipelines, trained **Logistic Regression**, **Random Forest**, and **XGBoost** models, feature importance extraction, and evaluation analytics.

---

## 2. Key Features

- **Dynamic Model Selection**: Discovers loadable models dynamically via `GET /api/models` and persists the selected model across pages.
- **Single Transaction Scoring**: Interactive form with `Time`, `Amount`, collapsible `V1`–`V28` PCA inputs, held-out real sample loaders (`Load Sample Legitimate Transaction` / `Load Sample Fraudulent Transaction`), input validation, and risk classification (`LOW`, `MEDIUM`, `HIGH`).
- **CSV Batch Prediction**: Drag-and-drop or file-picker upload, downloadable template, strict schema and cell-level validation (never silently drops invalid rows), filterable result table (`All`, `Fraudulent`, `Legitimate`, `High Risk`), and formula-injection-safe CSV export.
- **Model Evaluation & Comparison**: Leaderboard table, Recharts grouped metric comparisons, side-by-side 2×2 confusion matrices, held-out ROC & Precision-Recall curves, model-specific feature importance / coefficients, and imbalance metric explainers.
- **Dataset Exploration**: Real aggregate KPIs, transaction amount summary statistics, dollar-bucket distributions, 48-hour activity timeline, Pearson correlation heatmap, and interactive per-feature density histograms.
- **Prediction Audit Log**: Stores prediction metadata and batch summaries in MongoDB without unnecessarily storing full raw PCA vectors.

---

## 3. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 18, JavaScript, HTML5, CSS3, React Router, Axios, Recharts, Lucide React, Vite |
| **Backend API Gateway** | Node.js, Express.js, Mongoose ODM, Axios, CORS, dotenv |
| **Database** | MongoDB / MongoDB Atlas |
| **Machine Learning** | Python 3, Pandas, NumPy, Scikit-learn, XGBoost, Joblib, Matplotlib, Seaborn |
| **ML Microservice** | FastAPI, Uvicorn, Pydantic |
| **Deployment** | Vercel (`client`), Render (`server` & `ml-service`), MongoDB Atlas |

---

## 4. Architecture Diagram

```text
┌─────────────────────────────────────────────────────────────────────────┐
│                    React Dashboard (Vercel - client/)                   │
│  Dashboard • Fraud Detection • Model Comparison • Dataset • History     │
└────────────────────────────────────┬────────────────────────────────────┘
                                     │ HTTPS REST (VITE_API_URL)
                                     ▼
┌─────────────────────────────────────────────────────────────────────────┐
│               Node.js / Express API Gateway (Render - server/)          │
│  CORS • Security Headers • Rate Limiter • Input Validation • History    │
└──────────────────┬───────────────────────────────────┬──────────────────┘
                   │ HTTP + Optional X-Internal-Api-Key │ Mongoose ODM
                   │ (ML_SERVICE_URL)                   │ (MONGODB_URI)
                   ▼                                   ▼
┌────────────────────────────────────────┐ ┌──────────────────────────────┐
│  FastAPI ML Service (Render - ml-service/) │ MongoDB Atlas               │
│  ModelRegistry • Scikit-learn • XGBoost │  Prediction & BatchUpload     │
└────────────────────────────────────────┘ └──────────────────────────────┘
```

The React frontend **never** calls FastAPI directly; all inference and analytics requests flow through Express.

---

## 5. Project Folder Structure

```text
credit-card-fraud/
  client/
    src/
      assets/                # Brand SVG logo
      components/
        analytics/           # Confusion matrices, ROC/PR curves, feature importance, dataset charts
        charts/              # Shared Recharts primitives
        common/              # LoadingState, ErrorAlert, EmptyStateCard, StatusBadge
        dashboard/           # DatasetStatsGrid, ServiceConnectivityCard
        detection/           # SingleTransactionForm, SinglePredictionResult, BatchCsvUpload, BatchPredictionResults
        layout/              # DashboardLayout, Sidebar, TopNavbar
        models/              # ModelSelector, ModelMetricsSummary
      context/               # ModelContext shared state
      hooks/                 # useSystemHealth
      pages/                 # Dashboard, FraudDetection, ModelComparison, DatasetAnalysis, PredictionHistory, Settings
      services/              # Centralized Axios client & API modules
      styles/                # Modular CSS3 design tokens and layouts
      utils/                 # Transaction schema & CSV validation/export helpers
    tests/                   # Node ESM service & CSV validation tests
    .env.example
    .env.production.example
    vercel.json
    vite.config.js
  server/
    src/
      config/                # Env & Mongoose DB connection
      controllers/           # Thin route controllers (health, models, predictions, analytics)
      middleware/            # CORS/errorHandler, notFound, rateLimiter, securityHeaders
      models/                # Prediction & BatchUpload Mongoose schemas
      routes/                # Express route definitions
      services/              # mlService Axios client & predictionService business logic
      utils/                 # CSV parser, transaction validator, constants, response helpers
    tests/                   # Express route, security, analytics & CSV integration tests
    .env.example
    .env.production.example
  ml-service/
    app/
      analytics/             # Dataset exploration, ROC/PR curves, confusion matrices, feature importance
      artifacts/             # Saved Joblib pipelines & evaluation plots (gitignored)
      data/                  # Kaggle creditcard.csv (gitignored)
      evaluation/            # Metrics & Matplotlib/Seaborn plot generators
      prediction/            # ModelRegistry, predictor, and held-out sample retrieval
      preprocessing/         # Dataset loader, validator, stratified splitter & ColumnTransformer
      training/              # Logistic Regression, Random Forest, XGBoost trainers & train_all.py
      config.py
      main.py
      schemas.py
    tests/                   # Pytest unit, API, analytics, and workflow tests
    .env.example
    .env.production.example
    requirements.txt
  render.yaml
  .gitignore
  README.md
```

---

## 6. Dataset Details

Source: [Kaggle Credit Card Fraud Detection (`mlg-ulb/creditcardfraud`)](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud)

- **Records**: `284,807` total transactions (`284,315` legitimate, `492` fraudulent — `0.1727%` fraud prevalence, `577.88:1` imbalance ratio).
- **Missing Values**: `0`.
- **Exact Duplicates**: `1,081` (`1,062` legitimate, `19` fraudulent), removed prior to train/test splitting (`283,726` unique rows).
- **Inference Features (30)**: `Time`, `V1` through `V28` (anonymized PCA-transformed components whose original banking meanings are not known), and `Amount`.
- **Target Variable**: `Class` (`0` = Legitimate, `1` = Fraudulent). `Class` is strictly excluded from prediction inputs and stripped automatically if included in uploaded CSVs.

---

## 7. ML Pipeline Explanation

1. **Validation & Deduplication**: `validate_training_dataset` verifies all 31 numeric columns, zero NaNs/Infs, and binary targets; `prepare_train_test_split` drops exact duplicates prior to splitting so identical transactions cannot leak across train and test sets.
2. **Stratified Split**: 80% training (`226,980` rows: `226,602` legitimate / `378` fraud) and 20% held-out test (`56,746` rows: `56,651` legitimate / `95` fraud).
3. **Leakage-Free Preprocessing**: `ColumnTransformer` fits `StandardScaler` exclusively on `Time` and `Amount` inside each training `Pipeline` and passes `V1`–`V28` through unscaled. No resampling is applied to the test set.
4. **Class Imbalance Handling**:
   - **Logistic Regression**: `class_weight='balanced'`
   - **Random Forest Classifier**: `class_weight='balanced_subsample'`, `n_estimators=150`, `max_depth=16`
   - **XGBoost Classifier**: `scale_pos_weight=599.4762` (computed from `y_train`), `tree_method='hist'`, `eval_metric='aucpr'`
5. **Model Registry**: `ModelRegistry` validates and caches loadable `model_pipeline.joblib` + `metadata.json` + `metrics.json` artifacts once at startup and isolates missing or corrupted directories gracefully.

---

## 8. Model Evaluation Methodology

Accuracy alone is misleading for `0.17%` fraud prevalence because predicting every transaction as legitimate achieves `99.83%` accuracy while missing `100%` of fraud. FraudShield evaluates models on **Precision**, **Recall**, **F1-Score**, **ROC-AUC**, **PR-AUC (Average Precision)**, and **Confusion Matrices** on the held-out `56,746`-row test split (`threshold = 0.5`):

| Model | Test Accuracy | Test Precision | Test Recall | Test F1 | Test ROC-AUC | Test PR-AUC |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression** | `97.52%` | `5.62%` | `87.37%` | `10.57%` | `96.58%` | `67.19%` |
| **Random Forest Classifier** | `99.95%` | `94.52%` | `72.63%` | `82.14%` | `95.13%` | `81.55%` |
| **XGBoost Classifier** | `99.95%` | `91.36%` | `77.89%` | `84.09%` | `97.83%` | `82.90%` |

*(Demonstration risk tiers: `LOW < 0.30`, `0.30 <= MEDIUM < 0.70`, `HIGH >= 0.70`. These are configurable demonstration thresholds, not banking or regulatory standards.)*

---

## 9. Installation Instructions

```powershell
# 1. ML Service (Python)
cd ml-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env

# Place Kaggle creditcard.csv at ml-service/data/creditcard.csv, then train models:
python -m app.training.train_all

# 2. Express Backend (Node.js)
cd ..\server
npm install
Copy-Item .env.example .env

# 3. React Frontend (Vite)
cd ..\client
npm install
Copy-Item .env.example .env
```

---

## 10. Local Development Commands

Run each service in a separate terminal from the repository root:

```powershell
# Terminal 1 — FastAPI ML Service (Port 5000)
cd ml-service
python -m uvicorn app.main:app --host 0.0.0.0 --port 5000 --reload

# Terminal 2 — Express Backend (Port 8000)
cd server
npm run dev

# Terminal 3 — React Frontend (Port 5173)
cd client
npm run dev
```

---

## 11. Environment Variable Setup

### Frontend (`client/.env.example` / `client/.env.production.example`)
- `VITE_API_URL` — Express backend base URL (e.g., `http://127.0.0.1:8000` locally, Render URL in production).

### Express Backend (`server/.env.example` / `server/.env.production.example`)
- `PORT` — HTTP port (default `8000`).
- `NODE_ENV` — `development` or `production`.
- `MONGODB_URI` — MongoDB Atlas or local MongoDB connection string.
- `ML_SERVICE_URL` — Internal FastAPI ML service URL.
- `ML_SERVICE_TIMEOUT_MS` / `ML_SERVICE_BATCH_TIMEOUT_MS` — Request timeouts (`15000` / `60000` ms).
- `ML_SERVICE_API_KEY` — Optional shared secret sent in `X-Internal-Api-Key`.
- `CLIENT_URL` — Comma-separated allowed frontend origins for CORS.
- `PREDICT_RATE_LIMIT_WINDOW_MS`, `PREDICT_RATE_LIMIT_MAX`, `BATCH_RATE_LIMIT_MAX` — Rate limit configuration.

### FastAPI ML Service (`ml-service/.env.example` / `ml-service/.env.production.example`)
- `HOST`, `PORT`, `ENV` — FastAPI server binding and environment.
- `ALLOWED_ORIGINS` — Comma-separated Express origins permitted by FastAPI CORS.
- `ML_SERVICE_API_KEY` — Optional shared secret verified via `X-Internal-Api-Key`.
- `ARTIFACTS_DIR`, `DATA_DIR`, `DATASET_PATH` — Artifact and dataset paths.
- `RISK_THRESHOLD_MEDIUM`, `RISK_THRESHOLD_HIGH` — Configurable demonstration risk thresholds (`0.3`, `0.7`).

---

## 12. API Endpoint Documentation

### Express Public REST API (`/api`)
| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Express, MongoDB, and FastAPI connectivity status |
| `GET` | `/api/models` | List available loadable ML models and test metrics |
| `GET` | `/api/models/:modelName/metrics` | Detailed train/test metrics and metadata for a model |
| `GET` | `/api/predictions` | List stored prediction history (`?limit=&sourceType=single\|batch`) |
| `GET` | `/api/predictions/batches` | List uploaded CSV batch metadata |
| `GET` | `/api/predictions/samples/:sampleType` | Retrieve real `legitimate` or `fraudulent` held-out sample (`Class` excluded) |
| `POST` | `/api/predictions/single` | Score a single transaction (`30` features + `model_name`) |
| `POST` | `/api/predictions/batch` | Score batch transactions (`transactions` array or `csvText`) |
| `GET` | `/api/analytics/dataset` | Dataset overview, amount stats, 48h timeline, correlations, feature bins (`?feature=`) |
| `GET` | `/api/analytics/models` | Comparison metrics, confusion matrices, and ROC/PR curves |
| `GET` | `/api/analytics/models/:modelName` | Detailed evaluation and curves for one model |
| `GET` | `/api/analytics/models/:modelName/confusion-matrix` | Confusion matrix counts and error rates |
| `GET` | `/api/analytics/models/:modelName/feature-importance` | Tree feature importance or logistic regression coefficients (`?top_n=`) |

### FastAPI Internal Endpoints (`ml-service`)
`GET /health`, `GET /models`, `GET /models/{model_name}/metrics`, `POST /predict`, `POST /predict/batch`, `GET /samples/{sample_type}`, `GET /analytics/dataset`, `GET /analytics/models`, `GET /analytics/models/{model_name}`, `GET /analytics/models/{model_name}/confusion-matrix`, `GET /analytics/models/{model_name}/feature-importance`.

---

## 13. Testing Instructions

```powershell
# Python ML service tests (pytest)
cd ml-service
python -m pytest -v

# Node.js Express tests
cd ..\server
npm test

# React client service & CSV helper tests + production build
cd ..\client
npm test
npm run build
```

---

## 14. Deployment Instructions

### 1. MongoDB Atlas
1. Create a MongoDB Atlas cluster and database user with read/write access.
2. Copy the `mongodb+srv://...` connection string for `MONGODB_URI`.

### 2. Render (`ml-service` and `server`)
A Render Blueprint is provided in [render.yaml](render.yaml):
1. Deploy **fraudshield-ml-service** (`ml-service/`):
   - Build: `pip install -r requirements.txt`
   - Start: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Health check: `/health`
   - Note: Because datasets and `.joblib` artifacts are excluded from Git, mount a Render persistent disk or run `python -m app.training.train_all` once `creditcard.csv` is provisioned so trained artifacts exist in `app/artifacts/`.
2. Deploy **fraudshield-server** (`server/`):
   - Build: `npm install`
   - Start: `npm start`
   - Health check: `/api/health`
   - Set `MONGODB_URI`, `ML_SERVICE_URL` (the ML service Render URL), `ML_SERVICE_API_KEY`, and `CLIENT_URL` (your Vercel URL).
3. Update `ALLOWED_ORIGINS` on `fraudshield-ml-service` to your `fraudshield-server` Render URL and match `ML_SERVICE_API_KEY` on both services.

### 3. Vercel (`client`)
1. Import the repository in Vercel with Root Directory set to `client`.
2. Framework preset: **Vite** (`npm run build`, output `dist`).
3. Set `VITE_API_URL` to your `fraudshield-server` Render URL (`client/vercel.json` includes SPA rewrites and security headers).

---

## 15. Known Limitations

- **Model Artifacts & Dataset Excluded from Git**: `creditcard.csv` and `ml-service/app/artifacts/` are intentionally `.gitignore`d, so fresh deployments must supply the dataset / run `train_all.py` on the ML host before serving predictions.
- **SHAP Explainability**: Optional per-prediction SHAP explanations are reserved for future work (`shap_status.available = false`).
- **In-Memory Rate Limiting & Deduplication**: Express sliding-window rate limits and duplicate-submission keys use process memory (sufficient for single-instance deployment; multi-replica production scaling would benefit from a shared Redis store).
- **No User Authentication**: Authentication was intentionally excluded per project requirements.
