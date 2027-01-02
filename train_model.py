"""Train and honestly evaluate the asteroid PHA-label classifier.

The target is NASA's Potentially Hazardous Asteroid (PHA) label. This model
approximates that label from close-approach measurements; it does not
predict impact, collision, or future danger.

Evaluation protocol (the point of this script):
  * Repeated stratified group K-fold cross-validation, grouped by asteroid
    id, so the same asteroid can never appear in both train and test folds
    (174 of 1,613 asteroids approach more than once in the year of data).
  * Four contenders on identical folds: all-safe baseline, an official-rule
    proxy, logistic regression, and the RandomForest that ships.
  * Metrics reported as mean +/- sd across folds with pooled counts:
    recall, precision, F1, balanced accuracy, PR-AUC, accuracy, Brier.
  * Calibration checked on out-of-fold probabilities (reliability bins +
    Brier), including a sigmoid-calibrated forest for comparison.
  * Threshold analysis on out-of-fold probabilities.

The shipped model is a RandomForest trained on all rows (the browser export
needs a plain forest); its quoted performance comes from cross-validation,
not from the training data. Provenance is written to model_metrics.json.
"""

import json
from pathlib import Path
import platform

import joblib
import matplotlib
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import sklearn
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    ConfusionMatrixDisplay,
    accuracy_score,
    average_precision_score,
    balanced_accuracy_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "asteroids.csv"
MODEL_PATH = BASE_DIR / "model.joblib"
METRICS_PATH = BASE_DIR / "model_metrics.json"
PLOT_PATH = BASE_DIR / "evaluation_plots.png"

NUMERIC_FEATURES = [
    "estimated_diameter_min_m",
    "estimated_diameter_max_m",
    "relative_velocity_kmh",
    "miss_distance_km",
]
FEATURE_COLS = [
    "estimated_diameter_avg_m",
    "relative_velocity_kmh",
    "miss_distance_km",
]
TARGET_COL = "is_potentially_hazardous_asteroid"
SEED = 42
AU_KM = 149_597_870.7
# NASA's official PHA definition: absolute magnitude H <= 22 AND Earth
# minimum orbit intersection distance (MOID) <= 0.05 AU. NeoWs feed does
# not expose MOID, so the rule contender substitutes this approach's miss
# distance for MOID -- a proxy, labelled as such everywhere it is reported.
PHA_H_MAX = 22.0
PHA_MOID_MAX_KM = 0.05 * AU_KM


def load_and_clean_data(csv_path: Path) -> pd.DataFrame:
    """Load raw CSV data and remove invalid, missing, or duplicate records."""
    df = pd.read_csv(csv_path, dtype={"id": str})
    initial_rows = len(df)
    for col in NUMERIC_FEATURES + ["absolute_magnitude_h"]:
        if col not in df.columns:
            df[col] = np.nan
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.dropna(subset=NUMERIC_FEATURES + [TARGET_COL])
    df = df.drop_duplicates(subset=["id", "close_approach_date"]).copy()
    df[TARGET_COL] = df[TARGET_COL].astype(int)
    df["estimated_diameter_avg_m"] = (
        df["estimated_diameter_min_m"] + df["estimated_diameter_max_m"]
    ) / 2.0
    for col in FEATURE_COLS:
        df = df[df[col] >= 0]
    print(f"Loaded {initial_rows} rows -> {len(df)} clean rows after preprocessing.")
    return df.reset_index(drop=True)


def make_forest() -> RandomForestClassifier:
    return RandomForestClassifier(
        n_estimators=100, random_state=SEED, class_weight="balanced", n_jobs=-1
    )


def rule_proxy_scores(df: pd.DataFrame) -> np.ndarray:
    """Official-rule proxy score in [0, 1]: 1.0 iff H<=22 and miss<=0.05 AU.

    Rows without H (older snapshots) score 0. A continuous score for PR-AUC
    would invent ranking the rule does not have, so the score stays binary.
    """
    h_ok = df["absolute_magnitude_h"].fillna(99) <= PHA_H_MAX
    miss_ok = df["miss_distance_km"] <= PHA_MOID_MAX_KM
    return (h_ok & miss_ok).astype(float).to_numpy()


def fold_metrics(y_true, y_score, threshold=0.5) -> dict:
    y_pred = (y_score >= threshold).astype(int)
    return {
        "accuracy": accuracy_score(y_true, y_pred),
        "balanced_accuracy": balanced_accuracy_score(y_true, y_pred),
        "recall": recall_score(y_true, y_pred, zero_division=0),
        "precision": precision_score(y_true, y_pred, zero_division=0),
        "f1": f1_score(y_true, y_pred, zero_division=0),
        "pr_auc": average_precision_score(y_true, y_score)
        if len(np.unique(y_true)) == 2 else float("nan"),
        "brier": brier_score_loss(y_true, np.clip(y_score, 0, 1)),
    }


def summarise(folds: list[dict]) -> dict:
    return {
        key: {"mean": float(np.mean([f[key] for f in folds])),
              "sd": float(np.std([f[key] for f in folds]))}
        for key in folds[0]
    }


def cross_validate(df: pd.DataFrame, n_splits=5, n_repeats=4) -> dict:
    """Repeated stratified group CV for all contenders on identical folds."""
    X = df[FEATURE_COLS].to_numpy(dtype=float)
    y = df[TARGET_COL].to_numpy(dtype=int)
    groups = df["id"].to_numpy()
    contenders = ["all_safe", "rule_proxy", "logistic", "random_forest",
                  "random_forest_calibrated"]
    per_fold = {name: [] for name in contenders}
    oof = {name: np.full(len(df), np.nan) for name in contenders}

    for repeat in range(n_repeats):
        splitter = StratifiedGroupKFold(
            n_splits=n_splits, shuffle=True, random_state=SEED + repeat
        )
        for train_idx, test_idx in splitter.split(X, y, groups):
            assert not set(groups[train_idx]) & set(groups[test_idx]), \
                "asteroid id leaked across folds"
            scores = {}
            scores["all_safe"] = np.zeros(len(test_idx))
            scores["rule_proxy"] = rule_proxy_scores(df.iloc[test_idx])
            logreg = make_pipeline(
                StandardScaler(),
                LogisticRegression(class_weight="balanced", max_iter=1000),
            ).fit(X[train_idx], y[train_idx])
            scores["logistic"] = logreg.predict_proba(X[test_idx])[:, 1]
            forest = make_forest().fit(X[train_idx], y[train_idx])
            scores["random_forest"] = forest.predict_proba(X[test_idx])[:, 1]
            calibrated = CalibratedClassifierCV(make_forest(), method="sigmoid", cv=3)
            calibrated.fit(X[train_idx], y[train_idx])
            scores["random_forest_calibrated"] = \
                calibrated.predict_proba(X[test_idx])[:, 1]
            for name in contenders:
                per_fold[name].append(fold_metrics(y[test_idx], scores[name]))
                if repeat == 0:
                    oof[name][test_idx] = scores[name]

    return {
        "n_splits": n_splits,
        "n_repeats": n_repeats,
        "grouped_by": "asteroid id",
        "contenders": {name: summarise(per_fold[name]) for name in contenders},
        "_oof": oof,
    }


def reliability_bins(y_true, y_score, n_bins=10) -> list[dict]:
    bins = []
    edges = np.linspace(0, 1, n_bins + 1)
    for lo, hi in zip(edges[:-1], edges[1:]):
        mask = (y_score >= lo) & (y_score < hi if hi < 1 else y_score <= hi)
        if mask.sum() == 0:
            continue
        bins.append({
            "bin": [float(lo), float(hi)],
            "count": int(mask.sum()),
            "mean_score": float(y_score[mask].mean()),
            "observed_rate": float(y_true[mask].mean()),
        })
    return bins


def threshold_table(y_true, y_score, thresholds=(0.3, 0.4, 0.5, 0.6)) -> list[dict]:
    rows = []
    for t in thresholds:
        m = fold_metrics(y_true, y_score, threshold=t)
        cm = confusion_matrix(y_true, (y_score >= t).astype(int), labels=[0, 1])
        rows.append({"threshold": t, "recall": m["recall"],
                     "precision": m["precision"], "f1": m["f1"],
                     "confusion_matrix": cm.tolist()})
    return rows


def save_evaluation_plots(y_true, y_score, feature_names, importances, output_path):
    fig, axes = plt.subplots(1, 3, figsize=(16, 4.5))
    ConfusionMatrixDisplay.from_predictions(
        y_true, (y_score >= 0.5).astype(int), labels=[0, 1],
        display_labels=["Safe label (0)", "PHA label (1)"],
        cmap="Blues", ax=axes[0], colorbar=False)
    axes[0].set_title("Confusion Matrix (out-of-fold CV)")
    labels = {"estimated_diameter_avg_m": "Avg Diameter (m)",
              "relative_velocity_kmh": "Velocity (km/h)",
              "miss_distance_km": "Miss Distance (km)"}
    pd.Series(importances, index=[labels.get(n, n) for n in feature_names]) \
        .sort_values().plot(kind="barh", color="#2b6cb0", ax=axes[1])
    axes[1].set_title("Random Forest Feature Importance")
    bins = reliability_bins(y_true, y_score)
    axes[2].plot([0, 1], [0, 1], "--", color="grey", label="perfect")
    axes[2].plot([b["mean_score"] for b in bins],
                 [b["observed_rate"] for b in bins], "o-", color="#2b6cb0")
    axes[2].set_xlabel("Mean model score")
    axes[2].set_ylabel("Observed PHA rate")
    axes[2].set_title("Calibration (out-of-fold)")
    axes[2].legend()
    plt.tight_layout(w_pad=3.0)
    plt.savefig(output_path, dpi=150)
    plt.close(fig)


def main() -> None:
    if not DATA_PATH.exists():
        raise SystemExit(f"Dataset not found at {DATA_PATH}. Run 'python fetch_data.py' first.")
    df = load_and_clean_data(DATA_PATH)
    y = df[TARGET_COL].to_numpy(dtype=int)
    print(f"\nRows {len(df)} | PHA {int(y.sum())} | safe {int((y == 0).sum())} | "
          f"unique asteroids {df['id'].nunique()} | "
          f"{df['close_approach_date'].min()} to {df['close_approach_date'].max()}")

    cv = cross_validate(df)
    oof = cv.pop("_oof")
    print(f"\nRepeated stratified group CV ({cv['n_splits']} folds x "
          f"{cv['n_repeats']} repeats, grouped by asteroid id), mean +/- sd:")
    for name, metrics in cv["contenders"].items():
        print(f"  {name:28s} recall {metrics['recall']['mean']:.3f}+/-{metrics['recall']['sd']:.3f} "
              f"precision {metrics['precision']['mean']:.3f}+/-{metrics['precision']['sd']:.3f} "
              f"F1 {metrics['f1']['mean']:.3f} bal-acc {metrics['balanced_accuracy']['mean']:.3f} "
              f"PR-AUC {metrics['pr_auc']['mean']:.3f} acc {metrics['accuracy']['mean']:.3f} "
              f"Brier {metrics['brier']['mean']:.3f}")

    rf_oof = oof["random_forest"]
    cm = confusion_matrix(y, (rf_oof >= 0.5).astype(int), labels=[0, 1])
    print(f"\nRandomForest out-of-fold confusion matrix:\n{cm}")
    thresholds = threshold_table(y, rf_oof)
    for row in thresholds:
        print(f"  threshold {row['threshold']:.1f}: recall {row['recall']:.3f} "
              f"precision {row['precision']:.3f} F1 {row['f1']:.3f} cm {row['confusion_matrix']}")

    model = make_forest().fit(df[FEATURE_COLS].to_numpy(dtype=float), y)
    joblib.dump(model, MODEL_PATH)
    print(f"\nSaved final model (trained on all {len(df)} rows) to {MODEL_PATH}")

    rf = cv["contenders"]["random_forest"]
    metrics_summary = {
        # Legacy keys kept for app.py / web; semantics are now pooled
        # out-of-fold cross-validation, not a single 80/20 split.
        "total_rows": int(len(df)),
        "train_rows": int(len(df)),
        "test_rows": int(len(df)),
        "hazardous_count": int(y.sum()),
        "non_hazardous_count": int((y == 0).sum()),
        "accuracy": float(accuracy_score(y, (rf_oof >= 0.5).astype(int))),
        "hazardous_recall": float(recall_score(y, (rf_oof >= 0.5).astype(int))),
        "hazardous_precision": float(precision_score(y, (rf_oof >= 0.5).astype(int), zero_division=0)),
        "confusion_matrix": cm.tolist(),
        "feature_importances": {
            name: float(s) for name, s in zip(FEATURE_COLS, model.feature_importances_)
        },
        "feature_cols": FEATURE_COLS,
        "evaluation": {
            "protocol": "repeated stratified group K-fold CV, grouped by asteroid id; "
                        "legacy accuracy/recall/precision/confusion_matrix are pooled "
                        "out-of-fold (repeat 1) at threshold 0.5",
            "n_splits": cv["n_splits"],
            "n_repeats": cv["n_repeats"],
            "contenders_mean_sd": cv["contenders"],
            "random_forest_oof": fold_metrics(y, rf_oof),
            "calibration_bins_oof": reliability_bins(y, rf_oof),
            "thresholds_oof": thresholds,
            "rule_proxy_note": "H <= 22 and miss_distance <= 0.05 AU; NeoWs feed "
                               "lacks Earth MOID, so miss distance proxies it",
        },
        "provenance": {
            "source": "NASA NeoWs feed (api.nasa.gov/neo/rest/v1/feed)",
            "fetch_range": [str(df["close_approach_date"].min()),
                            str(df["close_approach_date"].max())],
            "rows": int(len(df)),
            "unique_asteroids": int(df["id"].nunique()),
            "pha_rows": int(y.sum()),
            "features": FEATURE_COLS,
            "target": "is_potentially_hazardous_asteroid (NASA PHA label)",
            "model": "RandomForestClassifier(n_estimators=100, class_weight='balanced')",
            "seed": SEED,
            "python": platform.python_version(),
            "scikit_learn": sklearn.__version__,
            "pandas": pd.__version__,
            "numpy": np.__version__,
        },
    }
    METRICS_PATH.write_text(json.dumps(metrics_summary, indent=2), encoding="utf-8")
    print(f"Saved metrics summary to {METRICS_PATH}")
    save_evaluation_plots(y, rf_oof, FEATURE_COLS, model.feature_importances_, PLOT_PATH)
    print(f"Saved evaluation chart to {PLOT_PATH}")


if __name__ == "__main__":
    main()
