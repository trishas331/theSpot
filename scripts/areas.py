"""The areas (cities) theSpot covers, read from the database's areas table
(supabase/areas.sql), so scripts never need editing when a city is added.

Uses the app's public settings in .env.local (EXPO_PUBLIC_SUPABASE_URL and
EXPO_PUBLIC_SUPABASE_KEY). Uses curl because Python's own HTTPS can fail on
some Macs.
"""
import json
import os
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))


def _env():
    vals = {}
    path = os.path.join(HERE, "..", ".env.local")
    for line in open(path):
        if "=" in line and not line.lstrip().startswith("#"):
            k, v = line.strip().split("=", 1)
            vals[k] = v.strip().strip('"').strip("'")
    return vals


def load_areas():
    env = _env()
    url = env["EXPO_PUBLIC_SUPABASE_URL"] + "/rest/v1/areas?select=*&active=eq.true&order=sort"
    raw = subprocess.run(["curl", "-s", "--max-time", "20", "-H", "apikey: " + env["EXPO_PUBLIC_SUPABASE_KEY"], url],
                         capture_output=True, text=True).stdout
    areas = json.loads(raw)
    if not isinstance(areas, list):
        raise SystemExit("Couldn't read the areas table. Has supabase/areas.sql been run? " + raw[:200])
    return areas


def area_at(areas, lat, lon):
    """The area a point is in, or None."""
    for a in areas:
        if a["s"] <= lat <= a["n"] and a["w"] <= lon <= a["e"]:
            return a
    return None
