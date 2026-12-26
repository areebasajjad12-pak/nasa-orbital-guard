# OrbitalGuard

Interactive 3D Solar System observatory and NASA asteroid hazard predictor pairing a `scikit-learn` machine learning pipeline with a Streamlit dashboard and a React + Three.js WebGL web app.

## Features

- **Real NASA ML Pipeline (Python):** Fetches live Near-Earth Object (NEO) approaches from NASA's NeoWs API, trains a balanced `RandomForestClassifier`, saves `model.joblib`, and exports all 100 fitted decision trees directly to `web/public/model.json` for exact client-side browser inference (`0.00e+00` probability difference vs. `scikit-learn`).
- **Streamlit Dashboard (`app.py`):** Clean dark UI with a live hazard predictor, searchable NASA data explorer, and model report card.
- **3D Interactive Observatory (`web/`):**
  - Calm Solar System landing view with Sun, 8 planets, major moons with NASA-accurate procedural textures and crater relief, local NASA/Solar System Scope equirectangular maps, Fresnel atmospheric glows, and cinematic lighting.
  - **4 Toggleable Focus Modes** (combinable up to 2): **Asteroids** (155 Earth NeoWs + 102 planetary JPL close approaches, belts/Trojans/Kuiper, ML Threat Sandbox, `Simulate Impact`, `Test Deflection`), **Satellites** (11 missions including ISS, Hubble, JWST, Juno, Europa Clipper, MRO, MAVEN, Cassini, BepiColombo, Voyager 1 & 2 with PBR solar panels & gold-foil materials), **Magnetic Fields** (animated GLSL dipole lines, flowing particles, bow-shock shell, polar auroras on Earth/Jupiter/Saturn), and **Planet Overview**.
  - **Unified Tabbed Planet Dossier** (`Overview`, `Gallery`, `Moons`, `Missions`, `Asteroids`) with cached NASA Image Archive previews and smart radar fallbacks for unnamed NEOs.
  - **Global Search (`Ctrl+K`)**, **Guided Cinematic Tour**, **Time Controls** (`Play/Pause`, `1x/5x/20x`), and **Live Distance Tether Lines**.

## Tech Stack

- **ML & Data:** Python, `requests`, `pandas`, `scikit-learn`, `joblib`, `matplotlib`
- **Dashboard:** Streamlit
- **3D Web App:** React, TypeScript, Vite, Three.js, `@react-three/fiber`, `@react-three/drei`, `lucide-react`

## NASA Data Sources

- **NASA NeoWs Feed API** (`api.nasa.gov/neo/rest/v1/feed`) — Earth close-approach telemetry & PHA labels (`DEMO_KEY` supported)
- **NASA JPL SBDB Close-Approach Data API** (`ssd-api.jpl.nasa.gov/cad.api`) — Planetary close-approach records for Mercury through Uranus
- **NASA Image and Video Library API** (`images-api.nasa.gov/search`) — Curated archival mission & planetary photography
- **Planetary Textures:** Optimized local maps derived from NASA imagery via [Solar System Scope Textures](https://www.solarsystemscope.com/textures/) (CC BY 4.0)

## Model Evaluation (`RandomForestClassifier`)

Trained on **155** unique NeoWs approaches (**137** safe / **18** hazardous, stratified 80/20 split, `class_weight="balanced"`):

| Metric | Value |
| --- | :---: |
| Test Accuracy | **87.1%** (31 held-out rows) |
| Hazardous Recall (Class 1) | **75.0%** (3 of 4 caught) |
| Hazardous Precision (Class 1) | **50.0%** (3 false positives) |

**Confusion Matrix** (rows = actual `[0, 1]`, cols = predicted `[0, 1]`):

```text
[[24  3]
 [ 1  3]]
```

**Feature Importances:** `estimated_diameter_avg_m` (`59.0%`), `relative_velocity_kmh` (`20.6%`), `miss_distance_km` (`20.5%`).

> Because only ~11.6% of objects are hazardous, a naive model always predicting `0` would also reach `87.1%` accuracy while catching `0%` of hazardous objects. Class balancing trades a few false positives for **75% recall**.

## Quick Start

All datasets (`asteroids.csv`, `planetary_asteroids.csv`), the trained model (`model.joblib`), exported web JSON files, and local textures are already committed so both apps run out of the box.

### 1. Run the Streamlit Dashboard

```bash
pip install -r requirements.txt
streamlit run app.py
```

### 2. Run the 3D OrbitalGuard Web App

```bash
cd web
npm install
npm run dev
```

Open `http://localhost:5173/` in your browser.

### Optional: Refresh Live NASA Data & Retrain

```bash
python fetch_data.py
python fetch_planetary_asteroids.py
python train_model.py
python export_web_data.py
```

### Optional: Drop In Official NASA `.glb` Spacecraft Models

Place any `.glb` model from [NASA 3D Resources](https://science.nasa.gov/3d-resources/) inside `web/public/models/` and register it in `GLB_MODEL_REGISTRY` inside `web/src/components/SpacecraftModels.tsx`.

## Repository Structure

```text
.
├── fetch_data.py                 # NASA NeoWs API fetcher -> asteroids.csv
├── fetch_planetary_asteroids.py  # NASA JPL SBDB CAD fetcher -> planetary_asteroids.csv
├── train_model.py                # Clean, split, train & save model.joblib + plots
├── export_web_data.py            # Export CSVs & exact RF trees to web/public/*.json
├── app.py                        # Streamlit web dashboard
├── requirements.txt
└── web/                          # OrbitalGuard 3D React + Vite + Three.js app
    ├── public/
    │   ├── asteroids.json
    │   ├── planetary_asteroids.json
    │   ├── model.json
    │   ├── textures/
    │   └── models/
    └── src/
```
