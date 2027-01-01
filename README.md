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
- **Browser inference:** all 100 fitted trees are exported to `web/public/model.json`, so the web app scores asteroids client-side with no backend. Export parity was verified exact — **0.0 probability difference** vs. scikit-learn on all 155 dataset rows and 500 synthetic inputs.
- **Streamlit dashboard (`app.py`):** dark UI with a PHA-label predictor (sliders for diameter/velocity/miss distance), a searchable NASA data explorer, and a model report card. The explorer honestly notes that it includes training rows.

## Model evaluation — read the counts, not just the percentages

Trained on **155** unique NeoWs approaches from **2026-11-29 to 2026-12-26** (**137** safe / **18** hazardous; stratified 80/20 split, `class_weight="balanced"`, fixed seed). The held-out test set is only **31 rows, of which 4 are hazardous** — so every percentage below rests on very small counts.

| Metric | Value |
| --- | :---: |
| Test accuracy | **87.1%** (27 of 31 correct) |
| Hazardous recall | **75.0%** (3 of 4 caught, 1 missed) |
| Hazardous precision | **50.0%** (3 of 6 predicted hazardous; 3 false positives) |

**Confusion matrix** (rows = actual `[0, 1]`, cols = predicted `[0, 1]`):

```text
[[24  3]
 [ 1  3]]
```

**Feature importances:** `estimated_diameter_avg_m` (59.0%), `relative_velocity_kmh` (20.6%), `miss_distance_km` (20.5%). Diameter dominating is expected: it is a close proxy for the size criterion inside NASA's PHA definition.

> **The honest baseline:** because only ~11.6% of objects are hazardous, a naive model that always predicts "safe" also reaches **87.1% accuracy** while catching **0%** of hazardous objects. Class balancing trades a few false positives for 75% recall (3 of 4). One different test asteroid would move recall by 25 percentage points, so do not read these numbers as precise.
>
> **Scores are not calibrated probabilities.** The output is a Random Forest vote fraction from 124 training rows. Even a huge, close, fast synthetic asteroid (1,000 m, 120,000 km/h, 500,000 km miss distance) scores only about 0.50. Read it as a relative model score, and be extra sceptical of inputs far outside the training range — the dashboard sliders allow values the model has never seen anything like.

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
├── train_model.py                # Clean, split, train & save model.joblib + plots
├── export_web_data.py            # Export CSVs & RF trees to web/public/*.json
├── app.py                        # Streamlit dashboard
├── requirements.txt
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

1. **Small evaluation.** 155 rows and 4 hazardous test cases cannot support precise metrics. Next: fetch a year or more of NeoWs data with caching, evaluate with repeated stratified cross-validation grouped by asteroid ID, and report PR-AUC, balanced accuracy, and uncertainty alongside counts.
2. **Uncalibrated scores.** Add calibration (reliability curve / Brier score, then `CalibratedClassifierCV` once the dataset is larger) and out-of-training-range warnings in the UI.
3. **Proxy-label ceiling.** Compare the official PHA rule, a simple logistic regression, and the Random Forest side by side, ideally with orbital elements and H/MOID fetched directly.
4. **No tests or CI yet.** Planned: Python tests for parsing/splitting/export parity, TypeScript tests for browser inference and search, and CI running tests plus the production build on every push.
5. **Reproducibility.** Pin dependency versions and record dataset date range, split method, seed, and library versions in `model_metrics.json`.
6. **Mobile and accessibility.** The cockpit is mouse-first; touch targets, mobile inspector layout, reduced-motion support, and a non-3D path to every object need a dedicated pass.
