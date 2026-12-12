# FraudShield — Credit Card Fraud Detection System

A full-stack **MERN + Python FastAPI** application for credit card fraud detection and risk analytics.

> **Current Stage:** Phase 1 — Project Foundation & Service Connectivity.
> Machine learning training, prediction pipelines, and analytics visualizations will be implemented in subsequent phases.

---

## Architecture

```text
React Frontend (Vite)  --->  Express Backend (Node.js)  --->  FastAPI ML Service (Python)
                                    |
                                    v
                            MongoDB / Mongoose
```

- **Frontend (`client/`)**: React.js (JavaScript, HTML5, CSS3, Recharts, React Router, Axios) — hosted on **Vercel**.
- **Backend (`server/`)**: Node.js + Express.js REST API + Mongoose ODM — hosted on **Render**, connected to **MongoDB Atlas**.
- **ML Service (`ml-service/`)**: Python + FastAPI + Uvicorn (Pandas, NumPy, Scikit-learn, XGBoost, Joblib) — hosted on **Render**.

---

## Dataset Contract

Target dataset: [Kaggle Credit Card Fraud Detection (`mlg-ulb/creditcardfraud`)](https://www.kaggle.com/datasets/mlg-ulb/creditcardfraud)

- **Inference features (30 columns)**: `Time`, `V1` through `V28` (anonymized PCA-transformed components), and `Amount`.
- **Target column**: `Class` (`0` = Legitimate, `1` = Fraudulent).
- `Class` is **never** accepted or required as an input during prediction.
- Raw datasets and trained model artifacts are excluded from Git via `.gitignore`.

---

## Project Structure

```text
credit-card-fraud/
  client/
    src/
      assets/
      components/
      hooks/
      layouts/
      pages/
      services/
      styles/
      App.jsx
      main.jsx
    .env.example
    .gitignore
    index.html
    package.json
    vercel.json
    vite.config.js
  server/
    src/
      config/
      controllers/
      middleware/
      models/
      routes/
      services/
      utils/
      app.js
      server.js
    .env.example
    .gitignore
    package.json
  ml-service/
    app/
      artifacts/
      evaluation/
      prediction/
      preprocessing/
      training/
      config.py
      main.py
      schemas.py
    tests/
      test_health.py
    .env.example
    .gitignore
    requirements.txt
  .gitignore
  README.md
```

---

## Setup & Installation

### 1. Python FastAPI ML Service (`ml-service`)

```powershell
cd ml-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

### 2. Node.js Express Backend (`server`)

```powershell
cd server
npm install
Copy-Item .env.example .env
# Edit server/.env and set MONGODB_URI to your MongoDB Atlas or local MongoDB connection string
```

### 3. React Frontend (`client`)

```powershell
cd client
npm install
Copy-Item .env.example .env
```

---

## Running Services Independently

Open three terminals from the repository root:

### Terminal 1 — FastAPI ML Service (Port `5000`)

```powershell
cd ml-service
uvicorn app.main:app --host 0.0.0.0 --port 5000 --reload
```

### Terminal 2 — Express Backend (Port `8000`)

```powershell
cd server
npm run dev
```

### Terminal 3 — React Frontend (Port `5173`)

```powershell
cd client
npm run dev
```

---

## Health-Check Verification

- **FastAPI ML Service**: `GET http://127.0.0.1:5000/health`
- **Express Backend**: `GET http://127.0.0.1:8000/api/health`
- **React Frontend**: `http://localhost:5173`

Run ML service unit tests:

```powershell
cd ml-service
python -m unittest discover -s tests -v
```

Build React production bundle:

```powershell
cd client
npm run build
```
