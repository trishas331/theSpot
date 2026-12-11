"""Download one area's places from Overture Maps (free, open map data).

Usage (needs the duckdb Python package):
  python scripts/fetch_overture.py <area key> [release]
  e.g. python scripts/fetch_overture.py boston

The area's box comes from the areas table (supabase/areas.sql). Writes
<key>_places.parquet; then run overture_places.py on it to pick the places
people go out to and make the CSV to upload.
"""
import sys

import duckdb

from areas import load_areas

RELEASE = "2026-11-18.0"  # newer ones: https://docs.overturemaps.org/release/latest/

key = sys.argv[1]
release = sys.argv[2] if len(sys.argv) > 2 else RELEASE
area = next((a for a in load_areas() if a["key"] == key), None)
if not area:
    raise SystemExit(f"No area called {key!r} in the areas table.")

out = f"{key}_places.parquet"
con = duckdb.connect()
con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
con.execute(f"""
COPY (SELECT id, names.primary AS name, taxonomy.primary AS cat, basic_category AS basic,
             confidence, addresses[1].freeform AS street, addresses[1].locality AS city,
             addresses[1].region AS region, websites[1] AS website,
             bbox.xmin AS lon, bbox.ymin AS lat
      FROM read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*',
                        hive_partitioning=1)
      WHERE bbox.xmin BETWEEN {area['w']} AND {area['e']}
        AND bbox.ymin BETWEEN {area['s']} AND {area['n']})
TO '{out}';
""")
print(out, con.execute(f"select count(*) from '{out}'").fetchone()[0], "places")
