# FraudShield — Complete ML Model Metrics & Evaluation Notes

Technical interview reference and system audit for the machine learning pipeline in **FraudShield — Credit Card Fraud Detection System** (`ml-service/`, `server/`, `client/`).

> **Verification Statement:** All dataset counts, hyperparameters, learned parameters, evaluation metrics, confusion matrices, and transaction examples below come directly from the repository source code, saved Joblib/JSON artifacts under `ml-service/app/artifacts/`, and reproducible execution on the held-out test split (`n = 56,746`). Any metric not persisted in saved artifacts (such as saved inference latency) is explicitly marked **`NOT AVAILABLE`**, alongside clearly labeled reproducible benchmark measurements taken from the saved `.joblib` pipelines.

---

## 1. Dataset Overview

### 1.1 Source & Scale
- **Dataset:** Kaggle Credit Card Fraud Detection (`mlg-ulb/creditcardfraud`)
- **Validation Source:** Saved `ml-service/app/artifacts/metrics/comparison_summary.json` computed from `ml-service/data/creditcard.csv` via `validate_training_dataset` (`ml-service/app/preprocessing/validator.py`).
- **Total Transactions (Raw):** `284,807`
- **Legitimate Transactions (`Class = 0`, Raw):** `284,315` (`99.8273%`)
- **Fraudulent Transactions (`Class = 1`, Raw):** `492` (`0.1727%`, exact `0.00172749`; saved `fraud_rate = 0.001727`)
- **Raw Imbalance Ratio:** `577.8760 : 1` (Legitimate to Fraudulent)
- **Missing Values:** `0` across all `31` columns
- **Exact Duplicate Rows:** `1,081` (`0.3796%` of raw rows — `1,062` legitimate and `19` fraudulent)
- **Deduplicated Dataset (`ml-service` Evaluation Pool):** `283,726` unique rows (`283,253` legitimate and `473` fraudulent; **deduplicated fraud prevalence = `0.1667%` / `0.00166710`**, imbalance ratio **`598.8436 : 1`**)
- **Training Split (`80%` Stratified):** `226,980` rows (`226,602` legitimate, `378` fraudulent; prevalence **`0.1665%` / `0.00166534`**, ratio **`599.4762 : 1`**)
- **Held-Out Test Split (`20%` Evaluation Split):** `56,746` rows (`56,651` legitimate, **`95` fraudulent**; **test-set fraud prevalence = `0.1674%` / `0.00167413`**, ratio **`596.3263 : 1`**)

### 1.2 Features & Target Schema
- **Total Columns:** `31` (`30` numeric input features + `1` binary target column)
- **Input Features (`30`):**
  - `Time`: Seconds elapsed between each transaction and the first transaction in the dataset (spanning ~48 hours / 2 days).
  - `V1` through `V28`: `28` anonymized principal components resulting from a Principal Component Analysis (PCA) transformation.
  - `Amount`: Transaction monetary amount.
- **Target Variable (`1`):**
  - `Class`: `0` = Legitimate, `1` = Fraudulent (`TARGET_COLUMN = "Class"`).

### 1.3 Why `V1`–`V28` Are Anonymized PCA Features
- Banking transaction records contain sensitive Personally Identifiable Information (PII) and proprietary fraud-risk attributes (merchant category, cardholder history, geolocation deltas, channel signals).
- The dataset publishers applied **PCA** to obscure original feature names and protect cardholder confidentiality while preserving orthogonal linear variance directions useful for anomaly and fraud modeling.
- Because the original feature matrix and loading vectors were never published, **`V1`–`V28` must never be interpreted or named as specific banking attributes** (e.g., never guess that `V14` is "card balance" or "merchant risk").

### 1.4 Why `Class` Must Never Be Used as an Inference Input
- `Class` is the ground-truth label that only exists *after* a fraud investigation or chargeback occurs; it is never available at real-time payment authorization time.
- Including `Class` during inference constitutes **target leakage**, allowing models to memorize labels trivially (`100%` fake score) and failing completely in production.
- In FraudShield, `Class` is explicitly stripped or rejected across every layer:
  1. React single form & CSV builder (`client/src/utils/transactionSchema.js`, `csvHelper.js`) require only the `30` features (`Time`, `V1`–`V28`, `Amount`).
  2. Express validator (`server/src/utils/transactionValidator.js`) deletes `Class` (`delete sanitized[TARGET_COLUMN]`).
  3. FastAPI Pydantic schema (`TransactionFeatures` in `ml-service/app/schemas.py`) strips `Class` in a `before` model validator, and `validate_inference_dataframe` drops `Class` and orders columns strictly as `FEATURE_COLUMNS`.
  4. Sample loader (`ml-service/app/prediction/samples.py`) serves held-out test samples with `"class_excluded": True`.

### 1.5 Why Severe Class Imbalance Exists
- In real financial networks, legitimate everyday purchases vastly outnumber fraudulent attempts. Here, fewer than **2 out of every 1,000 transactions** are fraudulent (`0.1727%` in the raw `284,807`-row dataset; `0.1667%` after deduplication to `283,726` unique rows; and **`0.1674%`** in the `56,746`-row held-out evaluation split).
- Standard unweighted classifiers optimize overall error rate and can collapse toward predicting the majority class (`0`), yielding misleadingly high test accuracy (`99.8326%`) while missing virtually all fraud.

---

## 2. All Implemented ML Models

All three classifiers are wrapped inside a `sklearn.pipeline.Pipeline` paired with an identical `ColumnTransformer` (`preprocessor` step), trained on the deduplicated training split (`226,980` rows: `226,602` legitimate, `378` fraud), with `random_state = 42`.

---

### 2.1 Logistic Regression (`logistic_regression`)

- **Implementation:** `sklearn.linear_model.LogisticRegression` in `ml-service/app/training/logistic_regression.py`.
- **Mathematical Formulation:**
  Logistic Regression models the log-odds (logit) of fraud as a linear combination of the input vector $\mathbf{x} \in \mathbb{R}^{30}$:
  $$z = \mathbf{w}^T \mathbf{x} + b = b + \sum_{j=1}^{30} w_j x_j$$
  The linear score $z$ is mapped to a fraud probability in $(0, 1)$ via the **sigmoid (logistic) function**:
  $$\hat{p}(y = 1 \mid \mathbf{x}) = \sigma(z) = \frac{1}{1 + e^{-z}}$$
  The classification decision rule at threshold $\tau$ is $\hat{y} = \mathbb{I}(\sigma(\mathbf{w}^T \mathbf{x} + b) \ge \tau)$. At $\tau = 0.5$, the decision boundary $\mathbf{w}^T \mathbf{x} + b = 0$ is a single **hyperplane** in $\mathbb{R}^{30}$.
- **Regularization:** `ml-service/app/training/logistic_regression.py` instantiates `LogisticRegression(class_weight="balanced", max_iter=1000, solver="lbfgs", random_state=42)`, using scikit-learn's default **L2 regularization** (`C = 1.0`, `l1_ratio = 0.0` under installed `scikit-learn 1.9.0`, where `penalty` is deprecated and `l1_ratio=0.0` denotes pure L2 shrinkage $\frac{1}{2C}\|\mathbf{w}\|_2^2$; smaller `C` yields stronger shrinkage).
- **Class Weighting:** Configured with `class_weight="balanced"`, which automatically scales per-class loss weights inversely proportional to training class frequencies:
  $$w_c = \frac{N}{2 \cdot N_c}$$
  For the training split ($N = 226,980$, $N_0 = 226,602$, $N_1 = 378$): legitimate samples receive weight $\approx 0.5008$, while fraud samples receive weight $\approx 300.2381$.
- **Hyperparameters (Source Arguments vs. Saved Runtime `clf.get_params()` in `sklearn 1.9.0`):**
  - Configured in training script: `class_weight="balanced"`, `max_iter=1000`, `solver="lbfgs"`, `random_state=42`.
  - Full saved runtime defaults (`clf.get_params()`): `C=1.0`, `dual=False`, `fit_intercept=True`, `intercept_scaling=1`, `l1_ratio=0.0`, `n_jobs=None`, `penalty="deprecated"`, `tol=0.0001`, `verbose=0`, `warm_start=False`.
- **Inspecting Learned Artifact Parameters:**
  - Learned `intercept_` ($b$): **`-3.783199`**
  - Top learned log-odds coefficients ($w_j$):
    - `Amount` (standardized): **`+1.566254`** | `V14`: **`-1.550486`** | `V12`: **`-1.251263`** | `V10`: **`-1.133602`** | `V17`: **`-1.000425`** | `V22`: **`+0.910053`** | `V4`: **`+0.853285`** | `V20`: **`-0.848393`** | `V1`: **`+0.700324`** | `V16`: **`-0.645591`** | `Time` (standardized): **`-0.327119`**.
- **How It Learns Fraud vs. Legitimate:** By minimizing weighted binary cross-entropy loss with L2 penalty via L-BFGS, it learns a single global direction vector $\mathbf{w}$. Because fraud weights are ~600x larger than legitimate weights, pushing the boundary away from fraud clusters captures `87.37%` of test frauds (`83/95`) at the cost of pulling `1,393` borderline legitimate transactions onto the fraud side (`5.62%` precision).
- **Advantages:** Fast training (`0.5233 s`), tiny artifact (`3.55 KiB` / `3,633 bytes`), fast batch inference (`0.0276 s` for `56,746` rows in local verification), directly interpretable signed coefficients, high fraud recall (`87.37%`).
- **Limitations:** Strictly linear decision boundary cannot model non-linear interactions across PCA coordinates; `class_weight="balanced"` produces a very high false-positive count (`1,393` false alarms, precision `5.62%`).

---

### 2.2 Random Forest Classifier (`random_forest`)

- **Implementation:** `sklearn.ensemble.RandomForestClassifier` in `ml-service/app/training/random_forest.py`.
- **How It Works:**
  1. **Decision Trees:** Each base estimator recursively partitions the feature space using axis-aligned splits ($x_j \le t$) chosen to maximize **Gini impurity** reduction (`criterion="gini"`):
     $$G = 1 - \sum_{k \in \{0,1\}} p_k^2$$
  2. **Bootstrap Sampling (`bootstrap=True`):** Each tree is trained on a random sample with replacement of size $N_{\text{train}} = 226,980$ (bagging), leaving out-of-bag variation across trees.
  3. **Random Feature Selection (`max_features="sqrt"`):** At each split node, only $\lfloor\sqrt{30}\rfloor = 5$ randomly chosen features are evaluated, decorrelating trees so strong predictors like `V14` do not dominate every tree's root split.
  4. **Probability Prediction & Voting:** `predict_proba` averages the class-1 leaf proportions across all `150` trees:
     $$\hat{p}(y = 1 \mid \mathbf{x}) = \frac{1}{T} \sum_{t=1}^{T} p_t(y = 1 \mid \mathbf{x}), \quad T = 150$$
     At threshold `0.5`, this corresponds to majority average vote across the ensemble.
- **Class Weighting:** Configured with `class_weight="balanced_subsample"`, recomputing inverse-frequency weights per tree using each tree's bootstrap sample rather than once globally.
- **Hyperparameters (Source Arguments vs. Saved Runtime `clf.get_params()` in `sklearn 1.9.0`):**
  - Configured in `ml-service/app/training/random_forest.py`: `n_estimators=150`, `max_depth=16`, `min_samples_leaf=2`, `class_weight="balanced_subsample"`, `n_jobs=-1`, `random_state=42`.
  - Saved runtime defaults (`clf.get_params()`): `min_samples_split=2`, `max_features="sqrt"`, `bootstrap=True`, `criterion="gini"`, `ccp_alpha=0.0`, `max_leaf_nodes=None`, `max_samples=None`, `min_impurity_decrease=0.0`, `min_weight_fraction_leaf=0.0`, `monotonic_cst=None`, `oob_score=False`, `verbose=0`, `warm_start=False`.
- **Top Saved Impurity Importances (`feature_importances_`):**
  `V14` (`17.406%`), `V12` (`12.969%`), `V4` (`10.066%`), `V17` (`9.665%`), `V10` (`9.118%`), `V11` (`8.810%`), `V3` (`6.247%`), `V7` (`2.963%`), `V16` (`2.933%`), `V2` (`2.505%`).
- **How It Learns Fraud vs. Legitimate:** Multiple decorrelated deep trees (`max_depth=16`, `min_samples_leaf=2`) isolate non-linear axis-aligned regions where fraud points concentrate. Averaging probabilities across `150` trees keeps false alarms low (`FP = 4`, precision `94.52%`), while test frauds that fall outside those learned regions receive low probability scores (`FN = 26`, recall `72.63%`).
- **Advantages:** Highest precision (`94.52%`) and highest specificity (`99.9929%`, only `4` false alarms out of `56,651` legitimate test transactions), handles non-linear feature interactions naturally without linear scaling sensitivity.
- **Limitations:** Lowest fraud recall among the three models at `0.5` (`72.63%`, `26` missed frauds); shows train memorization (`100%` train recall vs `72.63%` test recall); largest saved artifact (`3.70 MiB`) and slowest training (`18.8971 s`) & single-row inference (`58.599 ms` in local verification).

---

### 2.3 XGBoost Classifier (`xgboost`)

- **Implementation:** `xgboost.XGBClassifier` in `ml-service/app/training/xgboost_model.py`.
- **Gradient Boosting & Sequential Construction:**
  Unlike Random Forest (which averages independent parallel trees), XGBoost builds an additive ensemble **sequentially**, where tree $m$ fits the residual errors of the previous $m-1$ trees:
  $$\hat{y}_i^{(m)} = \hat{y}_i^{(m-1)} + \eta f_m(\mathbf{x}_i), \quad \hat{p}_i = \sigma\left(\hat{y}_i^{(M)}\right)$$
- **Objective Loss, Gradients ($g_i$), and Hessians ($h_i$):**
  With `objective="binary:logistic"`, XGBoost minimizes regularized binary log-loss using a **second-order Taylor expansion** at step $m$:
  $$\mathcal{L}^{(m)} \approx \sum_{i=1}^{N} \left[ g_i f_m(\mathbf{x}_i) + \frac{1}{2} h_i f_m(\mathbf{x}_i)^2 \right] + \Omega(f_m)$$
  where $g_i = \partial_{\hat{y}^{(m-1)}} \ell(y_i, \hat{y}_i^{(m-1)}) = \hat{p}_i^{(m-1)} - y_i$ (first-order gradient) and $h_i = \partial^2_{\hat{y}^{(m-1)}} \ell = \hat{p}_i^{(m-1)}(1 - \hat{p}_i^{(m-1)})$ (second-order curvature/Hessian), weighted by `scale_pos_weight` for positive instances (`y_i = 1`).
- **Tree Regularization:** Leaf complexity penalty $\Omega(f) = \gamma T_{\text{leaves}} + \frac{1}{2} \lambda \sum_j w_j^2 + \alpha \sum_j |w_j|$ shrinks leaf weights $w_j$ toward zero. In the trained model, XGBoost used library defaults for `reg_alpha` (`None` → `0`), `reg_lambda` (`None` → `1` L2 leaf regularization), and `gamma` (`None` → `0`), combined with subsampling (`subsample=0.8`, `colsample_bytree=0.8`), shrinkage (`learning_rate=0.1`), and depth cap (`max_depth=6`).
- **Class Imbalance Handling:** Dynamically computed strictly from `y_train` (`226,602 / 378`): **`scale_pos_weight = 599.4762`**, plus `eval_metric="aucpr"`.
- **Hyperparameters (Source Arguments vs. Saved Runtime `clf.get_params()` in `xgboost 3.4.1`):**
  - Configured in `ml-service/app/training/xgboost_model.py`: `n_estimators=200`, `max_depth=6`, `learning_rate=0.1`, `subsample=0.8`, `colsample_bytree=0.8`, `scale_pos_weight=599.4762`, `eval_metric="aucpr"`, `tree_method="hist"`, `n_jobs=-1`, `random_state=42`.
  - Saved runtime defaults (`clf.get_params()`): `objective="binary:logistic"`, `enable_categorical=True`, `gamma=None` (effective `0`), `min_child_weight=None` (effective `1`), `reg_alpha=None` (effective `0`), `reg_lambda=None` (effective `1`), `missing=NaN`.
- **Top Saved Gain Importances (`feature_importances_`):**
  `V14` (`42.314%`), `V10` (`15.276%`), `V4` (`6.365%`), `V8` (`2.973%`), `V12` (`2.915%`), `V19` (`2.385%`), `V20` (`1.962%`), `V18` (`1.934%`), `V13` (`1.924%`), `V3` (`1.847%`).
- **How It Learns Fraud vs. Legitimate:** Histogram-based boosting (`tree_method="hist"`) allocates consecutive split capacity to hard-to-classify residual regions using heavy positive gradient weighting (`scale_pos_weight=599.4762`), achieving the best ranking and F1/AP balance (`84.09%` F1, `0.8290` AP, `0.9783` ROC-AUC).
- **Advantages:** Best overall discrimination balance (`F1 = 0.8409`, `ROC-AUC = 0.9783`, `Average Precision = 0.8290`), fast histogram training (`2.7510 s`), compact artifact (`0.51 MiB`), strong precision (`91.36%`) with only `7` false positives.
- **Limitations:** Overfits training labels (`100%` train recall / `0` train FN vs `77.89%` test recall / `21` test FN); high `scale_pos_weight` skews raw log-odds calibration (`predict_proba` outputs are sharp rather than true calibrated frequencies); still misses `21/95` held-out frauds at threshold `0.5`.

---

## 3. Complete Evaluation Metrics

Below, $TP$, $TN$, $FP$, $FN$ refer to counts from a binary classifier on $N$ transactions. Numerical examples illustrate calculations cleanly using a simple `1,000`-transaction example (`980` legit, `20` fraud: `TP=16`, `FN=4`, `FP=8`, `TN=972`), alongside FraudShield's actual outcomes.

### 3.1 Core Classification Outcomes & Metrics

1. **True Positive ($TP$)**
   - **Definition:** Actual fraud (`Class = 1`) correctly predicted as fraud (`1`).
   - **Formula:** $TP = \sum \mathbb{I}(y_i = 1 \land \hat{y}_i = 1)$
   - **Fraud Meaning:** Caught fraudulent transaction blocked or flagged for review.
   - **Example:** `16` caught out of `20` frauds. | **Direction:** Higher is better. | **Limitation:** Uninformative without $FN$ (total actual fraud) and $FP$ (false alerts).

2. **True Negative ($TN$)**
   - **Definition:** Actual legitimate (`Class = 0`) correctly predicted as legitimate (`0`).
   - **Formula:** $TN = \sum \mathbb{I}(y_i = 0 \land \hat{y}_i = 0)$
   - **Fraud Meaning:** Normal customer purchase approved smoothly.
   - **Example:** `972` legitimate approved out of `980`. | **Direction:** Higher is better. | **Limitation:** Dominates metrics under severe imbalance, hiding fraud misses.

3. **False Positive ($FP$ — Type I Error)**
   - **Definition:** Actual legitimate (`Class = 0`) falsely flagged as fraud (`1`).
   - **Formula:** $FP = \sum \mathbb{I}(y_i = 0 \land \hat{y}_i = 1)$
   - **Fraud Meaning:** False alarm — inconveniences genuine cardholders (declined card, SMS challenge, analyst investigation cost).
   - **Example:** `8` legitimate transactions wrongly flagged. | **Direction:** Lower is better. | **Limitation:** Driving $FP$ to zero usually increases missed frauds ($FN$).

4. **False Negative ($FN$ — Type II Error)**
   - **Definition:** Actual fraud (`Class = 1`) missed as legitimate (`0`).
   - **Formula:** $FN = \sum \mathbb{I}(y_i = 1 \land \hat{y}_i = 0)$
   - **Fraud Meaning:** Undetected fraud — direct financial loss. Often costlier per event than a false positive.
   - **Example:** `4` frauds slipped past detection. | **Direction:** Lower is better. | **Limitation:** Driving $FN$ to zero blindly explodes false alarms ($FP$).

5. **Accuracy**
   - **Definition:** Fraction of all predictions that are correct.
   - **Formula:** $\text{Accuracy} = \frac{TP + TN}{TP + TN + FP + FN}$
   - **Fraud Meaning:** Overall correctness across both classes combined.
   - **Example:** $(16 + 972)/1000 = 0.988$ (`98.8%`). | **Direction:** Higher is better (only meaningful on balanced data). | **Limitation:** Severely misleading under class imbalance (see Section 3.2).

6. **Precision (Positive Predictive Value)**
   - **Definition:** Fraction of predicted frauds that are truly fraudulent.
   - **Formula:** $\text{Precision} = \frac{TP}{TP + FP}$
   - **Fraud Meaning:** Alert reliability — how often a fraud alert is real rather than a false customer disruption.
   - **Example:** $16 / (16 + 8) = 0.6667$ (`66.67%`). | **Direction:** Higher is better. | **Limitation:** Ignores missed frauds ($FN$); flagging `1` obvious fraud gives `100%` precision while missing `99%` of fraud.

7. **Recall / Sensitivity (True Positive Rate, TPR)**
   - **Definition:** Fraction of all actual frauds caught by the model.
   - **Formula:** $\text{Recall} = \frac{TP}{TP + FN}$
   - **Fraud Meaning:** Fraud capture coverage — directly measures how well financial losses are stopped.
   - **Example:** $16 / (16 + 4) = 0.8000$ (`80.00%`). | **Direction:** Higher is better. | **Limitation:** Ignores $FP$; flagging every transaction yields `100%` recall with unusable false alarms.

8. **Specificity (True Negative Rate, TNR)**
   - **Definition:** Fraction of all actual legitimate transactions correctly approved.
   - **Formula:** $\text{Specificity} = \frac{TN}{TN + FP} = 1 - \text{FPR}$
   - **Fraud Meaning:** Frictionless experience rate for genuine cardholders.
   - **Example:** $972 / (972 + 8) = 0.9918$ (`99.18%`). | **Direction:** Higher is better. | **Limitation:** Can exceed `97%` even when precision is only `5.6%` (`Logistic Regression`: `97.54%` specificity yet `1,393` false positives vs `83` true positives).

9. **F1-Score**
   - **Definition:** Harmonic mean of Precision and Recall.
   - **Formula:** $F_1 = \frac{2 \cdot \text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}} = \frac{2TP}{2TP + FP + FN}$
   - **Fraud Meaning:** Single-threshold summary balancing fraud detection coverage against alert fatigue.
   - **Example:** $\frac{2 \times 0.6667 \times 0.80}{0.6667 + 0.80} = 0.7273$ (`72.73%`). | **Direction:** Higher is better. | **Limitation:** Treats $FP$ and $FN$ costs equally, whereas bank fraud losses and analyst review costs differ asymmetrically; depends on one fixed threshold.

10. **ROC Curve (Receiver Operating Characteristic)**
    - **Definition:** Parametric curve plotting True Positive Rate ($\text{TPR} = \text{Recall}$) on the $y$-axis against False Positive Rate ($\text{FPR}$) on the $x$-axis as classification threshold $\tau$ varies from $1$ to $0$.
    - **Formula:** Points $(\text{FPR}(\tau), \text{TPR}(\tau))$ for all candidate thresholds $\tau$.
    - **Fraud Meaning:** Visualizes trade-off between fraud catch rate and fraction of legitimate transactions falsely alarmed across thresholds.
    - **Example:** At $\tau = 0.5$ in our sample, `(FPR = 8/980 = 0.0082, TPR = 0.80)` is one point on the ROC curve. | **Direction:** Curve bowed closer to top-left `(0, 1)` is better. | **Limitation:** Because $\text{FPR}$ divides by huge $N_0 = 56,651$, thousands of false positives move $x$ only slightly, making ROC curves overly optimistic on imbalanced fraud sets.

11. **ROC-AUC (Area Under the ROC Curve)**
    - **Definition:** Integral under the ROC curve; equals the probability that a randomly chosen fraud transaction is ranked with a higher predicted score than a randomly chosen legitimate transaction.
    - **Formula:** $\text{ROC-AUC} = \int_0^1 \text{TPR}(\text{FPR})\,d(\text{FPR}) = P(\hat{p}_{\text{fraud}} > \hat{p}_{\text{legit}})$
    - **Fraud Meaning:** Threshold-independent ranking separation between classes (`0.5` = random guess, `1.0` = perfect separation).
    - **Example:** A model ranking `98%` of `(fraud, legit)` pairs in correct order has `ROC-AUC = 0.98`. | **Direction:** Higher is better. | **Limitation:** Insensitive to extreme class imbalance; Logistic Regression achieves `0.965839` ROC-AUC while having only `0.671935` Average Precision and `5.62%` precision at `0.5`.

12. **Precision-Recall (PR) Curve**
    - **Definition:** Curve plotting $\text{Precision}(\tau)$ on the $y$-axis against $\text{Recall}(\tau)$ on the $x$-axis across all decision thresholds $\tau$.
    - **Formula:** Points $(\text{Recall}(\tau), \text{Precision}(\tau))$ sorted by ascending recall.
    - **Fraud Meaning:** Shows exact alert reliability attainable for every desired fraud capture level without being masked by abundant True Negatives.
    - **Example:** For a random/uninformative classifier on FraudShield's **deduplicated held-out test split** (`95 / 56,746`), expected random precision equals the test-set fraud prevalence (**`0.001674` / `0.1674%`**), plotted as the horizontal baseline in `save_pr_curves_plot` (`ml-service/app/evaluation/plots.py`). *(Note: raw `creditcard.csv` prevalence before removing `1,081` duplicates is slightly higher at `0.001727` / `0.1727%`.)* | **Direction:** Curve pushed toward top-right `(1, 1)` is better. | **Limitation:** Can show jagged drops at low recall when small counts of positive or negative predictions flip.

13. **Average Precision (AP) vs. Trapezoidal PR-AUC *(Implemented as `average_precision_score`, saved as `pr_auc`)* **
    - **Implementation Note:** Both `ml-service/app/evaluation/metrics.py` (`compute_classification_metrics`) and `ml-service/app/evaluation/plots.py` (`save_pr_curves_plot`) call scikit-learn's `average_precision_score(y_true, y_proba)` and store the result under the JSON key `"pr_auc"` (and label plots `"PR-AUC"`). Strictly speaking, **`average_precision_score` computes Average Precision (AP)**, which differs from generic trapezoidal PR-AUC (`sklearn.metrics.auc(recall, precision)`):
      - **Average Precision (`average_precision_score`):** Right-step weighted sum over threshold-ordered recalls with **no linear interpolation**:
        $$\text{AP} = \sum_n (R_n - R_{n-1}) P_n$$
      - **Trapezoidal PR-AUC (`auc(recall, precision)`):** Linearly interpolates precision between consecutive PR points, which can produce slightly optimistic estimates on sparse stepped curves:
        $$\text{PR-AUC}_{\text{trap}} = \sum_n (R_n - R_{n-1}) \frac{P_n + P_{n-1}}{2}$$
      - **Observed Values on Held-Out Test Split (`n = 56,746`):**
        - Logistic Regression: Saved `AP (pr_auc)` = **`0.671935`** (`401.36x` test baseline) vs. Trapezoidal = **`0.704636`**
        - Random Forest: Saved `AP (pr_auc)` = **`0.815518`** (`487.13x` test baseline) vs. Trapezoidal = **`0.816044`**
        - XGBoost: Saved `AP (pr_auc)` = **`0.829049`** (`495.21x` test baseline) vs. Trapezoidal = **`0.828864`**
    - **Fraud Meaning:** Primary threshold-free ranking summary for severe class imbalance because false positives among high-confidence fraud scores heavily reduce precision. | **Direction:** Higher is better. | **Limitation:** Random baseline depends directly on test-set prevalence (`95 / 56,746 = 0.001674`), so raw AP values cannot be compared directly across datasets with different fraud rates.

14. **Confusion Matrix**
    - **Definition:** 2×2 contingency table summarizing $TN, FP, FN, TP$ counts (`[[tn, fp], [fn, tp]]`).
    - **Formula:** Rows = actual `Class` (`0`, `1`); Columns = predicted `Class` (`0`, `1`).
    - **Fraud Meaning:** Disaggregates exact errors (`FP` customer friction vs `FN` missed fraud dollar risk) instead of hiding them inside one ratio.
    - **Example:** `[[972, 8], [4, 16]]`. | **Direction:** Higher diagonal ($TP, TN$), lower off-diagonal ($FP, FN$). | **Limitation:** Snapshot at one single fixed classification threshold only.

15. **Classification Threshold ($\tau$)**
    - **Definition:** Cutoff probability converting continuous scores $\hat{p} \in [0, 1]$ into hard binary labels $\hat{y} \in \{0, 1\}$.
    - **Formula:** $\hat{y} = \mathbb{I}(\hat{p} \ge \tau)$
    - **Fraud Meaning:** Business risk knob adjusting false positives vs. fraud misses without retraining.
    - **Example:** Using $\tau = 0.2$ instead of $\tau = 0.5$ on Random Forest catches `7` more test frauds (`69 -> 76`). | **Direction:** Domain-tuned (`0.5` is merely default). | **Limitation:** Threshold changes precision/recall operating point, not underlying ranking (`ROC-AUC`/`PR-AUC`).

16. **Fraud Probability ($\hat{p}$)**
    - **Definition:** Model confidence score `pipeline.predict_proba(X)[:, 1]` representing estimated likelihood of `Class = 1`.
    - **Formula:** Model-specific (`sigmoid(w^T x + b)` for Logistic Regression, ensemble positive fraction for Random Forest, logistic transform of summed boosted margins for XGBoost).
    - **Fraud Meaning:** Enables tiered risk actions (`LOW < 0.3`, `MEDIUM [0.3, 0.7)`, `HIGH >= 0.7` in FraudShield UI) and sorting alerts by priority.
    - **Example:** Held-out fraud row `845` scores `1.0` (LR), `0.8932` (RF), `0.9935` (XGB). | **Direction:** High for true frauds, low for legitimate. | **Limitation:** Class weighting (`balanced`, `scale_pos_weight=599.48`) shifts raw scores upward relative to true population prevalence unless post-hoc calibrated.

17. **False Positive Rate (FPR / Fall-out)**
    - **Definition:** Fraction of all actual legitimate transactions incorrectly flagged as fraud.
    - **Formula:** $\text{FPR} = \frac{FP}{FP + TN} = 1 - \text{Specificity}$
    - **Fraud Meaning:** Customer decline/friction rate across legitimate volume.
    - **Example:** $8 / (8 + 972) = 0.0082$ (`0.82%`). | **Direction:** Lower is better. | **Limitation:** Even a seemingly tiny `2.46%` FPR (`Logistic Regression`) creates `1,393` false alerts on `56,651` legitimate transactions.

18. **False Negative Rate (FNR / Miss Rate)**
    - **Definition:** Fraction of all actual fraud transactions missed by the model.
    - **Formula:** $\text{FNR} = \frac{FN}{FN + TP} = 1 - \text{Recall}$
    - **Fraud Meaning:** Unstopped fraud leakage rate.
    - **Example:** $4 / (4 + 16) = 0.20$ (`20%`). | **Direction:** Lower is better. | **Limitation:** Optimizing FNR alone ignores alert volume ($FP$).

### 3.2 Why Accuracy Alone Is Misleading on Fraud Data
Suppose a trivial dummy classifier predicts `Class = 0` (Legitimate) for **every single transaction** in the `56,746`-row held-out test set:
- $TN = 56,651$, $FP = 0$, $FN = 95$, $TP = 0$.
- **Accuracy** $= \frac{56,651}{56,746} = \mathbf{99.8326\%}$!
- Yet **Fraud Recall = `0.00%`**, **F1-score = `0.00%`**, and **`100%` of fraud losses slip through unflagged**.
Furthermore, notice Logistic Regression has **`97.52%` Accuracy** (looks "good" on paper) while actually producing `1,393` false alarms vs `83` true frauds (`5.62%` precision). Hence Average Precision (`average_precision_score`, saved as `pr_auc`), Precision, Recall, F1, and Confusion Matrices are mandatory.

---

## 4. Actual Model Comparison

All metrics below are exact measurements on the **deduplicated held-out test split** (`n = 56,746` total transactions: `56,651` legitimate, **`95` fraud**) at default binary cutoff **`threshold = 0.5`**, verified against `ml-service/app/artifacts/metrics/comparison_summary.json` and the loaded `.joblib` models.

| Metric (Held-Out Test, `n = 56,746`) | Logistic Regression | Random Forest Classifier | XGBoost Classifier |
| :--- | :---: | :---: | :---: |
| **Accuracy** | `0.975241` (`97.52%`) | `0.999471` (`99.95%`) | `0.999507` (`99.95%`) |
| **Precision** | `0.056233` (`5.62%`) | **`0.945205` (`94.52%`)** | `0.913580` (`91.36%`) |
| **Recall (TPR)** | **`0.873684` (`87.37%`)** | `0.726316` (`72.63%`) | `0.778947` (`77.89%`) |
| **Specificity (TNR)** | `0.975411` (`97.54%`) | **`0.999929` (`99.99%`)** | `0.999876` (`99.99%`) |
| **F1-score** | `0.105665` (`10.57%`) | `0.821429` (`82.14%`) | **`0.840909` (`84.09%`)** |
| **ROC-AUC** | `0.965839` (`96.58%`) | `0.951300` (`95.13%`) | **`0.978301` (`97.83%`)** |
| **Average Precision (AP, saved `pr_auc`)** | `0.671935` (`67.19%`) | `0.815518` (`81.55%`) | **`0.829049` (`82.90%`)** |
| **False Positives (`FP`)** | `1,393` | **`4`** | `7` |
| **False Negatives (`FN`)** | **`12`** | `26` | `21` |
| **Training Time** *(saved `metadata.json`)* | **`0.5233 s`** | `18.8971 s` | `2.7510 s` |
| **Prediction Time (Saved Artifact JSON)** | `NOT AVAILABLE` | `NOT AVAILABLE` | `NOT AVAILABLE` |
| **Live Batch Timing (`X_test` `56,746` rows)*** | **`0.0276 s`** | `0.1228 s` | `0.0737 s` |
| **Live Single Inference Warm Avg*** | **`7.670 ms`** | `58.599 ms` | **`7.592 ms`** |

*\*Live inference timings were measured reproducibly on this host (`20`-call warm average for single row) directly from the cached `model_pipeline.joblib` bundles without retraining; exact wall-clock timings vary slightly across CPU runs.*

### 4.1 Confusion Matrices & Split Summary (`Train` vs `Test`)
- **Held-Out Test Split Size:** `56,746` (`56,651` Legitimate, **`95` Fraudulent**)
- **Training Split Size:** `226,980` (`226,602` Legitimate, **`378` Fraudulent**)

| Model | Test Caught Frauds (`TP`) | Test Missed Frauds (`FN`) | Test Confusion Matrix `[[TN, FP], [FN, TP]]` | Train Confusion Matrix `[[TN, FP], [FN, TP]]` |
| :--- | :---: | :---: | :---: | :---: |
| **Logistic Regression** | **`83 / 95`** | **`12 / 95`** (`12.63%`) | `[[55258, 1393], [12, 83]]` | `[[221264, 5338], [28, 350]]` |
| **Random Forest Classifier** | `69 / 95` | `26 / 95` (`27.37%`) | `[[56647, 4], [26, 69]]` | `[[226586, 16], [0, 378]]` |
| **XGBoost Classifier** | `74 / 95` | `21 / 95` (`22.11%`) | `[[56644, 7], [21, 74]]` | `[[226599, 3], [0, 378]]` |

### 4.2 Best Model Per Criterion & Trade-Off Analysis (No Universal Winner)
- **Best Model by Precision:** **Random Forest Classifier (`94.52%`)** — flags only `4` false positives out of `56,651` legitimate transactions.
- **Best Model by Recall:** **Logistic Regression (`87.37%`)** — misses only `12` frauds, catching `9` held-out frauds that both Random Forest and XGBoost miss at `0.5`.
- **Best Model by F1-Score:** **XGBoost Classifier (`84.09%`)** — strongest balance between catching fraud (`74/95`) and avoiding false alarms (`7`).
- **Best Model by Average Precision (`pr_auc`) & ROC-AUC:** **XGBoost Classifier (`0.829049` AP, `0.978301` ROC-AUC)** *(note: trapezoidal `auc(R, P)` is `0.828864` XGBoost, `0.816044` Random Forest, `0.704636` Logistic Regression)*.

**Why There Is No Universal Winner:** Choosing a model depends strictly on business cost ratios. If minimizing genuine customer disruption/manual review queue dominates (high FP cost), Random Forest or XGBoost at `0.5` excels (`4` to `7` false alerts vs `1,393`). If maximizing fraud capture outweighs alert volume (e.g., first-stage high-recall screening), Logistic Regression or threshold-tuned Random Forest/XGBoost catches more frauds (`83` vs `69`/`74`) at higher false-alarm cost.

---

## 5. Preprocessing and Training Pipeline

Implemented cleanly in `ml-service/app/preprocessing/`, `ml-service/app/training/`, and `ml-service/app/prediction/`:

1. **Dataset Loading & Schema Validation (`loader.py`, `validator.py`)**:
   - `load_dataset()` verifies file existence and parses `creditcard.csv`.
   - `validate_training_dataset()` enforces all `31` expected columns in `EXPECTED_DATASET_COLUMNS`, numeric dtypes, zero `NaN`/`+/-inf` values, and binary `{0, 1}` target values with both classes present.
2. **Duplicate Handling (`pipeline.py`)**:
   - `prepare_train_test_split(..., remove_duplicates=True)` removes `1,081` exact duplicate rows **before splitting** (`284,807 -> 283,726`). This prevents identical transactions from appearing in both `X_train` and `X_test` (which would artificially inflate test recall).
3. **Stratified Train/Test Split (`pipeline.py`)**:
   - Uses `sklearn.model_selection.train_test_split(..., test_size=0.2, stratify=y, random_state=42)`, preserving deduplicated fraud prevalence cleanly across Train (`378 / 226,980 = 0.1665%`) and Test (`95 / 56,746 = 0.1674%`).
4. **Feature Scaling & ColumnTransformer (`build_feature_preprocessor`)**:
   - `ColumnTransformer` applies `StandardScaler` (`z = (x - mean) / std`) **only** to `["Time", "Amount"]` (`SCALED_COLUMNS`), and `"passthrough"` to `V1`–`V28` (already PCA components centered near zero).
   - Exact saved training scaler parameters (`scaler.mean_` and `scaler.scale_`):
     - `Time`: mean = `94900.22439`, std = `47488.109673`
     - `Amount`: mean = `88.387124`, std = `245.766505`
   - Output feature order leaving `ColumnTransformer` is `["Time", "Amount", "V1", ..., "V28"]` identically during `.fit()` and `.predict_proba()`.
5. **Leakage Prevention & Resampling Scope**:
   - Every model is wrapped in `Pipeline([("preprocessor", build_feature_preprocessor()), ("classifier", estimator)])`. Calling `pipeline.fit(split.X_train, split.y_train)` ensures `StandardScaler` learns means/stds **exclusively from `X_train`**.
   - **No SMOTE or synthetic resampling is used** anywhere (avoiding synthetic test leakage); imbalance is addressed strictly during training via cost-sensitive weighting (`balanced`, `balanced_subsample`, `scale_pos_weight=599.4762`).
6. **Training, Evaluation & Joblib Serialization (`common.py`, `train_all.py`)**:
   - `train_all.py` fits all 3 pipelines, evaluates train and test splits separately (`evaluate_model_splits`), generates confusion matrix, ROC, and PR curve plots under `app/artifacts/metrics/`, and serializes each complete fitted `Pipeline` (`preprocessor` + `classifier`) via `joblib.dump(pipeline, "model_pipeline.joblib")` alongside `metadata.json` and `metrics.json`.
7. **Inference Loading & Runtime Registry (`registry.py`, `predictor.py`)**:
   - `ModelRegistry` scans `ARTIFACTS_DIR` once on FastAPI startup, verifies `model_pipeline.joblib` (with `.predict` and `.predict_proba`), `metadata.json`, and `metrics.json`, and isolates missing/corrupted directories inside `load_errors`.
   - `predict_single` / `predict_batch` pass validated `[Time, V1..V28, Amount]` DataFrames directly into `bundle.pipeline.predict_proba(...)` — **never fitting a new scaler during inference**.

**Why Preprocessing Must Be Identical During Training and Prediction:**
- If inference omits `StandardScaler`, raw `Time` (`~60,000–150,000`) and `Amount` (`$10–$1,000`) dwarf unit-scale `V1`–`V28` features (`~[-5, +5]`), breaking Logistic Regression dot products completely.
- If inference fits a *new* scaler on a single request or small batch, `std` collapses to `0` (`division by zero` / zeroing out inputs) or shifts feature coordinates inconsistently with training weights.
- Serializing the fitted `ColumnTransformer` inside `model_pipeline.joblib` guarantees byte-for-byte consistent transformations between training and production scoring.

---

## 6. Fraud Detection Examples (Real Held-Out Test Rows)

Every example below comes from `split.X_test` (`creditcard.csv`, held-out 20% partition), run through `predict_single(..., threshold=0.5)` excluding `Class`. Full `30`-feature vectors were verified; representative coordinates and all 3 model predictions are shown.

> **Verification Boundary (`Facts` vs. `Interpretations`):** For **Logistic Regression**, exact per-feature additive log-odds contributions $w_j x'_j$ (plus `intercept = -3.7832`) are directly computable from `clf.coef_` and scaled inputs $x'$, because there are no feature interactions. For **Random Forest** and **XGBoost**, global feature importances exist in the analytics module (`feature_importance.py`), but **local per-prediction attributions (such as SHAP / TreeSHAP) are not implemented** (`shap_status.available = False`). Any narrative remarks about why tree models classified a specific row are therefore **interpretive hypotheses**, not verified leaf-level causal proofs.

### Example 1 — True Negative Across All Models (`test_row_index = 0`, Legitimate)
- **Verified Facts:**
  - **Actual `Class`:** `0` (Legitimate)
  - **Key Features:** `Time = 61290.0`, `Amount = 11.50`, `V1 = 1.228821`, `V4 = 0.647465`, `V10 = -0.273054`, `V12 = 0.465079`, `V14 = -0.292842`, `V17 = 0.034336`
  - **Model Predictions (`threshold = 0.5`):**
    - **Logistic Regression:** Predicted `0` (`fraud_probability = 0.021777`, `LOW`) → **Correct (TN)**
    - **Random Forest:** Predicted `0` (`fraud_probability = 0.000000`, `LOW`) → **Correct (TN)**
    - **XGBoost:** Predicted `0` (`fraud_probability = 0.000009`, `LOW`) → **Correct (TN)**

### Example 2 — True Positive Across All Models (`test_row_index = 845`, Fraudulent)
- **Verified Facts:**
  - **Actual `Class`:** `1` (Fraudulent)
  - **Key Features:** `Time = 74159.0`, `Amount = 76.94`, `V1 = -1.548788`, `V2 = 1.808698`, `V4 = 2.213085`, `V10 = -3.538650`, `V11 = 3.102090`, `V12 = -3.993373`, `V14 = -3.822894`, `V17 = -5.211875`
  - **Model Predictions (`threshold = 0.5`):**
    - **Logistic Regression:** Predicted `1` (`fraud_probability = 1.000000`, `HIGH`) → **Correct (TP)**
    - **Random Forest:** Predicted `1` (`fraud_probability = 0.893185`, `HIGH`) → **Correct (TP)**
    - **XGBoost:** Predicted `1` (`fraud_probability = 0.993474`, `HIGH`) → **Correct (TP)**
- **Possible Interpretation (Not Verified Per-Row for Trees):** Large-magnitude PCA coordinates in components with strong global discrimination (`V14 = -3.82`, `V17 = -5.21`, `V12 = -3.99`, `V10 = -3.54`, `V4 = +2.21`, `V11 = +3.10`) appear consistent with all three classifiers assigning high fraud scores.

### Example 3 — False Positive on Logistic Regression (`test_row_index = 145`, Legitimate)
- **Verified Facts:**
  - **Actual `Class`:** `0` (Legitimate)
  - **Key Features:** `Time = 40652.0`, `Amount = 0.89`, `V4 = 1.349285`, `V10 = -1.214471`, `V11 = 3.390130`, `V12 = 0.463498`, `V14 = -3.226989`, `V17 = 3.772506`
  - **Model Predictions (`threshold = 0.5`):**
    - **Logistic Regression:** Predicted `1` (`fraud_probability = 0.830858`, `HIGH`) → **Incorrect (FP)**
    - **Random Forest:** Predicted `0` (`fraud_probability = 0.019983`, `LOW`) → **Correct (TN)**
    - **XGBoost:** Predicted `0` (`fraud_probability = 0.000029`, `LOW`) → **Correct (TN)**
  - **Exact Logistic Regression Log-Odds (`logit = +1.5917`, `p = 0.830858`):** Top exact additive contributions were `V14 (+5.0034)`, `V17 (-3.7741)`, `V11 (+1.8602)`, `V10 (+1.3767)`, and `V5 (+1.1663)`, with `intercept = -3.7832`. Because Logistic Regression cannot model conditional feature interactions, strong positive logit terms outweighed `V17 (-3.7741)`.
- **Possible Interpretation (Trees — Unverified Locally):** Non-linear tree splits may distinguish rows having negative `V14 (-3.23)` paired with large positive `V17 (+3.77)` and `V12 (+0.46)` from typical fraud regions, though local TreeSHAP is **NOT AVAILABLE** to confirm the exact split path.

### Example 4 — False Positive on Logistic Regression & XGBoost (`test_row_index = 4051`, Legitimate)
- **Verified Facts:**
  - **Actual `Class`:** `0` (Legitimate)
  - **Key Features:** `Time = 121251.0`, `Amount = 10.61`, `V4 = 3.580295`, `V10 = -2.276613`, `V12 = -3.012751`, `V14 = -6.754423`, `V17 = 5.229776`
  - **Model Predictions (`threshold = 0.5`):**
    - **Logistic Regression:** Predicted `1` (`fraud_probability = 0.999949`, `HIGH`) → **Incorrect (FP)**
    - **XGBoost:** Predicted `1` (`fraud_probability = 0.701580`, `HIGH`) → **Incorrect (FP)**
    - **Random Forest:** Predicted `0` (`fraud_probability = 0.232897`, `LOW`) → **Correct (TN)**
  - **Exact Logistic Regression Log-Odds (`logit = +9.8876`, `p = 0.999949`):** Top exact terms were `V14 (+10.4726)`, `V17 (-5.2320)`, `V12 (+3.7697)`, `V4 (+3.0550)`, and `V10 (+2.5808)`.
- **Possible Interpretation (Trees — Unverified Locally):** Extreme values in `V14 (-6.75)`, `V12 (-3.01)`, `V10 (-2.28)`, and `V4 (+3.58)` combined with class weighting (`scale_pos_weight = 599.48` on XGBoost, `class_weight='balanced_subsample'` on Random Forest) coincided with XGBoost crossing `0.5` (`0.7016`) while Random Forest's `150`-tree ensemble average remained below threshold (`0.2329`); exact per-tree split paths are **NOT AVAILABLE** (`shap_status.available = False`).

### Example 5 — False Negative Across All 3 Models (`test_row_index = 4480`, Fraudulent)
- **Verified Facts:**
  - **Actual `Class`:** `1` (Fraudulent — verified `Class = 1` at raw index `249239` in `creditcard.csv`)
  - **Key Features:** `Time = 154309.0`, `Amount = 1096.99`, `V4 = 0.163310`, `V10 = -1.134454`, `V11 = 0.713878`, `V12 = 0.979675`, `V14 = 0.984993`, `V17 = -0.052419`
  - **Model Predictions (`threshold = 0.5`):**
    - **Logistic Regression:** Predicted `0` (`fraud_probability = 0.102187`, `LOW`) → **Incorrect (FN)**
    - **Random Forest:** Predicted `0` (`fraud_probability = 0.006498`, `LOW`) → **Incorrect (FN)**
    - **XGBoost:** Predicted `0` (`fraud_probability = 0.000059`, `LOW`) → **Incorrect (FN)**
  - **Exact Logistic Regression Log-Odds (`logit = -2.1732`, `p = 0.102187`):** Exact dominant terms were `Amount (+6.4278)`, `V20 (-1.5938)`, `V14 (-1.5272)`, `V10 (+1.2860)`, and `V12 (-1.2258)` alongside `intercept = -3.7832`. Notably, `V14 = +0.9850` and `V12 = +0.9797` contributed **negatively** toward the fraud logit (`-1.5272` and `-1.2258`), outweighing the high `Amount` contribution.
- **Possible Interpretation (Trees — Unverified Locally):** Because components frequently associated with fraud separation (`V14 = +0.985`, `V12 = +0.980`, `V17 = -0.052`, `V4 = +0.163`) lie within typical legitimate ranges, tree models assigned near-zero uncalibrated scores (`0.0065` and `0.000059`), so lowering threshold from `0.5` to `0.1` would not recover this row in either tree model. Local per-row tree attributions are **NOT AVAILABLE**.

### Example 6 — False Negative on Trees Caught by Logistic Regression (`test_row_index = 1784`, Fraudulent)
- **Verified Facts:**
  - **Actual `Class`:** `1` (Fraudulent — verified `Class = 1` at raw index `240222` in `creditcard.csv`)
  - **Key Features:** `Time = 150494.0`, `Amount = 1.00`, `V4 = 4.617410`, `V10 = -0.373927`, `V12 = -1.463207`, `V14 = -4.252466`, `V17 = 2.934481`
  - **Model Predictions (`threshold = 0.5`):**
    - **Logistic Regression:** Predicted `1` (`fraud_probability = 0.993617`, `HIGH`) → **Correct (TP)**
    - **Random Forest:** Predicted `0` (`fraud_probability = 0.178867`, `LOW`) → **Incorrect (FN)**
    - **XGBoost:** Predicted `0` (`fraud_probability = 0.013960`, `LOW`) → **Incorrect (FN)**
  - **Exact Logistic Regression Log-Odds (`logit = +5.0476`, `p = 0.993617`):** Exact largest contributions were `V14 (+6.5934)`, `V4 (+3.9400)`, `V17 (-2.9357)`, `V12 (+1.8309)`, and `V1 (+1.2976)`, with positive contributions summing well above the `intercept = -3.7832`.
- **Possible Interpretation (Trees — Unverified Locally):** While Random Forest and XGBoost achieved `100%` training recall, both missed this unseen test row at `threshold = 0.5`—one plausible hypothesis is that stricter non-linear splits involving positive `V17 (+2.9345)` and small `Amount (1.00)` excluded it from minority leaves, though local tree attributions are **NOT AVAILABLE** (`shap_status.available = False`).

---

## 7. Threshold Analysis (`0.1` to `0.5` on Held-Out Test Split `n = 56,746`)

- **Why Default Is `0.5` (and Its Two Strict Assumptions):** Under minimum-expected-cost (Bayes) decision theory, predicting positive when $\hat{p} \ge \tau^*$ uses $\tau^* = \frac{c_{FP}}{c_{FP} + c_{FN}}$, which equals `0.5` **only** if two assumptions both hold: (1) false positives and false negatives incur **equal cost** ($c_{FP} = c_{FN}$), and (2) the classifier's `predict_proba` scores are **well-calibrated posterior probabilities** $P(Y=1 \mid x)$ under the deployment class prior.
- **Why Class-Weighted, Uncalibrated Scores Require Caution:** In FraudShield, all three classifiers were trained with heavy minority-class reweighting (`class_weight='balanced'`, `class_weight='balanced_subsample'`, and `scale_pos_weight = 599.4762`) and **without** post-hoc probability calibration (such as Platt scaling or isotonic regression). Upweighting positives by $\approx 599.48\times$ shifts the decision boundary's log-odds upward by $\ln(599.48) \approx +6.40$ relative to the true empirical base rate, so `predict_proba` outputs are **uncalibrated weighted scores rather than true calibrated probabilities**. At `0.5`, that implicit weighted cutoff behaves very differently across architectures (producing `1,393` FPs for Logistic Regression vs. `4` for Random Forest and `7` for XGBoost).
- **Why Fraud Detection Uses Custom Thresholds:** Missing a fraud (`FN`) loses direct transaction value, whereas false alarms (`FP`) cost investigation or customer friction ($c_{FN} \neq c_{FP}$). Because FraudShield models emit uncalibrated class-weighted scores and equal-cost `0.5` ignores asymmetric costs, any operational deployment must calibrate probabilities or tune $\tau$ empirically against precision/recall and alert-review capacity.
- **Lowering Threshold ($\tau \downarrow$):** Moves more borderline transactions into `Predicted = 1` → **increases or keeps Recall**, increases `TP`, reduces `FN`, but increases `FP` and **lowers Precision**.
- **Increasing Threshold ($\tau \uparrow$):** Requires stronger confidence to flag fraud → **reduces `FP`** (higher Precision), but increases `FN` (**lower Recall**).
- *(Note on Risk Tiers vs Decision Cutoff: FraudShield defaults binary classification to `decision_threshold = 0.5`—configurable via `DECISION_THRESHOLD` / `DECISION_THRESHOLD_<MODEL>` or validated per-request `threshold` in `(0, 1)`—while UI risk badges use separate demonstration thresholds `LOW < 0.30`, `MEDIUM [0.30, 0.70)`, `HIGH >= 0.70`.)*

### Validation-Set Threshold Selection (5-Fold Stratified CV on `X_train` Only — No Test Leakage)
Evaluating `5`-fold Stratified CV exclusively on the `226,980`-row training split (`378` frauds) avoids peeking at `X_test`:
- **Logistic Regression (`class_weight='balanced'`):** `OOF AP = 0.7366`, `OOF ROC = 0.9804`. At `0.50`, `Prec = 5.98%`, `Rec = 91.80%`, `F1 = 11.23%` (`5,456` OOF FPs). OOF Best-F1 threshold `0.95` yields `Prec = 39.93%`, `Rec = 86.51%`, `F1 = 54.64%` (`492` OOF FPs).
- **Random Forest (`balanced_subsample`):** `OOF AP = 0.8415`, `OOF ROC = 0.9631`. OOF Best-F1 threshold `0.35` achieves `Prec = 89.80%`, `Rec = 81.48%`, `F1 = 85.44%` (vs `84.60%` @ `0.50`), and OOF Best-F2 favors `0.25`.
- **XGBoost (`scale_pos_weight=599.48`):** `OOF AP = 0.8524`, `OOF ROC = 0.9829`. At `0.50`, `Prec = 90.00%`, `Rec = 83.33%`, `F1 = 86.54%` (`Best-F1` @ `0.60`: `86.94%`).

### Exact Held-Out Test Threshold Sweep (`95` Frauds, `56,651` Legitimate)

| Model | Threshold | `TP` | `FN` | `FP` | Precision | Recall | F1-score |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression** | `0.1` | `89` | `6` | `10,195` | `0.87%` | `93.68%` | `1.72%` |
| **Logistic Regression** | `0.2` | `87` | `8` | `5,128` | `1.67%` | `91.58%` | `3.28%` |
| **Logistic Regression** | `0.3` | `83` | `12` | `3,022` | `2.67%` | `87.37%` | `5.19%` |
| **Logistic Regression** | `0.4` | `83` | `12` | `1,994` | `4.00%` | `87.37%` | `7.64%` |
| **Logistic Regression** *(Default)* | **`0.5`** | `83` | `12` | `1,393` | `5.62%` | `87.37%` | `10.57%` |
| **Random Forest** | `0.1` | `78` | `17` | `46` | `62.90%` | `82.11%` | `71.23%` |
| **Random Forest** | `0.2` | `76` | `19` | `15` | `83.52%` | `80.00%` | `81.72%` |
| **Random Forest** | `0.3` | `72` | `23` | `7` | `91.14%` | `75.79%` | `82.76%` |
| **Random Forest** | `0.4` | `70` | `25` | `5` | `93.33%` | `73.68%` | `82.35%` |
| **Random Forest** *(Default)* | **`0.5`** | `69` | `26` | `4` | `94.52%` | `72.63%` | `82.14%` |
| **XGBoost** | `0.1` | `77` | `18` | `21` | `78.57%` | `81.05%` | `79.79%` |
| **XGBoost** | `0.2` | `75` | `20` | `9` | `89.29%` | `78.95%` | `83.80%` |
| **XGBoost** | `0.3` | `75` | `20` | `8` | `90.36%` | `78.95%` | `84.27%` |
| **XGBoost** | `0.4` | `75` | `20` | `8` | `90.36%` | `78.95%` | `84.27%` |
| **XGBoost** *(Default)* | **`0.5`** | `74` | `21` | `7` | `91.36%` | `77.89%` | `84.09%` |

**Takeaway:** Lowering Random Forest's threshold from `0.5 -> 0.2` substantially improves recall (`72.63% -> 80.00%`, cutting FN `26 -> 19`) while preserving strong precision (`83.52%`). In contrast, lowering Logistic Regression from `0.5 -> 0.3` more than doubles false positives (`1,393 -> 3,022`) with zero gain in recall (`83` TP unchanged).

---

## 8. Technical Interview Questions & Answers (32 Q&As)

1. **Why did you implement Logistic Regression, Random Forest, and XGBoost instead of just one model?**
   They span linear interpretability (`LogisticRegression`), parallel bagging trees (`RandomForestClassifier`), and sequential gradient-boosted trees (`XGBClassifier`). Comparing them exposes linear vs. non-linear capability and high-recall vs. high-precision trade-offs on severe imbalance.
   *Follow-up:* Would a deep neural network help here? With only `378` training frauds and pre-extracted PCA tabular features, boosted trees outperform unregularized neural nets and require far less tuning.

2. **Why is accuracy insufficient for credit card fraud detection?**
   With `0.1727%` raw prevalence (`0.1674%` on the deduplicated test split, `95/56,746`), predicting `0` for every transaction achieves `99.83%` accuracy while missing `100%` of fraud (`Recall = 0`).

3. **What is class imbalance and what numerical imbalance exists in FraudShield?**
   Class imbalance occurs when one class dominates sample frequency. FraudShield's raw dataset has `284,315` legitimate vs. `492` fraudulent transactions (`577.88:1`), leaving `378` training frauds out of `226,980` rows after deduplication and splitting.

4. **What is PCA (Principal Component Analysis)?**
   PCA is an unsupervised orthogonal linear transformation projecting correlated original features onto uncorrelated principal component axes ordered by explained variance.

5. **Why are `V1`–`V28` anonymized PCA features and why shouldn't we name them?**
   Original cardholder/transaction fields contain PII and proprietary risk logic, so PCA protects privacy. Since original columns and eigenvectors are undisclosed, labeling `V14` as a real banking feature would be fabricated guesswork.

6. **Why does FraudShield scale only `Time` and `Amount`, passing `V1`–`V28` through unscaled?**
   `V1`–`V28` are already PCA-transformed components on comparable magnitudes centered near zero, whereas raw `Time` (`0–172,792 s`) and `Amount` (`$0–$25,691.16`) have drastically larger ranges that destabilize gradient/L-BFGS optimization in Logistic Regression.

7. **Tree models are invariant to monotonic scaling—why still keep `StandardScaler` inside the Random Forest and XGBoost pipelines?**
   Having a unified `ColumnTransformer` schema ensures identical input validation, consistent feature ordering (`Time, Amount, V1..V28`), and comparable pipeline architecture across all three models without harming tree splits.

8. **How does Logistic Regression compute a prediction mathematically?**
   It computes linear score $z = \mathbf{w}^T \mathbf{x} + b$ (with $b = -3.783199$ in our artifact) and squashes $z$ via sigmoid $\sigma(z) = 1/(1 + e^{-z})$ to produce a probability in $(0, 1)$, comparing it against threshold `0.5`.

9. **How does `class_weight="balanced"` affect Logistic Regression?**
   It multiplies fraud sample gradient contributions by $\approx 300.24$ and legitimate ones by $\approx 0.5008$, shifting the intercept and hyperplane to prioritize fraud recall (`87.37%`) at the expense of `1,393` false positives (`5.62%` precision).

10. **How does Random Forest train differently from a single Decision Tree?**
    It trains `150` trees on independent bootstrap samples (`bootstrap=True`) and considers only $\sqrt{30} \approx 5$ random features at each split (`max_features="sqrt"`), reducing high single-tree variance via averaging.

11. **What is the difference between `class_weight="balanced"` and `"balanced_subsample"`?**
    `"balanced"` computes weights once over `y_train`; `"balanced_subsample"` (used in our Random Forest) recomputes class weights separately inside each tree's bootstrap sample.

12. **How does XGBoost work and what are gradients and Hessians?**
    XGBoost builds trees sequentially so each tree fits pseudo-residuals weighted by second-order derivatives of the log-loss: the gradient $g_i = \hat{p}_i - y_i$ directs step sign/magnitude, and the Hessian $h_i = \hat{p}_i(1 - \hat{p}_i)$ scales curvature/leaf step size (`gain` and optimal leaf weight $-G/(H + \lambda)$).

13. **What role does `scale_pos_weight = 599.4762` play in XGBoost?**
    Computed from training counts (`226,602 / 378`), it scales positive (`Class=1`) gradients and Hessians by ~599x during training so minority fraud misclassifications dominate tree split selection.

14. **How did `XGBoost` and `Random Forest` show overfitting on FraudShield?**
    Both achieved `100.00%` recall (`0` FN) on all `378` training frauds (`F1 = 0.9960` XGB, `0.9793` RF), while test recall dropped to `77.89%` (XGB, `21` FN) and `72.63%` (RF, `26` FN).
    *Follow-up:* How would you mitigate this? Use stricter regularization (`min_child_weight`, higher `min_samples_leaf`, shallower `max_depth`), early stopping on a validation fold, or hyperparameter CV tuning.

15. **What is regularization in Logistic Regression vs XGBoost?**
    In Logistic Regression, `C=1.0` applies an L2 penalty $\frac{1}{2C}\|\mathbf{w}\|_2^2$ shrinking large weights. In XGBoost, `reg_lambda` (`1` default) shrinks leaf weights, `gamma` sets minimum split loss gain, and `max_depth=6` / `subsample=0.8` / `colsample_bytree=0.8` constrain tree complexity.

16. **Explain the Precision-Recall trade-off in FraudShield.**
    Logistic Regression achieves `87.37%` recall with `5.62%` precision (`1,393` false alerts), whereas Random Forest achieves `94.52%` precision (`4` false alerts) with `72.63%` recall. Catching marginal frauds forces the boundary into denser legitimate regions, reducing precision.

17. **Why did XGBoost have higher ROC-AUC (`0.9783`) and Average Precision (`0.8290`) than Logistic Regression (`0.9658` / `0.6719`)?**
    Although Logistic Regression recalls `9` more cases at `0.5`, its linear boundary assigns high weighted scores to thousands of legitimate transactions (`1,393` FPs at `0.5`, `3,022` at `0.3`), crashing precision along the PR curve, while XGBoost keeps top fraud scores cleaner (`7` FPs).

18. **Why is Average Precision / PR-AUC preferred over ROC-AUC on fraud datasets?**
    ROC-AUC uses $FPR = FP / (FP + TN)$, where `56,651` True Negatives dilute large false-positive swings (`FP = 1,393` is only `2.46%` FPR). Average Precision (`average_precision_score`, saved under key `pr_auc`) tracks $Precision = TP / (TP + FP)$, immediately reflecting whether alerts are real frauds or false alarms. (Note: scikit-learn's `average_precision_score` uses step-wise precision sums without linear interpolation, unlike trapezoidal `auc(recall, precision)`.)

19. **What is a False Negative in fraud detection and why does FraudShield see ~12–27% FN on random sample clicks?**
    An FN is a fraudulent transaction predicted as `0`. Because `samples.py` serves only unseen held-out test frauds (`95` samples) rather than training rows, models miss `12/95` (`12.6%` LR), `21/95` (`22.1%` XGB), and `26/95` (`27.4%` RF) at threshold `0.5`.

20. **How do you reduce False Negatives without ruining Precision?**
    1) Tune threshold per model using precision-recall targets (e.g., RF `0.2` boosts recall `72.6% -> 80.0%` at `83.5%` precision); 2) apply Stratified K-Fold CV + probability calibration (`CalibratedClassifierCV`); 3) regularize trees to stop memorizing training noise; 4) add domain velocity/behavioral signals in real banking data.

21. **Wait—does lowering the threshold below `0.5` always improve performance?**
    No! In Logistic Regression here, lowering threshold from `0.5` to `0.3` captures **zero** extra frauds (`83` TP unchanged) while inflating false alarms from `1,393` to `3,022`.

22. **Does probability `0.85` from weighted XGBoost mean an 85% real-world chance of fraud?**
    No. Training with `scale_pos_weight = 599.48` shifts predicted log-odds upward as if fraud were ~50% prevalent instead of `0.17%`. Without Platt scaling or isotonic calibration, outputs represent rankable risk scores rather than true empirical probabilities.

23. **How does FraudShield prevent data leakage in preprocessing?**
    1) Deduplicating `1,081` exact duplicates before splitting so identical rows don't sit in both train and test; 2) fitting `StandardScaler` exclusively inside `Pipeline.fit(X_train, y_train)`; 3) stripping `Class` from all inference payloads; 4) keeping `X_test` untouched (`56,746` rows) during imbalance weighting.

24. **Why remove duplicates *before* `train_test_split`?**
    If duplicates exist across train and test, models effectively memorize test rows during training (`19` duplicate frauds existed in `creditcard.csv`), causing falsely optimistic evaluation scores.

25. **Why use stratified splitting instead of random splitting?**
    With only `473` unique frauds, purely random 80/20 splitting could alter fraud count across splits randomly; `stratify=y` guarantees `80%` train (`378`) and `20%` test (`95`) preserve identical class proportions.

26. **Why does FraudShield serialize the entire `Pipeline` with Joblib rather than just the classifier?**
    Saving `Pipeline(preprocessor, classifier)` couples exact fitted `StandardScaler` means/stds (`94900.22`, `88.39`) and column ordering directly with classifier weights, preventing training-serving skew.

27. **Why does `ModelRegistry` cache loaded models once at FastAPI startup instead of loading `.joblib` per request?**
    Random Forest (`3.70 MiB`) and XGBoost (`0.51 MiB`) deserialization on every HTTP request would add heavy I/O and CPU overhead under batch loads; loading once at startup keeps warm inference down to milliseconds (`~8–59 ms` single row, `~0.03–0.12 s` for `56,746` batch rows in local testing).

28. **How does `ModelRegistry` handle a missing or corrupted `.joblib` file?**
    In `registry.py`, each subdirectory is loaded inside `try/except`; invalid or missing bundles are excluded from `_models` and recorded in `load_errors`, ensuring `GET /models` only exposes verifiable models and requests targeting broken models return `503`.

29. **How does FraudShield defend CSV uploads against security and schema errors?**
    1) Rejects files `> 5 MB` and batches `> 10,000` rows; 2) validates all `30` required numeric columns and rejects `NaN`/`+/-inf`/booleans with row/column errors; 3) neutralizes CSV formula injection (`=`, `+`, `-`, `@`) on export (`sanitizeCsvCell`); 4) sanitizes batch filenames with `path.basename`.

30. **Why is FastAPI kept behind Express rather than exposed directly to React?**
    Keeping FastAPI internal allows Express to handle public CORS allowlisting, per-IP rate limiting, duplicate submission guards (`X-Submission-Id`), request body size caps (`6 mb`), internal shared-secret auth (`X-Internal-Api-Key`), and MongoDB history persistence uniformly.

31. **What happens if MongoDB is unavailable during single or batch prediction?**
    Predictions still succeed (`HTTP 200`): `predictionService.js` checks `getDatabaseStatus().status === 'connected'` and gracefully returns `persisted: false` rather than failing live fraud scoring or returning fake history.

32. **Feature `Amount` has rank #1 (`+1.566`) in Logistic Regression coefficients—does that mean high `Amount` causes fraud?**
    No. In FraudShield, coefficients and split importances measure model reliance / statistical association (`causality_note` in `feature_importance.py`), not causal proof—and fraud median amount (`$9.25`) is actually lower than legitimate median (`$22.00`), while Logistic Regression weights standardized `Amount` positively alongside negative `V`-shifts.

---

## 9. Project Architecture & ML Integration

```text
React SPA (Vercel)  ──HTTPS──▶  Express API Gateway (Render)  ──HTTP + X-Internal-Api-Key──▶  FastAPI ML Service (Render)
      │                                     │                                                          │
      │ ModelContext / UI Forms             │ Rate Limit, Validation, History                          │ ModelRegistry Singleton
      ▼                                     ▼                                                          ▼
GET /api/models                       MongoDB Atlas (Mongoose)                                 ml-service/app/artifacts/
POST /api/predictions/single           - Prediction & BatchUpload                               - logistic_regression/
POST /api/predictions/batch            - Non-PII summaries only                                 - random_forest/
GET /api/analytics/*                                                                            - xgboost/
```

### Step-by-Step Execution Flow
1. **Model Discovery & Selection (`ModelContext.jsx`, `ModelSelector.jsx`):**
   - React calls `GET /api/models` through `apiClient` (`client/src/services/modelService.js`).
   - Express calls FastAPI `GET /models`, returning only loadable models from `ModelRegistry` (`totalModels`, `models`, `loadErrors`).
   - Selecting a model persists `selectedModel` in React Context + `localStorage` (`fraudshield_selected_model`), fetches `GET /api/models/:modelName/metrics`, and passes `model_name` in all predictions.
2. **Express Validation & Proxy (`predictionController.js`, `predictionService.js`, `mlService.js`):**
   - Requests pass CORS allowlist validation (`server/src/config/env.js`), rate limiters, duplicate-submission check (`X-Submission-Id`), and `validateSingleTransactionPayload` / `parseAndValidateCsvText` (stripping `Class`, enforcing finite numbers for `Time`, `V1`–`V28`, `Amount`).
   - Express forwards validated payloads over Axios (`mlService.js`) with optional `X-Internal-Api-Key` (`ML_SERVICE_TIMEOUT_MS = 60000`, `ML_SERVICE_BATCH_TIMEOUT_MS = 90000`).
3. **FastAPI Preprocessing, Probability & Classification (`main.py`, `predictor.py`):**
   - Pydantic `SinglePredictRequest` / `BatchPredictRequest` verify finite floats and valid `model_name` regex (`^[a-z0-9_]{1,64}$`) plus optional `threshold` strictly in `(0, 1)`.
   - `predict_single` / `predict_batch` retrieve the cached `LoadedModelBundle` from `ModelRegistry`, build an ordered DataFrame (`Time, V1..V28, Amount`), compute `proba = bundle.pipeline.predict_proba(df)[:, 1]`, resolve `active_threshold = resolve_decision_threshold(...)` (default `0.5`), apply `prediction = int(proba >= active_threshold)`, and assign UI tier (`classify_risk_level`: `LOW < 0.3`, `MEDIUM [0.3, 0.7)`, `HIGH >= 0.7`).
4. **MongoDB Metadata Storage (`Prediction.js`, `BatchUpload.js`):**
   - Only when Mongoose `readyState === 1` (`connected`), Express saves non-PII metadata:
     - Single prediction: `modelName`, `prediction`, `isFraud`, `fraudProbability`, `riskLevel`, `sourceType: 'single'`, `predictedAt`, and `transactionSummary: { Time, Amount }` (**omitting raw `V1`–`V28`**).
     - Batch upload: `BatchUpload` (`fileName`, `fileSizeBytes`, `rowCount`, `modelName`, `status`, `fraudCount`, `legitimateCount`) plus summary `Prediction` record.
5. **Frontend Rendering (`SinglePredictionResult.jsx`, `BatchPredictionResults.jsx`):**
   - Displays binary class (`Legitimate` / `Fraudulent`), fraud probability bar, categorical risk badge (`LOW` / `MEDIUM` / `HIGH`), active model ID, DB persistence status badge (`Saved to History` vs `History DB Offline`), and formula-safe CSV export.

---

## 10. Important Limitations

1. **Educational & Research Demonstration Only:** FraudShield is not a production banking fraud-prevention engine or regulatory scoring system. Risk tiers (`0.3`, `0.7`) and binary threshold `0.5` are illustrative defaults.
2. **Anonymized Features Cannot Explain Business Root Causes:** `V1`–`V28` are opaque PCA directions; model explanations (`V14`, `V10`, `V4`) cannot be traced back to cardholder or merchant actions, and SHAP per-prediction attribution is marked `available: false` (future work).
3. **Static Historical Dataset:** The Kaggle data spans only two days of European card transactions from September 2013 (`284,807` rows). Real banking traffic exhibits continuous **concept drift**, seasonal spikes, adversarial adaptation, and velocity/graph features missing here.
4. **Held-Out Scores Do Not Guarantee Real-World Generalization:** Even `XGBoost` (`AP [key pr_auc] = 0.8290`, `ROC-AUC = 0.9783`) misses `21/95` unseen frauds (`22.11%` FNR) at threshold `0.5` and overfits training frauds (`100%` train recall). Predictions are uncalibrated class-weighted scores and are never guaranteed correct.
5. **Deployment Environment Caveats:** Raw `creditcard.csv` (`143.84 MiB` / `150.83 MB`) and generated outputs under `ml-service/app/artifacts/` (`4.47 MiB` total across `.joblib` pipelines [`4.21 MiB`], JSON metrics, and PNG plots, except `.gitkeep`) are excluded from Git via `.gitignore`; hosted FastAPI instances require disk provisioning or `ARTIFACTS_BUNDLE_URL`, and live MongoDB persistence requires an active Atlas cluster URI.

---

## 11. Final Revision Sheet (Quick Interview Prep)

### A. One-Page Metric Formula Sheet
- **Accuracy** $= \frac{TP + TN}{TP + TN + FP + FN}$ *(Misleading on `0.17%` fraud data)*
- **Precision** $= \frac{TP}{TP + FP}$ *(Alert reliability)*
- **Recall (TPR)** $= \frac{TP}{TP + FN}$ *(Fraud catch rate)*
- **Specificity (TNR)** $= \frac{TN}{TN + FP}$ *(Legitimate approval rate)*
- **F1-score** $= \frac{2 \cdot \text{Precision} \cdot \text{Recall}}{\text{Precision} + \text{Recall}}$ *(Harmonic balance)*
- **FPR** $= \frac{FP}{FP + TN} = 1 - \text{Specificity}$ | **FNR** $= \frac{FN}{FN + TP} = 1 - \text{Recall}$
- **ROC-AUC:** Area under TPR vs. FPR across thresholds | **AP (`average_precision_score`, key `pr_auc`):** Primary imbalanced metric (`sum(R_n - R_{n-1}) * P_n`, distinct from trapezoidal `auc(R, P)`).

### B. One-Page Held-Out Comparison Sheet (`n = 56,746`, `95` Frauds, `prevalence = 0.1674%`, `thr = 0.5`)

| Model | Strategy | Prec | Recall | F1 | ROC-AUC | AP (`pr_auc`) | `FP` | `FN` |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Logistic Regression** | `class_weight='balanced'` | `5.62%` | **`87.37%`** | `10.57%` | `0.9658` | `0.6719` | `1,393` | **`12`** |
| **Random Forest** | `class_weight='balanced_subsample'` | **`94.52%`** | `72.63%` | `82.14%` | `0.9513` | `0.8155` | **`4`** | `26` |
| **XGBoost** | `scale_pos_weight=599.4762` | `91.36%` | `77.89%` | **`84.09%`** | **`0.9783`** | **`0.8290`** | `7` | `21` |

### C. Model-Wise Advantages & Disadvantages
- **Logistic Regression:** (+) Fastest train/inference (`0.5233s`), highest recall (`87.37%`), exact linear log-odds interpretability (`intercept=-3.7832`). (-) Linear boundary only, severe false-positive load (`1,393` FP, `5.62%` precision).
- **Random Forest:** (+) Highest precision (`94.52%`), minimal false alarms (`4` FP), captures non-linear interactions. (-) Lowest default recall (`72.63%`), train overfitting (`100%` -> `72.63%`), slowest training (`18.8971s`) & largest binary (`3.70 MiB`).
- **XGBoost:** (+) Best F1 (`84.09%`), ROC-AUC (`0.9783`), AP (`0.8290`), fast histogram training (`2.7510s`), compact (`0.51 MiB`). (-) Train memorization (`100%` -> `77.89%`), `scale_pos_weight` skews raw score calibration.

### D. Essential ML Terminology
- **Stratified Split:** Preserves minority class ratio in both train and test partitions.
- **Data Leakage:** Any leakage of test statistics (scaler means/stds, duplicates, target `Class`, SMOTE) into training.
- **Bagging vs. Boosting:** Parallel variance-reducing ensembles (`Random Forest`) vs. sequential bias-and-error reducing gradient ensembles (`XGBoost`).
- **Bootstrap Sampling:** Drawing random training subsets with replacement per tree.
- **Second-Order Approximation (Gradient & Hessian):** Taylor expansion used by XGBoost to compute optimal split gain and regularized leaf weights.
- **Imbalance Ratio:** Majority count / Minority count (`577.88:1` raw; `598.84:1` deduplicated; `596.33:1` test split).

### E. Top 10 Interview Answers to Memorize
1. **Imbalance handling:** Cost-sensitive weighting (`balanced`, `balanced_subsample`, `scale_pos_weight=599.4762`) strictly inside training—zero resampling on test split.
2. **No leakage guarantees:** Removed `1,081` duplicates before `train_test_split`, wrapped `StandardScaler(["Time","Amount"])` inside `sklearn Pipeline` fitted on `X_train` only, stripped `Class` at React, Express, FastAPI, and validator layers.
3. **Primary metric:** Average Precision (`average_precision_score`, saved under key `pr_auc`), because `56,651` True Negatives make Accuracy (`99.83%` trivial) and ROC-AUC overly forgiving of massive false positives.
4. **Why Logistic Regression has `5.62%` precision:** `balanced` weights upweight frauds ~599x in a linear hyperplane (`83` TP vs `1,393` FP).
5. **Best F1 / AP / ROC-AUC balance:** XGBoost (`AP 0.8290` / `495.21x` test baseline `0.001674`, `ROC-AUC 0.9783`, `F1 84.09%`, `74/95` TP, `7` FP).
6. **Best low-friction model:** Random Forest (`94.52%` precision, only `4` FPs; threshold `0.2` boosts recall `72.6% -> 80.0%` at `83.5%` precision).
7. **Why fraud samples miss ~12–27% of the time:** `samples.py` draws strictly from unseen held-out test frauds (`95`), some of which (`fraud_pool sample_index=4`, `test_row_index=4480`, `raw_index=249239`) sit inside normal PCA ranges (`V14 = +0.985`).
8. **Training vs. inference parity:** Saving the full `Pipeline` with Joblib ensures inference reuses training-fitted scaler parameters (`Time mean=94900.22`, `Amount mean=88.39`).
9. **Production security:** FastAPI stays private behind Express; Express enforces CORS, rate limits, CSV cell neutralization, input validation, and internal API key auth; MongoDB stores only non-PII summaries.
10. **Honest limitations:** Static 2013 Kaggle PCA data without real-world bank drift, calibration limits from `scale_pos_weight`, and non-universal demonstration risk thresholds.

### F. 2-Minute Spoken Interview Walkthrough Script
> *"In FraudShield, I built a decoupled three-tier credit card fraud detection system using React, Node/Express, MongoDB, and a Python FastAPI ML microservice trained on the Kaggle `creditcardfraud` dataset of `284,807` raw transactions, where only `492` (`0.1727%`) are fraudulent—a `578:1` imbalance ratio.*
>
> *To prevent data leakage, I validated the schema, verified zero missing values, removed `1,081` exact duplicates before splitting (leaving `283,726` deduplicated rows with `473` frauds, `0.1667%`), and ran an 80/20 stratified split yielding `226,980` training rows (`378` frauds) and `56,746` held-out test rows (`95` frauds, `0.1674%` test baseline). Because `V1`–`V28` are already anonymized PCA components, our `ColumnTransformer` applies `StandardScaler` exclusively to `Time` and `Amount` inside a scikit-learn `Pipeline`, fitted strictly on training data so scaling parameters are identical at inference.*
>
> *Instead of trusting accuracy—which would be `99.83%` even if a model missed every fraud—I trained three distinct architectures with cost-sensitive class weighting: balanced Logistic Regression, balanced-subsample Random Forest, and XGBoost with `scale_pos_weight=599.48`. Because class weighting emits uncalibrated scores rather than true empirical probabilities, evaluating across metrics beyond default `0.5` accuracy is essential. On the `56,746`-row test split at threshold `0.5`, Logistic Regression achieved the highest recall at `87.37%` (`83/95` caught) but only `5.62%` precision (`1,393` false alerts); Random Forest achieved the highest precision at `94.52%` (`4` false alerts) with `72.63%` recall; and XGBoost gave the strongest F1 and ranking metrics (`Average Precision = 0.8290`—nearly `495x` the `0.001674` test baseline—`ROC-AUC = 0.9783`, `F1 = 84.09%`, `74/95` caught with `7` false alerts).*
>
> *At runtime, Express sits in front of FastAPI handling CORS, rate limits, duplicate-submission prevention, schema validation stripping `Class`, and non-PII MongoDB history persistence, while FastAPI loads the cached Joblib pipelines once at startup to return model scores and configurable demonstration risk tiers in milliseconds."*
