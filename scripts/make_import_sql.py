"""Step 2 of the link importer: turn reviewed places into SQL for Supabase.

Input: a JSON list (default import/places.json) that Claude writes from the
captions, one object per place:
  {"name": ..., "search": "what to look up on the map",
   "category": "Cafe", "neighborhood": "Clarendon",
   "type": "Eat|Drink|Do|See|Shop", "price": "Free|$|$$|$$$" or null,
   "why_viral": "one short line", "source_url": "link to the post",
   optional: "lat"/"lon" (skip the map lookup), "address",
             "starts_at"/"ends_at" (ISO time, for one-time events)}

Each place is looked up on the map (OpenStreetMap). Places outside the areas or
not found are listed so they can be fixed by hand, and left out of the SQL.

Output: SQL that adds the places as featured spots (skips names already there).
Usage:  python3 scripts/make_import_sql.py [import/places.json] [supabase/imports/<name>.sql]
"""
import json
import subprocess
import sys
import time
import urllib.parse

src = sys.argv[1] if len(sys.argv) > 1 else "import/places.json"
out = sys.argv[2] if len(sys.argv) > 2 else "supabase/imports/import.sql"

# The areas theSpot covers (same boxes as lib/regions.js): (S, N, W, E)
AREAS = [(38.4, 39.95, -77.9, -74.95),   # DC area + Baltimore + Delaware
         (40.45, 41.1, -74.5, -73.65)]   # New York City + North Jersey
VIEWBOX = "-77.9,41.1,-73.65,38.4"  # search results prefer this box (spans both)


def geocode(q):
    url = ("https://nominatim.openstreetmap.org/search?format=json&limit=1"
           f"&viewbox={VIEWBOX}&q=" + urllib.parse.quote(q))
    for attempt in range(4):
        raw = subprocess.run(["curl", "-s", "--max-time", "20", "-A", "theSpot-import/1.0", url],
                             capture_output=True, text=True).stdout
        try:
            d = json.loads(raw)
            return d[0] if d else None
        except ValueError:
            time.sleep(3 + attempt * 3)
    return None


def q(v):
    return "null" if v is None else "'" + str(v).replace("'", "''") + "'"


places = json.load(open(src))
rows, problems = [], []
for p in places:
    if p.get("lat") is not None:
        lat, lon, found = p["lat"], p["lon"], p.get("address", "(given)")
    else:
        g = geocode(p["search"])
        time.sleep(1.6)  # the free map service allows about one lookup per second
        if not g:
            problems.append(f"NOT FOUND   {p['name']}  (searched: {p['search']})")
            continue
        lat, lon, found = float(g["lat"]), float(g["lon"]), g["display_name"]
    if not any(S <= lat <= N and W <= lon <= E for S, N, W, E in AREAS):
        problems.append(f"OUTSIDE     {p['name']}  -> {found[:70]}")
        continue
    addr = p.get("address") or ", ".join(found.split(", ")[:3])
    print("OK  ", p["name"], "->", found[:70])
    rows.append(f"  ({q(p['name'])}, {q(p['category'])}, {q(p.get('neighborhood'))}, {q(addr)}, "
                f"{lat:.6f}, {lon:.6f}, {q(p.get('why_viral'))}, {q(p['type'])}, "
                f"{q(p.get('price'))}, {q(p.get('source_url'))}, "
                f"{q(p.get('starts_at'))}::timestamptz, {q(p.get('ends_at'))}::timestamptz)")

for line in problems:
    print(line)

if rows:
    sql = ("-- Featured spots from the link importer. Safe to run twice.\n"
           "insert into spots (name, category, neighborhood, address, lat, lon, why_viral, type, price, source_url,\n"
           "                   starts_at, ends_at, added_at)\n"
           "select *, now() from (values\n" + ",\n".join(rows) + "\n"
           ") as v(name, category, neighborhood, address, lat, lon, why_viral, type, price, source_url,\n"
           "       starts_at, ends_at)\n"
           "where not exists (select 1 from spots s where s.name = v.name and s.source is null);\n")
    import os
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    open(out, "w").write(sql)
    print(f"\nWrote {len(rows)} places to {out}")
