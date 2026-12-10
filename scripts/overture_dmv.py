"""Pick fun / free / cheap places in the DMV from Overture Maps and write a CSV
for Supabase (Table Editor -> spots -> Import data from CSV).

Usage (needs the duckdb Python package):
  python scripts/overture_dmv.py dmv_places.parquet supabase/overture_dmv.csv

dmv_places.parquet is the DMV slice of Overture's places data, release 2026-11-18.0,
bbox lon -77.75..-76.75, lat 38.55..39.35 (see the query at the bottom of this file).
"""
import sys
import duckdb

# Overture taxonomy.primary -> (our category label, type, price or None if it varies)
KEEP = {
    # Outdoors (free)
    "park": ("Park", "Do", "Free"), "national_park": ("Park", "Do", "Free"),
    "state_park": ("Park", "Do", "Free"), "dog_park": ("Park", "Do", "Free"),
    "skate_park": ("Park", "Do", "Free"), "disc_golf_course": ("Park", "Do", "Free"),
    "hiking_trail": ("Trail", "Do", "Free"), "mountain_bike_trail": ("Trail", "Do", "Free"),
    "lake": ("Outdoors", "Do", "Free"), "beach": ("Outdoors", "Do", "Free"),
    "botanical_garden": ("Garden", "See", "Free"), "garden": ("Garden", "See", "Free"),
    "community_garden": ("Garden", "See", "Free"), "public_plaza": ("Plaza", "Do", "Free"),
    "wildlife_sanctuary": ("Outdoors", "See", "Free"),
    # Landmarks & culture
    "monument": ("Landmark", "See", "Free"), "memorial_site": ("Landmark", "See", "Free"),
    "memorial_park": ("Landmark", "See", "Free"),
    "museum": ("Museum", "See", None), "history_museum": ("Museum", "See", None),
    "art_museum": ("Museum", "See", None), "science_museum": ("Museum", "See", None),
    "childrens_museum": ("Museum", "See", None), "national_museum": ("Museum", "See", "Free"),
    "community_museum": ("Museum", "See", None), "contemporary_art_museum": ("Museum", "See", None),
    "modern_art_museum": ("Museum", "See", None), "aviation_museum": ("Museum", "See", None),
    "art_gallery": ("Gallery", "See", "Free"), "library": ("Library", "Do", "Free"),
    "observatory": ("Museum", "See", None), "planetarium": ("Museum", "See", None),
    # Things to do
    "music_venue": ("Music", "Do", None), "jazz_and_blues_venue": ("Music", "Do", None),
    "karaoke_venue": ("Music", "Do", "$"), "comedy_club": ("Comedy", "Do", "$$"),
    "theatre_venue": ("Theater", "Do", None), "movie_theater": ("Movies", "Do", "$"),
    "drive_in_theater": ("Movies", "Do", "$"), "arcade": ("Games", "Do", "$"),
    "bowling_alley": ("Games", "Do", "$"), "escape_room": ("Games", "Do", "$$"),
    "miniature_golf_course": ("Games", "Do", "$"), "ice_skating_rink": ("Skating", "Do", "$"),
    "roller_skating_rink": ("Skating", "Do", "$"), "skating_rink": ("Skating", "Do", "$"),
    "trampoline_park": ("Games", "Do", "$$"), "rock_climbing_spot": ("Climbing", "Do", "$$"),
    "amusement_park": ("Games", "Do", "$$"), "zoo": ("Animals", "See", None),
    "aquarium": ("Animals", "See", None), "petting_zoo": ("Animals", "See", "$"),
    "canoe_and_kayak_hire_service": ("On the water", "Do", "$$"), "boat_tour": ("On the water", "Do", "$$"),
    "paint_and_sip_venue": ("Make something", "Do", "$$"), "glass_blowing_venue": ("Make something", "Do", "$$"),
    "cooking_classes": ("Make something", "Do", "$$"),
    "winery": ("Winery", "Drink", "$$"), "brewery": ("Brewery", "Drink", "$"),
    "beer_garden": ("Bar", "Drink", "$"),
    # Cheap shopping
    "bookstore": ("Books", "Shop", None), "used_bookstore": ("Books", "Shop", "$"),
    "comic_books_store": ("Books", "Shop", None), "vinyl_record_store": ("Records", "Shop", None),
    "second_hand_clothing_store": ("Thrift", "Shop", "$"), "antique_store": ("Thrift", "Shop", None),
    "flea_market": ("Market", "Shop", "$"), "farmers_market": ("Market", "Shop", "$"),
    "public_market": ("Market", "Shop", "$"), "market": ("Market", "Shop", "$"),
    "night_market": ("Market", "Shop", "$"), "holiday_market": ("Market", "Shop", "$"),
}

# historic_site is huge and includes roadside markers, so demand higher confidence.
MIN_CONF = 0.6
MIN_CONF_HISTORIC = 0.9


def main(src, out):
    con = duckdb.connect()
    con.execute("create temp table keep(cat text, label text, type text, price text)")
    con.executemany("insert into keep values (?,?,?,?)",
                    [(k, *v) for k, v in KEEP.items()])
    con.execute(f"""
    create temp table picked as
    select d.name, k.label as category, coalesce(d.city, '') as neighborhood,
           trim(concat_ws(', ', d.street, d.city, d.region)) as address,
           round(d.lat, 6) as lat, round(d.lon, 6) as lon,
           k.type, k.price, d.website as source_url,
           'overture' as source, d.id as source_id
    from read_parquet('{src}') d join keep k on k.cat = d.cat
    where d.name is not null and length(d.name) between 2 and 100
      and d.confidence >= case when d.cat = 'historic_site' then {MIN_CONF_HISTORIC} else {MIN_CONF} end
    qualify row_number() over (partition by lower(d.name), round(d.lat, 3), round(d.lon, 3)
                               order by d.confidence desc) = 1
    """)
    print("total:", con.execute("select count(*) from picked").fetchone()[0])
    for r in con.execute("select type, category, count(*) n from picked group by all order by type, n desc").fetchall():
        print(" ", r)
    con.execute(f"copy picked to '{out}' (header, delimiter ',')")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])

# How dmv_places.parquet was made (DuckDB with httpfs + spatial):
#   SET s3_region='us-west-2';
#   COPY (SELECT id, names.primary AS name, taxonomy.primary AS cat, basic_category AS basic,
#                confidence, addresses[1].freeform AS street, addresses[1].locality AS city,
#                addresses[1].region AS region, websites[1] AS website,
#                bbox.xmin AS lon, bbox.ymin AS lat
#         FROM read_parquet('s3://overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/*',
#                           hive_partitioning=1)
#         WHERE bbox.xmin BETWEEN -77.75 AND -76.75 AND bbox.ymin BETWEEN 38.55 AND 39.35)
#   TO 'dmv_places.parquet';
