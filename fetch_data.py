"""Fetch Near-Earth Object (asteroid) data from NASA's free NeoWs API.

Uses the public DEMO_KEY by default (or the NASA_API_KEY environment variable
if you register a free personal key at https://api.nasa.gov/).

Design for rate limits: DEMO_KEY allows roughly 30 requests/hour and
50/day per IP, and each NeoWs feed request covers at most 7 days, so a
full year needs ~52 requests -- more than one DEMO_KEY day. Every weekly
window is therefore cached as raw JSON under data/cache/ and reused on
later runs; re-running this script resumes where the last run stopped
instead of re-spending requests. Use --max-requests to cap how many new
windows one run may fetch. When the API answers HTTP 429 the script stops
cleanly, keeps everything cached so far, and still writes the merged CSV.

Saves the cleaned tabular snapshot to asteroids.csv in the same folder,
merged (deduplicated by asteroid id + approach date) with any rows already
there, so partial fetches never shrink the dataset.
"""

import argparse
from datetime import date, timedelta
import json
import os
from pathlib import Path
import time

import pandas as pd
import requests

API_URL = "https://api.nasa.gov/neo/rest/v1/feed"
BASE_DIR = Path(__file__).resolve().parent
OUTPUT_PATH = BASE_DIR / "asteroids.csv"
CACHE_DIR = BASE_DIR / "data" / "cache"

DEFAULT_WEEKS = 52
REQUEST_TIMEOUT_SECONDS = 30
PAUSE_BETWEEN_REQUESTS_SECONDS = 1.5

NUMERIC_COLS = [
    "estimated_diameter_min_m",
    "estimated_diameter_max_m",
    "relative_velocity_kmh",
    "miss_distance_km",
    "absolute_magnitude_h",
]


def fetch_week(start_date: date, end_date: date, api_key: str) -> dict:
    """Request one date window (max 7 days) from the NeoWs feed endpoint."""
    params = {
        "start_date": start_date.isoformat(),
        "end_date": end_date.isoformat(),
        "api_key": api_key,
    }
    response = requests.get(API_URL, params=params, timeout=REQUEST_TIMEOUT_SECONDS)
    response.raise_for_status()
    return response.json()


def cache_path(start_date: date, end_date: date) -> Path:
    return CACHE_DIR / f"neows_{start_date.isoformat()}_{end_date.isoformat()}.json"


def load_or_fetch_week(start_date, end_date, api_key, budget):
    """Return a week's payload from cache, fetching (and caching) if needed.

    ``budget`` is a one-element list holding how many new requests this run
    may still make. Returns None when the window is not cached and the
    budget is exhausted or HTTP 429 was hit, so the caller stops gracefully.
    """
    path = cache_path(start_date, end_date)
    if path.exists():
        return json.loads(path.read_text(encoding="utf-8"))
    if budget[0] <= 0:
        return None
    budget[0] -= 1
    try:
        payload = fetch_week(start_date, end_date, api_key)
    except requests.HTTPError as exc:
        status = exc.response.status_code if exc.response is not None else "unknown"
        if status == 429:
            print("NASA API rate limit reached (HTTP 429); stopping fetch, "
                  "keeping cached windows. Re-run later to resume, or set "
                  "NASA_API_KEY with a free personal key from api.nasa.gov.")
            budget[0] = 0
            return None
        raise
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload), encoding="utf-8")
    time.sleep(PAUSE_BETWEEN_REQUESTS_SECONDS)
    return payload


def parse_asteroids(payload: dict) -> list[dict]:
    """Flatten nested NeoWs JSON into one dictionary per asteroid approach."""
    rows: list[dict] = []
    for asteroids in payload.get("near_earth_objects", {}).values():
        for neo in asteroids:
            approaches = neo.get("close_approach_data", [])
            if not approaches:
                continue
            approach = next(
                (i for i in approaches if i.get("orbiting_body") == "Earth"),
                approaches[0],
            )
            diameter_m = neo.get("estimated_diameter", {}).get("meters", {})
            rows.append({
                "id": neo.get("id"),
                "name": neo.get("name"),
                "close_approach_date": approach.get("close_approach_date"),
                "estimated_diameter_min_m": diameter_m.get("estimated_diameter_min"),
                "estimated_diameter_max_m": diameter_m.get("estimated_diameter_max"),
                "relative_velocity_kmh": approach.get("relative_velocity", {}).get("kilometers_per_hour"),
                "miss_distance_km": approach.get("miss_distance", {}).get("kilometers"),
                # Absolute magnitude H: half of NASA's official PHA definition
                # (H <= 22 and Earth MOID <= 0.05 AU). The feed does not expose
                # MOID, so H is kept for the rule-proxy comparison.
                "absolute_magnitude_h": neo.get("absolute_magnitude_h"),
                "is_potentially_hazardous_asteroid": neo.get("is_potentially_hazardous_asteroid"),
            })
    return rows


def clean_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Coerce numerics and deduplicate by asteroid id + approach date."""
    if df.empty:
        return df
    # Normalise key types first: ids arrive as strings from the API but as
    # ints when re-read from CSV, and "123" != 123 would let duplicate
    # (id, date) rows survive the merge and accumulate on every run.
    df["id"] = df["id"].astype(str)
    df["close_approach_date"] = df["close_approach_date"].astype(str)
    for col in NUMERIC_COLS:
        if col not in df.columns:
            df[col] = pd.NA
        df[col] = pd.to_numeric(df[col], errors="coerce")
    df = df.drop_duplicates(subset=["id", "close_approach_date"], keep="last")
    return df.sort_values("close_approach_date").reset_index(drop=True)


def fetch_asteroid_dataset(num_weeks=DEFAULT_WEEKS, end_date=None, max_requests=25):
    """Fetch/cache ``num_weeks`` of NeoWs data ending at ``end_date``.

    Windows are walked newest-first so a partial (rate-limited) run still
    covers the most recent data. Returns (merged DataFrame, stats dict).
    """
    api_key = os.getenv("NASA_API_KEY", "DEMO_KEY")
    budget = [max_requests]
    stats = {"windows_total": num_weeks, "windows_cached": 0,
             "windows_fetched": 0, "windows_missing": 0}
    all_rows: list[dict] = []
    window_end = end_date or date.today()
    for week_index in range(num_weeks):
        window_start = window_end - timedelta(days=6)
        was_cached = cache_path(window_start, window_end).exists()
        payload = load_or_fetch_week(window_start, window_end, api_key, budget)
        if payload is None:
            stats["windows_missing"] += 1
        else:
            stats["windows_cached" if was_cached else "windows_fetched"] += 1
            week_rows = parse_asteroids(payload)
            all_rows.extend(week_rows)
            print(f"Week {week_index + 1}/{num_weeks} "
                  f"{window_start.isoformat()} to {window_end.isoformat()}: "
                  f"{len(week_rows)} approaches{' (cache)' if was_cached else ''}.")
        window_end = window_start - timedelta(days=1)
    return clean_frame(pd.DataFrame(all_rows)), stats


def merge_with_existing(df: pd.DataFrame) -> pd.DataFrame:
    """Merge fetched rows with the existing CSV; fresh rows win duplicates."""
    if not OUTPUT_PATH.exists():
        return df
    existing = pd.read_csv(OUTPUT_PATH)
    return clean_frame(pd.concat([existing, df], ignore_index=True))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weeks", type=int, default=DEFAULT_WEEKS,
                        help="weekly windows to cover (default 52 = ~1 year)")
    parser.add_argument("--end-date", type=date.fromisoformat, default=None,
                        help="last day of the newest window, YYYY-MM-DD")
    parser.add_argument("--max-requests", type=int, default=25,
                        help="cap on new API requests this run (cache hits are free)")
    args = parser.parse_args()
    try:
        df, stats = fetch_asteroid_dataset(args.weeks, args.end_date, args.max_requests)
    except requests.RequestException as exc:
        raise SystemExit(f"Network error while contacting NASA API: {exc}") from exc
    if df.empty and not OUTPUT_PATH.exists():
        raise SystemExit("No asteroid records returned by NASA NeoWs API.")
    merged = merge_with_existing(df)
    merged.to_csv(OUTPUT_PATH, index=False)
    hazard_count = int(merged["is_potentially_hazardous_asteroid"].sum())
    print(f"\nWindows: {stats['windows_cached']} cached, "
          f"{stats['windows_fetched']} fetched, "
          f"{stats['windows_missing']} still missing of {stats['windows_total']}.")
    if stats["windows_missing"]:
        print("Re-run to resume fetching the missing windows "
              "(cached windows cost no requests).")
    print(f"Saved {len(merged)} records to {OUTPUT_PATH} "
          f"({merged['close_approach_date'].min()} to "
          f"{merged['close_approach_date'].max()})")
    print(f"Potentially hazardous: {hazard_count} ({hazard_count / len(merged):.1%})")


if __name__ == "__main__":
    main()
