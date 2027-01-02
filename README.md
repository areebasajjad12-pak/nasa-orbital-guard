# OrbitalGuard

An interactive 3D Solar System observatory with an in-browser ML Agent Lab, plus an educational machine-learning classifier that approximates NASA's **Potentially Hazardous Asteroid (PHA)** label from close-approach measurements.

> **What this project is — and is not.** The classifier learns to reproduce NASA's PHA *label* from estimated diameter, relative velocity, and miss distance. It does **not** predict impacts, collision probability, Torino scale, or future danger. NASA's PHA designation is itself a rule (orbit closeness to Earth plus size), and this model's features are close proxies for that rule, so treat its output as a **PHA-label score** for learning and exploration — not a hazard forecast.

## What's inside

### 3D Observatory (`web/`)

A React + TypeScript + Three.js WebGL app with a calm, zero-clutter cockpit:

- **Launch intro** with altitude/velocity/stage HUD, a visible **Skip Intro** control, and replay (`R`).
- **Solar System scene** — Sun, 8 planets, major moons, asteroid belts, spacecraft, and exoplanet systems, with local NASA/Solar System Scope textures and cinematic lighting.
- **Global search (`Ctrl+K` / `Cmd+K`)** across planets, moons, spacecraft, Near-Earth Objects (with PHA badges), and exoplanets, with keyboard navigation. Selecting a result flies the camera to it.
- **Inspector card** for the selected object, including NASA Image Archive photo previews with a graceful fallback when no image is archived. For asteroids it shows the model's PHA-label score.
- **Explore panel** with toggles and views: **Magnetic Fields**, **Galactic Helix**, **Pause/Play** (`Space`), **Galaxy View**, **Solar Overview**, **Earth Orbit**, and the **ML Agent Lab**.
- **Keyboard shortcuts:** `Ctrl+K` search, `Space` play/pause, `Esc` close, `R` replay launch.

### ML Agent Lab (`web/`, lazy-loaded)

An in-browser machine-learning workspace that opens as split panels beside the 3D scene:

- **Bring your own data:** upload a CSV/TSV/JSON dataset, or start from one-click NASA sample datasets.
- **Supervised training with TensorFlow.js** — column profiling, target selection, live training progress, predictions, and a **Retrain Agent** flow.
- **Unsupervised K-Means clustering** (K-Means++) when no target column is chosen.
- **Scatter plot** of your data, a 3D user-data cloud in the scene, and **CSV export** of predictions/clusters.
- TensorFlow.js is code-split into its own chunk, so the observatory's first load doesn't pay for it.

### NASA PHA-Label Classifier (Python)

- **Pipeline:** fetches Near-Earth Object close approaches from NASA's NeoWs API, cleans and deduplicates them, and trains a balanced `RandomForestClassifier` (100 trees) on estimated diameter, relative velocity, and miss distance.
- **Browser inference:** all 100 fitted trees are exported to `web/public/model.json`, so the web app scores asteroids client-side with no backend. Export parity is verified exact — **0.0 probability difference** vs. scikit-learn on all 1,790 dataset rows (checked on every export; the export fails if the difference exceeds 1e-4).
- **Streamlit dashboard (`app.py`):** dark UI with a PHA-label predictor (sliders for diameter/velocity/miss distance), a searchable NASA data explorer, and a model report card. The explorer honestly notes its scores are in-sample (the shipped model trains on all rows); cross-validated scores live in the report card.

## Model evaluation — read the counts, not just the percentages

Dataset: **1,790** NeoWs close approaches from **2026-01-03 to 2027-01-01** (52 weekly windows, cached under `data/cache/` so re-fetching is resumable within DEMO_KEY limits), **1,597** safe / **193** PHA-labelled, covering **1,613** unique asteroids — 174 asteroids approach more than once.

Evaluation is **repeated stratified group K-fold cross-validation** (5 folds x 4 repeats), **grouped by asteroid ID** so the same asteroid can never sit in both train and test folds. Four contenders run on identical folds (mean +/- sd):

| Contender | Recall | Precision | F1 | Balanced acc. | PR-AUC | Accuracy | Brier |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| All-safe baseline | 0.000 | — | 0.000 | 0.500 | 0.108 | 0.892 | 0.108 |
| Official-rule proxy* | 0.078 +/- 0.042 | 0.950 +/- 0.218 | 0.142 | 0.539 | 0.177 | 0.901 | 0.099 |
| Logistic regression | 0.777 +/- 0.073 | 0.367 +/- 0.034 | 0.497 | 0.807 | 0.383 | 0.830 | 0.151 |
| **Random Forest (shipped)** | **0.682 +/- 0.064** | **0.511 +/- 0.048** | **0.583** | **0.801** | **0.672** | **0.895** | **0.066** |
| Random Forest, sigmoid-calibrated | 0.302 +/- 0.067 | 0.853 +/- 0.108 | 0.439 | 0.647 | 0.687 | 0.918 | 0.057 |

\* NASA's official PHA rule is H <= 22 **and** Earth MOID <= 0.05 AU. The NeoWs feed does not expose MOID, so the proxy substitutes this approach's miss distance — which is why its recall is tiny: most PHA-labelled asteroids are not within 0.05 AU on the day they are catalogued. Its 95% precision shows the rule's size half is real signal; the forest's job is approximating the label from approach measurements, not rediscovering the rule.

Pooled out-of-fold confusion matrix for the shipped forest at threshold 0.5 (rows = actual `[0, 1]`, cols = predicted `[0, 1]`):

```text
[[1465  132]
 [  57  136]]
```

That is **136 of 193** PHA-labelled approaches caught (70.5% pooled recall), **132** false positives, accuracy **89.4%** — barely above the all-safe baseline's 89.2%, which is exactly why accuracy is the wrong headline here. PR-AUC 0.672 vs the 0.108 prevalence baseline is the honest summary of ranking skill. Thresholds trade recall for precision smoothly (0.3: recall 0.886 / precision 0.422; 0.6: recall 0.611 / precision 0.590).

**Feature importances:** `estimated_diameter_avg_m` (65.5%), `miss_distance_km` (17.5%), `relative_velocity_kmh` (17.0%). Diameter dominating is expected: it proxies the size criterion inside NASA's PHA definition.

> **Scores are not calibrated probabilities.** Out-of-fold reliability bins show the balanced forest overestimates in the mid-range: rows scored ~0.55 were PHA-labelled only ~25% of the time. Sigmoid calibration improves Brier score (0.066 -> 0.057) and PR-AUC slightly, but at threshold 0.5 its recall collapses, so the shipped score stays the raw vote fraction — read it as a relative model score, and be extra sceptical of inputs far outside the training range. Full bins, thresholds, and provenance are in `model_metrics.json`.

## Tech stack

- **ML & data:** Python, `requests`, `pandas`, `scikit-learn`, `joblib`, `matplotlib`
- **Dashboard:** Streamlit
- **3D web app:** React 18, TypeScript, Vite, Three.js, `@react-three/fiber`, `@react-three/drei`, `lucide-react`
- **In-browser ML:** TensorFlow.js, Papa Parse

## NASA data sources

- **NASA NeoWs Feed API** (`api.nasa.gov/neo/rest/v1/feed`) — Earth close-approach telemetry and PHA labels (`DEMO_KEY` supported)
- **NASA JPL SBDB Close-Approach Data API** (`ssd-api.jpl.nasa.gov/cad.api`) — planetary close-approach records for Mercury through Uranus
- **NASA Image and Video Library API** (`images-api.nasa.gov/search`) — archival mission and planetary photography shown in the inspector
- **Planetary textures:** optimized local maps derived from NASA imagery via [Solar System Scope Textures](https://www.solarsystemscope.com/textures/) (CC BY 4.0)

## Quick start

All datasets (`asteroids.csv`, `planetary_asteroids.csv`), the trained model (`model.joblib`), exported web JSON files, and local textures are committed, so both apps run out of the box.

### 1. Run the 3D observatory + ML Agent Lab

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser. For a production build: `npm run build` (type-checks, then bundles with Vite).

### 2. Run the Streamlit dashboard

```bash
pip install -r requirements.txt
streamlit run app.py
```

### Optional: refresh live NASA data and retrain

```bash
# Fetches ~1 year of NeoWs data in cached weekly windows; resumable
# within DEMO_KEY limits (re-run to continue, or set NASA_API_KEY).
python fetch_data.py
python fetch_planetary_asteroids.py
python train_model.py
python export_web_data.py
```

### Optional: drop in official NASA `.glb` spacecraft models

Place any `.glb` model from [NASA 3D Resources](https://science.nasa.gov/3d-resources/) inside `web/public/models/` and register it in `GLB_MODEL_REGISTRY` inside `web/src/components/SpacecraftModels.tsx`.

## Repository structure

```text
.
├── fetch_data.py                 # NASA NeoWs API fetcher -> asteroids.csv
├── fetch_planetary_asteroids.py  # NASA JPL SBDB CAD fetcher -> planetary_asteroids.csv
├── train_model.py                # Grouped-CV evaluation, train & save model.joblib + plots
├── export_web_data.py            # Export CSVs & RF trees to web/public/*.json
├── app.py                        # Streamlit dashboard
├── requirements.txt              # Pinned Python dependencies
├── tests/                        # pytest pipeline tests (CI runs these)
└── web/                          # OrbitalGuard 3D React + Vite + Three.js app
    ├── public/
    │   ├── asteroids.json
    │   ├── planetary_asteroids.json
    │   ├── model.json
    │   ├── textures/
    │   └── models/
    └── src/
        ├── components/           # Scene, inspector, Explore HUD, ML Agent Lab, ...
        ├── lib/                  # Browser ML (forest traversal, TF.js engine, parsing)
        └── data/                 # Planets, moons, spacecraft, exoplanets
```

## Limitations and roadmap

Known limitations, in the order they should be fixed:

1. **Uncalibrated shipped scores.** Calibration is measured (reliability bins + Brier in `model_metrics.json`) and sigmoid calibration wins on Brier, but shipping it needs a threshold re-tune and browser-export support. Out-of-training-range warnings in the UI are still missing.
2. **Proxy-label ceiling.** The official rule, logistic regression, and forest are now compared side by side; the remaining gap is real MOID/orbital elements, which the NeoWs feed does not expose.
3. **TypeScript tests.** Python tests + CI (pytest, compile check, web production build) are in place; browser-inference and search unit tests are not.
4. **Dataset freshness.** The snapshot ends 2027-01-01. `python fetch_data.py` resumes from cache and extends it; a scheduled refresh would keep it current.
5. **Mobile and accessibility.** The cockpit is mouse-first; touch targets, mobile inspector layout, reduced-motion support, and a non-3D path to every object need a dedicated pass.
