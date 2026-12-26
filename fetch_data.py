"""Fetch Near-Earth Object (asteroid) data from NASA's free NeoWs API.

Uses the public DEMO_KEY by default (or the NASA_API_KEY environment variable
if you register a free personal key at https://api.nasa.gov/).
Saves the cleaned tabular snapshot to asteroids.csv in the same folder.
"""

from datetime import date, timedelta
import os
from pathlib import Path
import time

import pandas as pd
import requests

API_URL = "https://api.nasa.gov/neo/rest/v1/feed"
OUTPUT_PATH = Path(__file__).resolve().parent / "asteroids.csv"

# Each NeoWs feed request returns up to 7 days of asteroid close approaches.
# Fetching 4 weekly windows keeps us well within DEMO_KEY rate limits
# (30 requests/hour, 50/day) while gathering enough rows for train/test splits.
NUM_WEEKS = 4
REQUEST_TIMEOUT_SECONDS = 20
PAUSE_BETWEEN_REQUESTS_SECONDS = 1.0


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


def parse_asteroids(payload: dict) -> list[dict]:
    """Flatten nested NeoWs JSON into one dictionary per asteroid approach."""
    rows: list[dict] = []
    near_earth_objects = payload.get("near_earth_objects", {})

    for asteroids in near_earth_objects.values():
        for neo in asteroids:
            approaches = neo.get("close_approach_data", [])
            if not approaches:
                continue

            # Prefer the Earth close-approach entry if multiple bodies are listed.
            approach = next(
                (item for item in approaches if item.get("orbiting_body") == "Earth"),
                approaches[0],
            )
            diameter_m = neo.get("estimated_diameter", {}).get("meters", {})

            rows.append(
                {
                    "id": neo.get("id"),
                    "name": neo.get("name"),
                    "close_approach_date": approach.get("close_approach_date"),
                    "estimated_diameter_min_m": diameter_m.get("estimated_diameter_min"),
                    "estimated_diameter_max_m": diameter_m.get("estimated_diameter_max"),
                    "relative_velocity_kmh": approach.get("relative_velocity", {}).get(
                        "kilometers_per_hour"
                    ),
                    "miss_distance_km": approach.get("miss_distance", {}).get(
                        "kilometers"
                    ),
                    "is_potentially_hazardous_asteroid": neo.get(
                        "is_potentially_hazardous_asteroid"
                    ),
                }
            )

    return rows


def fetch_asteroid_dataset(num_weeks: int = NUM_WEEKS) -> pd.DataFrame:
    """Fetch multiple consecutive weeks of NeoWs data into a DataFrame."""
    api_key = os.getenv("NASA_API_KEY", "DEMO_KEY")
    all_rows: list[dict] = []

    # Step backward in 7-day chunks ending today so dates always have real data.
    # Note: NeoWs feed range is inclusive, so start_date = end_date - 6 days.
    window_end = date.today()
    for week_index in range(num_weeks):
        window_start = window_end - timedelta(days=6)
        print(
            f"Fetching week {week_index + 1}/{num_weeks}: "
            f"{window_start.isoformat()} to {window_end.isoformat()}..."
        )
        payload = fetch_week(window_start, window_end, api_key)
        week_rows = parse_asteroids(payload)
        all_rows.extend(week_rows)
        print(f"  Retrieved {len(week_rows)} asteroid close approaches.")

        window_end = window_start - timedelta(days=1)
        if week_index < num_weeks - 1:
            time.sleep(PAUSE_BETWEEN_REQUESTS_SECONDS)

    df = pd.DataFrame(all_rows)
    if df.empty:
        return df

    # Convert numeric API strings to floats early for a cleaner CSV.
    numeric_cols = [
        "estimated_diameter_min_m",
        "estimated_diameter_max_m",
        "relative_velocity_kmh",
        "miss_distance_km",
    ]
    for col in numeric_cols:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    # Remove duplicate asteroid approaches if the API repeats an ID on the same date.
    df = df.drop_duplicates(subset=["id", "close_approach_date"]).reset_index(drop=True)
    return df


def main() -> None:
    try:
        df = fetch_asteroid_dataset()
    except requests.HTTPError as exc:
        status = exc.response.status_code if exc.response is not None else "unknown"
        if status == 429:
            raise SystemExit(
                "NASA DEMO_KEY rate limit reached (HTTP 429). "
                "Wait a bit or set NASA_API_KEY with a free personal key from api.nasa.gov."
            ) from exc
        raise SystemExit(f"NASA API request failed (HTTP {status}): {exc}") from exc
    except requests.RequestException as exc:
        raise SystemExit(f"Network error while contacting NASA API: {exc}") from exc

    if df.empty:
        raise SystemExit("No asteroid records returned by NASA NeoWs API.")

    df.to_csv(OUTPUT_PATH, index=False)
    hazard_count = int(df["is_potentially_hazardous_asteroid"].sum())
    print(f"\nSaved {len(df)} records to {OUTPUT_PATH}")
    print(f"Potentially hazardous: {hazard_count} ({hazard_count / len(df):.1%})")


if __name__ == "__main__":
    main()
