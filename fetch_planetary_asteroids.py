"""Fetch real planetary close-approach asteroids from NASA JPL's SBDB CAD API.

No API key is required. Queries Mercury through Neptune and saves the combined
results to planetary_asteroids.csv. Uses 2025-2027 for active inner-planet
traffic and a wider 1950-2100 window for outer giants where NEO encounters
are much rarer.
"""

from pathlib import Path
import time

import pandas as pd
import requests

API_URL = "https://ssd-api.jpl.nasa.gov/cad.api"
OUTPUT_PATH = Path(__file__).resolve().parent / "planetary_asteroids.csv"

LIMIT_PER_BODY = 25
TIMEOUT_SECONDS = 25

# (body_code, dist_max_au, date_min, date_max)
PLANET_CONFIGS = [
    ("Merc", "0.2", "2025-01-01", "2027-01-01"),
    ("Venus", "0.2", "2025-01-01", "2027-01-01"),
    ("Mars", "0.2", "2025-01-01", "2027-01-01"),
    ("Juptr", "0.5", "2025-01-01", "2027-01-01"),
    ("Satrn", "2.0", "1950-01-01", "2100-01-01"),
    ("Urnus", "2.0", "1900-01-01", "2100-01-01"),
    ("Neptn", "5.0", "1900-01-01", "2100-01-01"),
]


def fetch_for_body(
    body_code: str, dist_max: str, date_min: str, date_max: str
) -> list[dict]:
    """Query NASA JPL CAD API for one planetary body code."""
    params = {
        "body": body_code,
        "date-min": date_min,
        "date-max": date_max,
        "dist-max": dist_max,
        "limit": LIMIT_PER_BODY,
        "sort": "dist",
    }
    response = requests.get(API_URL, params=params, timeout=TIMEOUT_SECONDS)
    response.raise_for_status()
    payload = response.json()

    fields = payload.get("fields") or []
    data = payload.get("data") or []
    if not fields or not data:
        return []

    idx = {name: i for i, name in enumerate(fields)}
    rows: list[dict] = []
    for entry in data:
        des = entry[idx["des"]] if "des" in idx else ""
        cd = entry[idx["cd"]] if "cd" in idx else ""
        dist = entry[idx["dist"]] if "dist" in idx else None
        v_rel = entry[idx["v_rel"]] if "v_rel" in idx else None
        h_mag = entry[idx["h"]] if "h" in idx else None

        rows.append(
            {
                "body": body_code,
                "designation": str(des).strip(),
                "approach_date": str(cd).strip(),
                "dist_au": dist,
                "v_rel_kms": v_rel,
                "h_mag": h_mag,
            }
        )
    return rows


def main() -> None:
    all_rows: list[dict] = []

    for body_code, dist_max, date_min, date_max in PLANET_CONFIGS:
        print(
            f"Fetching {body_code} close approaches "
            f"(dist-max={dist_max} AU, {date_min} to {date_max})..."
        )
        try:
            rows = fetch_for_body(body_code, dist_max, date_min, date_max)
            print(f"  Retrieved {len(rows)} records.")
            all_rows.extend(rows)
        except requests.RequestException as exc:
            print(f"  WARNING: failed for {body_code}: {exc}")
        time.sleep(0.35)

    df = pd.DataFrame(all_rows)
    if df.empty:
        raise SystemExit("No records returned by NASA JPL SBDB CAD API.")

    for col in ["dist_au", "v_rel_kms", "h_mag"]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    df = df.dropna(subset=["designation", "dist_au", "v_rel_kms"]).reset_index(drop=True)
    df.to_csv(OUTPUT_PATH, index=False)

    print(f"\nSaved {len(df)} planetary close-approach records to {OUTPUT_PATH}")
    print("\nBreakdown by body:")
    print(df["body"].value_counts().to_string())


if __name__ == "__main__":
    main()
