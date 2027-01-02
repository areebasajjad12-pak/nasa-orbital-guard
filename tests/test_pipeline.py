"""Tests for the OrbitalGuard data/ML pipeline.

Covers the failure modes found in review: duplicate accumulation across
fetch merges, asteroid-id leakage across CV folds, and browser-export
parity with scikit-learn.
"""

import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import pytest
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import StratifiedGroupKFold

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import export_web_data
import fetch_data
import train_model


SAMPLE_PAYLOAD = {
    "near_earth_objects": {
        "2027-01-01": [
            {
                "id": "123",
                "name": "(Test Rock)",
                "absolute_magnitude_h": 20.5,
                "is_potentially_hazardous_asteroid": True,
                "estimated_diameter": {
                    "meters": {
                        "estimated_diameter_min": 100.0,
                        "estimated_diameter_max": 220.0,
                    }
                },
                "close_approach_data": [
                    {
                        "orbiting_body": "Earth",
                        "close_approach_date": "2027-01-01",
                        "relative_velocity": {"kilometers_per_hour": "50000.5"},
                        "miss_distance": {"kilometers": "1000000.0"},
                    }
                ],
            },
            {"id": "456", "name": "(No Approach)", "close_approach_data": []},
        ]
    }
}


def test_parse_asteroids_flattens_and_keeps_h():
    rows = fetch_data.parse_asteroids(SAMPLE_PAYLOAD)
    assert len(rows) == 1  # approach-less object skipped
    row = rows[0]
    assert row["id"] == "123"
    assert row["absolute_magnitude_h"] == 20.5
    assert row["is_potentially_hazardous_asteroid"] is True


def test_clean_frame_dedupes_across_id_types():
    # Regression: API ids are strings, CSV re-reads are ints; "123" != 123
    # let duplicates accumulate on every merge (1,204 dup rows found).
    df = pd.DataFrame([
        {"id": "123", "close_approach_date": "2027-01-01",
         "estimated_diameter_min_m": 1, "estimated_diameter_max_m": 2,
         "relative_velocity_kmh": 3, "miss_distance_km": 4,
         "absolute_magnitude_h": 20.0},
        {"id": 123, "close_approach_date": "2027-01-01",
         "estimated_diameter_min_m": 1, "estimated_diameter_max_m": 2,
         "relative_velocity_kmh": 3, "miss_distance_km": 4,
         "absolute_magnitude_h": np.nan},
    ])
    cleaned = fetch_data.clean_frame(df)
    assert len(cleaned) == 1


def test_fetch_cache_resume_and_budget(tmp_path, monkeypatch):
    monkeypatch.setattr(fetch_data, "CACHE_DIR", tmp_path)
    calls = []

    def fake_fetch(start, end, key):
        calls.append((start, end))
        return SAMPLE_PAYLOAD

    monkeypatch.setattr(fetch_data, "fetch_week", fake_fetch)
    df, stats = fetch_data.fetch_asteroid_dataset(
        num_weeks=3, end_date=date(2027, 1, 1), max_requests=2)
    assert stats == {"windows_total": 3, "windows_cached": 0,
                     "windows_fetched": 2, "windows_missing": 1}
    assert len(calls) == 2
    # Second run: cached windows are free, budget covers the missing one.
    df2, stats2 = fetch_data.fetch_asteroid_dataset(
        num_weeks=3, end_date=date(2027, 1, 1), max_requests=1)
    assert stats2["windows_cached"] == 2
    assert stats2["windows_fetched"] == 1
    assert stats2["windows_missing"] == 0


def test_grouped_split_never_leaks_asteroid_id():
    rng = np.random.default_rng(0)
    ids = np.repeat([f"ast-{i}" for i in range(60)], 3)  # repeats like real data
    y = np.repeat(rng.integers(0, 2, 60), 3)
    X = rng.normal(size=(len(ids), 3))
    splitter = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=42)
    for train_idx, test_idx in splitter.split(X, y, ids):
        assert not set(ids[train_idx]) & set(ids[test_idx])


def test_rule_proxy():
    df = pd.DataFrame({
        "absolute_magnitude_h": [20.0, 20.0, 25.0, np.nan],
        "miss_distance_km": [1_000_000, 50_000_000, 1_000_000, 1_000_000],
    })
    assert train_model.rule_proxy_scores(df).tolist() == [1.0, 0.0, 0.0, 0.0]


def test_load_and_clean(tmp_path):
    csv = tmp_path / "asteroids.csv"
    pd.DataFrame([
        {"id": "1", "name": "a", "close_approach_date": "2027-01-01",
         "estimated_diameter_min_m": 10, "estimated_diameter_max_m": 30,
         "relative_velocity_kmh": 40000, "miss_distance_km": 5_000_000,
         "absolute_magnitude_h": 24.0,
         "is_potentially_hazardous_asteroid": False},
        {"id": "1", "name": "a", "close_approach_date": "2027-01-01",
         "estimated_diameter_min_m": 10, "estimated_diameter_max_m": 30,
         "relative_velocity_kmh": 40000, "miss_distance_km": 5_000_000,
         "absolute_magnitude_h": 24.0,
         "is_potentially_hazardous_asteroid": False},
        {"id": "2", "name": "bad", "close_approach_date": "2027-01-02",
         "estimated_diameter_min_m": "oops", "estimated_diameter_max_m": 30,
         "relative_velocity_kmh": 40000, "miss_distance_km": 5_000_000,
         "absolute_magnitude_h": 24.0,
         "is_potentially_hazardous_asteroid": True},
    ]).to_csv(csv, index=False)
    df = train_model.load_and_clean_data(csv)
    assert len(df) == 1
    assert df.iloc[0]["estimated_diameter_avg_m"] == 20.0


def test_export_parity_with_sklearn():
    rng = np.random.default_rng(1)
    X = rng.normal(size=(200, 3)) * [100, 10000, 1_000_000]
    y = (X[:, 0] + rng.normal(size=200) * 30 > 0).astype(int)
    model = RandomForestClassifier(n_estimators=20, random_state=42).fit(X, y)
    forest = [export_web_data.export_tree(e) for e in model.estimators_]
    expected = model.predict_proba(X)[:, 1]
    got = np.array([export_web_data.predict_exported_forest(forest, row.tolist())
                    for row in X])
    assert np.max(np.abs(expected - got)) < 1e-4
