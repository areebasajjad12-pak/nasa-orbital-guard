"""Interactive Streamlit dashboard for the NASA Asteroid Hazard Predictor."""

import json
from pathlib import Path

import joblib
import pandas as pd
import streamlit as st

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "asteroids.csv"
MODEL_PATH = BASE_DIR / "model.joblib"
METRICS_PATH = BASE_DIR / "model_metrics.json"
PLOT_PATH = BASE_DIR / "evaluation_plots.png"

FEATURE_COLS = [
    "estimated_diameter_avg_m",
    "relative_velocity_kmh",
    "miss_distance_km",
]

st.set_page_config(
    page_title="NASA Asteroid Hazard Predictor",
    layout="wide",
    initial_sidebar_state="collapsed",
)

# Minimal dark-mode polish without heavy decoration.
st.markdown(
    """
    <style>
        .block-container {
            max-width: 1120px;
            padding-top: 2.2rem;
            padding-bottom: 3rem;
        }
        .eyebrow {
            color: #7D8AA0;
            font-size: 0.72rem;
            font-weight: 600;
            letter-spacing: 0.12em;
            text-transform: uppercase;
            margin-bottom: 0.35rem;
        }
        .app-title {
            color: #E6EAF2;
            font-size: 2rem;
            font-weight: 600;
            letter-spacing: -0.02em;
            margin: 0 0 0.25rem 0;
            line-height: 1.15;
        }
        .app-subtitle {
            color: #93A0B4;
            font-size: 0.95rem;
            margin-bottom: 1.4rem;
        }
        .panel {
            background-color: #111620;
            border: 1px solid #202838;
            border-radius: 10px;
            padding: 1.35rem 1.4rem;
        }
        .panel-label {
            color: #7D8AA0;
            font-size: 0.72rem;
            font-weight: 600;
            letter-spacing: 0.09em;
            text-transform: uppercase;
            margin-bottom: 0.65rem;
        }
        .verdict-safe {
            color: #34C38F;
            font-size: 1.55rem;
            font-weight: 700;
            letter-spacing: 0.03em;
            margin: 0.1rem 0 0.35rem 0;
        }
        .verdict-hazard {
            color: #E26262;
            font-size: 1.55rem;
            font-weight: 700;
            letter-spacing: 0.03em;
            margin: 0.1rem 0 0.35rem 0;
        }
        .prob-value {
            color: #E6EAF2;
            font-size: 2.2rem;
            font-weight: 600;
            line-height: 1.1;
            margin: 0.25rem 0 0.15rem 0;
        }
        .prob-caption {
            color: #93A0B4;
            font-size: 0.85rem;
            margin-bottom: 1rem;
        }
        .bar-track {
            width: 100%;
            height: 8px;
            background-color: #1D2534;
            border-radius: 999px;
            overflow: hidden;
            margin: 0.35rem 0 0.85rem 0;
        }
        .bar-fill-safe {
            height: 100%;
            background-color: #34C38F;
            border-radius: 999px;
        }
        .bar-fill-hazard {
            height: 100%;
            background-color: #E26262;
            border-radius: 999px;
        }
        .meta-row {
            color: #93A0B4;
            font-size: 0.82rem;
            line-height: 1.6;
            border-top: 1px solid #202838;
            padding-top: 0.8rem;
            margin-top: 0.8rem;
        }
        .kpi-card {
            background-color: #111620;
            border: 1px solid #202838;
            border-radius: 10px;
            padding: 1rem 1.1rem;
        }
        .kpi-title {
            color: #7D8AA0;
            font-size: 0.72rem;
            font-weight: 600;
            letter-spacing: 0.08em;
            text-transform: uppercase;
            margin-bottom: 0.35rem;
        }
        .kpi-value {
            color: #E6EAF2;
            font-size: 1.65rem;
            font-weight: 600;
            line-height: 1.15;
        }
        .kpi-sub {
            color: #7D8AA0;
            font-size: 0.78rem;
            margin-top: 0.2rem;
        }
        .summary-note {
            color: #B4BECE;
            font-size: 0.92rem;
            line-height: 1.6;
            background-color: #111620;
            border: 1px solid #202838;
            border-radius: 10px;
            padding: 1rem 1.2rem;
            margin-top: 1rem;
        }
        .placeholder-text {
            color: #7D8AA0;
            font-size: 0.92rem;
            line-height: 1.55;
            padding: 2.2rem 0;
        }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_resource
def load_model():
    """Load the pre-trained RandomForestClassifier once per server session."""
    return joblib.load(MODEL_PATH)


@st.cache_data
def load_asteroids() -> pd.DataFrame:
    """Load and prepare the NASA NeoWs dataset for exploration and inference."""
    df = pd.read_csv(DATA_PATH)
    df["estimated_diameter_avg_m"] = (
        df["estimated_diameter_min_m"] + df["estimated_diameter_max_m"]
    ) / 2.0
    df["actual_int"] = df["is_potentially_hazardous_asteroid"].astype(int)
    return df


@st.cache_data
def load_metrics() -> dict:
    """Load evaluation metrics produced by train_model.py."""
    return json.loads(METRICS_PATH.read_text(encoding="utf-8"))


def ensure_artifacts_exist() -> None:
    missing = [
        path.name
        for path in (MODEL_PATH, DATA_PATH, METRICS_PATH, PLOT_PATH)
        if not path.exists()
    ]
    if missing:
        st.error(
            f"Missing required files: {', '.join(missing)}. "
            "Run `python fetch_data.py` and `python train_model.py` first."
        )
        st.stop()


def render_live_predictor(model) -> None:
    left_col, right_col = st.columns([1.15, 1], gap="large")

    with left_col:
        st.markdown('<div class="panel-label">Orbital Approach Inputs</div>', unsafe_allow_html=True)
        diameter_m = st.slider(
            "Estimated Diameter (m)",
            min_value=1.0,
            max_value=1500.0,
            value=150.0,
            step=1.0,
            format="%.0f m",
        )
        velocity_kmh = st.slider(
            "Relative Velocity (km/h)",
            min_value=5000.0,
            max_value=150000.0,
            value=45000.0,
            step=500.0,
            format="%.0f km/h",
        )
        miss_distance_km = st.slider(
            "Miss Distance (km)",
            min_value=500000.0,
            max_value=80000000.0,
            value=40000000.0,
            step=100000.0,
            format="%.0f km",
        )
        st.write("")
        predict_clicked = st.button("Predict", type="primary", width="stretch")

        if predict_clicked:
            sample = pd.DataFrame(
                [
                    {
                        "estimated_diameter_avg_m": diameter_m,
                        "relative_velocity_kmh": velocity_kmh,
                        "miss_distance_km": miss_distance_km,
                    }
                ]
            )
            proba = model.predict_proba(sample)[0]
            pred_class = int(model.predict(sample)[0])
            st.session_state["last_prediction"] = {
                "pred_class": pred_class,
                "prob_safe": float(proba[0]),
                "prob_hazard": float(proba[1]),
                "diameter_m": diameter_m,
                "velocity_kmh": velocity_kmh,
                "miss_distance_km": miss_distance_km,
            }

        st.caption(
            "NASA officially flags Potentially Hazardous Asteroids using orbital "
            "MOID (≤ 0.05 AU) and absolute magnitude H (≤ 22). This model learns "
            "from the three approach measurements above."
        )

    with right_col:
        result = st.session_state.get("last_prediction")
        if result is None:
            st.markdown(
                """
                <div class="panel">
                    <div class="panel-label">Classification Output</div>
                    <div class="placeholder-text">
                        Adjust the asteroid parameters and click <strong>Predict</strong>
                        to run the trained Random Forest classifier.
                    </div>
                </div>
                """,
                unsafe_allow_html=True,
            )
            return

        is_hazard = result["pred_class"] == 1
        label = "POTENTIALLY HAZARDOUS" if is_hazard else "SAFE"
        verdict_class = "verdict-hazard" if is_hazard else "verdict-safe"
        fill_class = "bar-fill-hazard" if is_hazard else "bar-fill-safe"
        display_prob = result["prob_hazard"] if is_hazard else result["prob_safe"]
        prob_caption = (
            f"PHA-label score: {result['prob_hazard'] * 100:.1f}% "
            f"&nbsp;|&nbsp; Safe-label score: {result['prob_safe'] * 100:.1f}%"
        )

        st.markdown(
            f"""
            <div class="panel">
                <div class="panel-label">Classification Output</div>
                <div class="{verdict_class}">{label}</div>
                <div class="prob-value">{display_prob * 100:.1f}%</div>
                <div class="prob-caption">Model score for predicted class (uncalibrated)</div>
                <div class="bar-track">
                    <div class="{fill_class}" style="width: {max(display_prob * 100, 1.5):.1f}%;"></div>
                </div>
                <div class="prob-caption" style="margin-bottom: 0;">{prob_caption}</div>
                <div class="meta-row">
                    Input snapshot &mdash;
                    Diameter: <strong>{result['diameter_m']:,.0f} m</strong> &middot;
                    Velocity: <strong>{result['velocity_kmh']:,.0f} km/h</strong> &middot;
                    Miss Distance: <strong>{result['miss_distance_km']:,.0f} km</strong>
                </div>
            </div>
            """,
            unsafe_allow_html=True,
        )


def render_data_explorer(model, df: pd.DataFrame) -> None:
    X_all = df[FEATURE_COLS]
    preds = model.predict(X_all)
    probs = model.predict_proba(X_all)[:, 1]

    explorer = df.copy()
    explorer["model_pred_int"] = preds
    explorer["hazard_prob_pct"] = probs * 100.0
    explorer["nasa_label"] = explorer["actual_int"].map({0: "Safe", 1: "Hazardous"})
    explorer["model_label"] = explorer["model_pred_int"].map({0: "Safe", 1: "Hazardous"})
    explorer["match"] = explorer["actual_int"] == explorer["model_pred_int"]
    explorer["status"] = explorer["match"].map({True: "Match", False: "Mismatch"})

    filter_col, search_col = st.columns([1, 1.5], gap="medium")
    with filter_col:
        view_filter = st.selectbox(
            "Filter rows",
            ["All Asteroids", "NASA Hazardous", "NASA Safe", "Model Disagreements"],
        )
    with search_col:
        query = st.text_input("Search name or ID", placeholder="e.g. 2019 YZ3")

    filtered = explorer
    if view_filter == "NASA Hazardous":
        filtered = filtered[filtered["actual_int"] == 1]
    elif view_filter == "NASA Safe":
        filtered = filtered[filtered["actual_int"] == 0]
    elif view_filter == "Model Disagreements":
        filtered = filtered[~filtered["match"]]

    if query.strip():
        q = query.strip().lower()
        filtered = filtered[
            filtered["name"].astype(str).str.lower().str.contains(q, na=False)
            | filtered["id"].astype(str).str.lower().str.contains(q, na=False)
        ]

    st.caption(
        f"Showing {len(filtered)} of {len(explorer)} close approaches "
        f"(NASA Hazardous: {int(explorer['actual_int'].sum())}, "
        f"Model Flagged: {int(explorer['model_pred_int'].sum())}). "
        "Note: includes both training and test rows — see Model Report Card for held-out test scores."
    )

    display_df = filtered[
        [
            "name",
            "close_approach_date",
            "estimated_diameter_avg_m",
            "relative_velocity_kmh",
            "miss_distance_km",
            "nasa_label",
            "model_label",
            "hazard_prob_pct",
            "status",
        ]
    ].sort_values(by="hazard_prob_pct", ascending=False)

    st.dataframe(
        display_df,
        width="stretch",
        hide_index=True,
        height=440,
        column_config={
            "name": st.column_config.TextColumn("Asteroid"),
            "close_approach_date": st.column_config.TextColumn("Approach Date"),
            "estimated_diameter_avg_m": st.column_config.NumberColumn(
                "Avg Diameter (m)", format="%.1f"
            ),
            "relative_velocity_kmh": st.column_config.NumberColumn(
                "Velocity (km/h)", format="%.0f"
            ),
            "miss_distance_km": st.column_config.NumberColumn(
                "Miss Distance (km)", format="%.0f"
            ),
            "nasa_label": st.column_config.TextColumn("NASA Label"),
            "model_label": st.column_config.TextColumn("Model Prediction"),
            "hazard_prob_pct": st.column_config.ProgressColumn(
                "Hazard Probability",
                min_value=0.0,
                max_value=100.0,
                format="%.1f%%",
            ),
            "status": st.column_config.TextColumn("Agreement"),
        },
    )


def render_report_card(metrics: dict) -> None:
    cm = metrics["confusion_matrix"]
    actual_hazard = cm[1][0] + cm[1][1]
    actual_safe = cm[0][0] + cm[0][1]
    importances = metrics["feature_importances"]
    imp_diam = importances.get("estimated_diameter_avg_m", 0.0) * 100
    imp_vel = importances.get("relative_velocity_kmh", 0.0) * 100
    imp_dist = importances.get("miss_distance_km", 0.0) * 100

    c1, c2, c3, c4 = st.columns(4, gap="medium")
    kpis = [
        (c1, "Test Accuracy", f"{metrics['accuracy'] * 100:.1f}%", f"{metrics['test_rows']}-row held-out split"),
        (
            c2,
            "Hazardous Recall",
            f"{metrics['hazardous_recall'] * 100:.0f}%",
            f"{cm[1][1]} of {actual_hazard} hazardous caught",
        ),
        (
            c3,
            "Hazardous Precision",
            f"{metrics['hazardous_precision'] * 100:.0f}%",
            f"{cm[0][1]} false positive(s)",
        ),
        (
            c4,
            "Dataset Balance",
            f"{metrics['hazardous_count']} / {metrics['total_rows']}",
            f"{actual_safe} safe, {actual_hazard} hazardous in test",
        ),
    ]
    for col, title, value, sub in kpis:
        with col:
            st.markdown(
                f"""
                <div class="kpi-card">
                    <div class="kpi-title">{title}</div>
                    <div class="kpi-value">{value}</div>
                    <div class="kpi-sub">{sub}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )

    st.write("")
    st.image(str(PLOT_PATH), width="stretch")

    st.markdown(
        f"""
        <div class="summary-note">
            Estimated diameter carries the strongest predictive signal ({imp_diam:.1f}% importance),
            while relative velocity ({imp_vel:.1f}%) and miss distance ({imp_dist:.1f}%) contribute roughly equally.
            Balanced class weights help the Random Forest prioritize catching rare hazardous asteroids
            ({metrics['hazardous_recall'] * 100:.0f}% recall) rather than defaulting to the majority safe class.
        </div>
        """,
        unsafe_allow_html=True,
    )


def main() -> None:
    ensure_artifacts_exist()
    model = load_model()
    df = load_asteroids()
    metrics = load_metrics()

    st.markdown('<div class="eyebrow">NASA NeoWs / Random Forest Classifier</div>', unsafe_allow_html=True)
    st.markdown('<h1 class="app-title">Asteroid Hazard Predictor</h1>', unsafe_allow_html=True)
    st.markdown(
        '<div class="app-subtitle">Interactive hazard classification backed by real NASA Near-Earth Object observations.</div>',
        unsafe_allow_html=True,
    )

    tab_predict, tab_explore, tab_report = st.tabs(
        ["Live Predictor", "NASA Data Explorer", "Model Report Card"]
    )

    with tab_predict:
        st.write("")
        render_live_predictor(model)

    with tab_explore:
        st.write("")
        render_data_explorer(model, df)

    with tab_report:
        st.write("")
        render_report_card(metrics)


if __name__ == "__main__":
    main()
