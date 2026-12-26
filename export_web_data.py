"""Export NASA asteroid data and the trained Random Forest into static JSON.

Generates:
  - web/public/asteroids.json: All close approaches from asteroids.csv enriched
    with model predictions and hazard probabilities.
  - web/public/model.json: Exact decision-tree structure from model.joblib plus
    evaluation metrics so the React app runs identical inference in the browser.
"""

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "asteroids.csv"
PLANETARY_DATA_PATH = BASE_DIR / "planetary_asteroids.csv"
MODEL_PATH = BASE_DIR / "model.joblib"
METRICS_PATH = BASE_DIR / "model_metrics.json"
WEB_PUBLIC_DIR = BASE_DIR / "web" / "public"

AU_TO_KM = 149_597_870.7

JPL_BODY_MAP = {
    "Merc": ("mercury", "Mercury"),
    "Venus": ("venus", "Venus"),
    "Mars": ("mars", "Mars"),
    "Juptr": ("jupiter", "Jupiter"),
    "Satrn": ("saturn", "Saturn"),
    "Urnus": ("uranus", "Uranus"),
    "Neptn": ("neptune", "Neptune"),
}

FEATURE_COLS = [
    "estimated_diameter_avg_m",
    "relative_velocity_kmh",
    "miss_distance_km",
]


def export_tree(estimator) -> dict:
    """Convert one fitted sklearn DecisionTreeClassifier into a compact dict."""
    t = estimator.tree_
    feature = t.feature.tolist()
    threshold = [float(x) for x in t.threshold.tolist()]
    left = t.children_left.tolist()
    right = t.children_right.tolist()
    # Normalized class-1 (hazardous) probability at every node.
    values = t.value[:, 0, :]
    totals = np.where(values.sum(axis=1) == 0, 1.0, values.sum(axis=1))
    prob_hazard = [round(float(v), 6) for v in (values[:, 1] / totals)]
    return {
        "feature": feature,
        "threshold": threshold,
        "left": left,
        "right": right,
        "prob_hazard": prob_hazard,
    }


def predict_exported_forest(forest: list[dict], x: list[float]) -> float:
    """Mirror sklearn RandomForestClassifier.predict_proba[:, 1] in pure Python."""
    total = 0.0
    for tree in forest:
        node = 0
        while tree["left"][node] != -1:
            if x[tree["feature"][node]] <= tree["threshold"][node]:
                node = tree["left"][node]
            else:
                node = tree["right"][node]
        total += tree["prob_hazard"][node]
    return total / len(forest)


def main() -> None:
    WEB_PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

    df = pd.read_csv(DATA_PATH)
    df["estimated_diameter_avg_m"] = (
        df["estimated_diameter_min_m"] + df["estimated_diameter_max_m"]
    ) / 2.0

    model = joblib.load(MODEL_PATH)
    metrics = json.loads(METRICS_PATH.read_text(encoding="utf-8"))

    X = df[FEATURE_COLS]
    preds = model.predict(X)
    probas = model.predict_proba(X)[:, 1]

    forest = [export_tree(est) for est in model.estimators_]

    # Verify exported trees match scikit-learn predictions closely.
    max_diff = 0.0
    for idx, row in enumerate(X.to_numpy(dtype=float)):
        exported_p = predict_exported_forest(forest, row.tolist())
        max_diff = max(max_diff, abs(exported_p - float(probas[idx])))
    if max_diff > 1e-4:
        raise RuntimeError(f"Exported forest mismatch too large: {max_diff:.6f}")

    asteroids = []
    for idx, row in df.iterrows():
        asteroids.append(
            {
                "id": str(row["id"]),
                "name": str(row["name"]),
                "close_approach_date": str(row["close_approach_date"]),
                "estimated_diameter_min_m": round(float(row["estimated_diameter_min_m"]), 2),
                "estimated_diameter_max_m": round(float(row["estimated_diameter_max_m"]), 2),
                "estimated_diameter_avg_m": round(float(row["estimated_diameter_avg_m"]), 2),
                "relative_velocity_kmh": round(float(row["relative_velocity_kmh"]), 1),
                "miss_distance_km": round(float(row["miss_distance_km"]), 0),
                "is_potentially_hazardous_asteroid": bool(row["is_potentially_hazardous_asteroid"]),
                "model_prediction": int(preds[idx]),
                "hazard_probability": round(float(probas[idx]), 4),
            }
        )

    asteroids_path = WEB_PUBLIC_DIR / "asteroids.json"
    asteroids_path.write_text(json.dumps(asteroids, indent=2), encoding="utf-8")

    model_payload = {
        "feature_cols": FEATURE_COLS,
        "n_estimators": len(forest),
        "metrics": metrics,
        "trees": forest,
    }
    model_path = WEB_PUBLIC_DIR / "model.json"
    model_path.write_text(json.dumps(model_payload), encoding="utf-8")

    print(f"Exported {len(asteroids)} asteroids to {asteroids_path}")
    print(f"Exported {len(forest)} decision trees to {model_path} (max prob diff: {max_diff:.2e})")

    if PLANETARY_DATA_PATH.exists():
        pdf = pd.read_csv(PLANETARY_DATA_PATH)
        planetary_records = []
        for idx, row in pdf.iterrows():
            body_code = str(row["body"]).strip()
            planet_id, planet_name = JPL_BODY_MAP.get(
                body_code, (body_code.lower(), body_code)
            )
            dist_au = float(row["dist_au"])
            h_val = row.get("h_mag")
            planetary_records.append(
                {
                    "id": f"{planet_id}-{idx}",
                    "body": body_code,
                    "planet_id": planet_id,
                    "planet_name": planet_name,
                    "designation": str(row["designation"]).strip(),
                    "approach_date": str(row["approach_date"]).strip(),
                    "dist_au": round(dist_au, 5),
                    "dist_km": round(dist_au * AU_TO_KM, 0),
                    "v_rel_kms": round(float(row["v_rel_kms"]), 2),
                    "h_mag": None if pd.isna(h_val) else round(float(h_val), 2),
                }
            )
        planetary_out = WEB_PUBLIC_DIR / "planetary_asteroids.json"
        planetary_out.write_text(json.dumps(planetary_records, indent=2), encoding="utf-8")
        print(f"Exported {len(planetary_records)} planetary asteroids to {planetary_out}")
    else:
        print(f"Skipped planetary export ({PLANETARY_DATA_PATH.name} not found).")


if __name__ == "__main__":
    main()
