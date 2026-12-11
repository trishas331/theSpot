"""Pick places people go out to (things to do, food & drink, shopping, self-care)
in the DMV, Baltimore, Delaware and New York from Overture Maps and write a CSV for Supabase
(Table Editor -> spots -> Import data from CSV).

Left out on purpose: offices, services, health care, schools, churches, car
places, gas stations, banks, grocery/convenience stores and fast-food chains.

Usage (needs the duckdb Python package):
  python scripts/overture_dmv.py dmv_places.parquet,balt_places.parquet,de_places.parquet places.csv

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

    # ---- Added Dec 2026: everything people go out to do, not only free/cheap ----
    # Food (every "..._restaurant" category is added below, except fast food)
    "restaurant": ("Restaurant", "Eat", None), "diner": ("Restaurant", "Eat", "$"),
    "gastropub": ("Restaurant", "Eat", "$$"), "delicatessen": ("Restaurant", "Eat", "$"),
    "salad_bar": ("Restaurant", "Eat", "$"), "tapas_bar": ("Restaurant", "Eat", "$$"),
    "soul_food": ("Restaurant", "Eat", "$$"), "pancake_house": ("Restaurant", "Eat", "$"),
    "bistro": ("Restaurant", "Eat", "$$"), "frozen_yogurt_shop": ("Dessert", "Eat", "$"),
    "gelato_shop": ("Dessert", "Eat", "$"), "gay_bar": ("Bar", "Drink", "$$"),
    "hotel_bar": ("Bar", "Drink", "$$"),
    "sandwich_shop": ("Restaurant", "Eat", "$"), "bagel_shop": ("Bakery", "Eat", "$"),
    "steakhouse": ("Restaurant", "Eat", "$$$"), "food_court": ("Restaurant", "Eat", "$"),
    "food_truck_stand": ("Food truck", "Eat", "$"), "food_truck": ("Food truck", "Eat", "$"),
    "coffee_shop": ("Cafe", "Eat", "$"), "cafe": ("Cafe", "Eat", "$"), "tea_room": ("Cafe", "Eat", "$"),
    "coffee_roastery": ("Cafe", "Eat", "$"), "bubble_tea_shop": ("Cafe", "Eat", "$"),
    "smoothie_juice_bar": ("Cafe", "Eat", "$"),
    "bakery": ("Bakery", "Eat", "$"), "donut_shop": ("Bakery", "Eat", "$"),
    "cupcake_shop": ("Bakery", "Eat", "$"), "patisserie_cake_shop": ("Bakery", "Eat", "$"),
    "ice_cream_shop": ("Dessert", "Eat", "$"), "dessert_shop": ("Dessert", "Eat", "$"),
    "frozen_yoghurt_shop": ("Dessert", "Eat", "$"), "candy_store": ("Dessert", "Eat", "$"),
    "chocolatier": ("Dessert", "Eat", "$"), "gelato": ("Dessert", "Eat", "$"),
    # Drinks & nightlife
    "bar": ("Bar", "Drink", None), "pub": ("Bar", "Drink", "$"), "sports_bar": ("Bar", "Drink", "$"),
    "cocktail_bar": ("Bar", "Drink", "$$"), "wine_bar": ("Bar", "Drink", "$$"), "lounge": ("Bar", "Drink", "$$"),
    "hookah_bar": ("Bar", "Drink", "$$"), "beer_bar": ("Bar", "Drink", "$"), "dive_bar": ("Bar", "Drink", "$"),
    "irish_pub": ("Bar", "Drink", "$"), "speakeasy": ("Bar", "Drink", "$$"), "brewpub": ("Brewery", "Drink", "$"),
    "night_club": ("Nightlife", "Drink", "$$"), "dance_club": ("Nightlife", "Drink", "$$"),
    # More things to do
    "golf_course": ("Golf", "Do", "$$"), "driving_range": ("Golf", "Do", "$"),
    "laser_tag": ("Games", "Do", "$$"), "go_kart_track": ("Games", "Do", "$$"),
    "go_kart_club": ("Games", "Do", "$$"), "paintball": ("Games", "Do", "$$"),
    "axe_throwing": ("Games", "Do", "$$"), "pool_billiards": ("Games", "Do", "$"),
    "pool_hall": ("Games", "Do", "$"), "casino": ("Games", "Do", "$$"),
    "virtual_reality_center": ("Games", "Do", "$$"), "bowling": ("Games", "Do", "$"),
    "yoga_studio": ("Fitness class", "Do", "$$"), "pilates_studio": ("Fitness class", "Do", "$$"),
    "dance_studio": ("Fitness class", "Do", "$$"), "barre_classes": ("Fitness class", "Do", "$$"),
    "cycling_classes": ("Fitness class", "Do", "$$"), "boxing_class": ("Fitness class", "Do", "$$"),
    "boxing_gym": ("Fitness class", "Do", "$$"),
    "stadium_arena": ("Sports", "Do", None), "baseball_stadium": ("Sports", "Do", None),
    "football_stadium": ("Sports", "Do", None), "campground": ("Camping", "Do", "$"),
    "playground": ("Park", "Do", "Free"),
    "performing_arts_venue": ("Theater", "Do", None),
    # Shopping
    "clothing_store": ("Clothing", "Shop", None), "womens_clothing_store": ("Clothing", "Shop", None),
    "mens_clothing_store": ("Clothing", "Shop", None), "childrens_clothing_store": ("Clothing", "Shop", None),
    "fashion_boutique": ("Boutique", "Shop", None), "shoe_store": ("Shoes", "Shop", None),
    "jewelry_store": ("Jewelry", "Shop", None), "fashion_accessories_store": ("Boutique", "Shop", None),
    "shopping_mall": ("Mall", "Shop", None), "shopping_center": ("Mall", "Shop", None),
    "outlet_store": ("Mall", "Shop", "$"), "department_store": ("Mall", "Shop", None),
    "gift_shop": ("Gifts", "Shop", None), "flowers_and_gifts_store": ("Gifts", "Shop", None),
    "florist": ("Gifts", "Shop", None), "beauty_supply_store": ("Beauty store", "Shop", None),
    "cosmetics_and_fragrance_store": ("Beauty store", "Shop", None),
    "home_goods_store": ("Home", "Shop", None), "toy_store": ("Toys & games", "Shop", None),
    "video_game_store": ("Toys & games", "Shop", None), "hobby_shop": ("Toys & games", "Shop", None),
    "sporting_goods_store": ("Sports gear", "Shop", None), "bike_store": ("Sports gear", "Shop", None),
    "arts_crafts_and_hobby_store": ("Art supplies", "Shop", None),
    "second_hand_store": ("Thrift", "Shop", "$"), "vintage_clothing_store": ("Thrift", "Shop", "$"),
    "consignment_store": ("Thrift", "Shop", "$"), "specialty_foods_store": ("Market", "Shop", None),
    # Self-care
    "hair_salon": ("Hair salon", "Self-care", None), "beauty_salon": ("Hair salon", "Self-care", None),
    "barber": ("Barber", "Self-care", "$"), "nail_salon": ("Nail salon", "Self-care", "$$"),
    "spa": ("Spa", "Self-care", "$$$"), "day_spa": ("Spa", "Self-care", "$$$"),
    "massage_therapy": ("Massage", "Self-care", "$$"), "massage": ("Massage", "Self-care", "$$"),
    "waxing": ("Beauty", "Self-care", "$$"), "eyebrow_service": ("Beauty", "Self-care", "$$"),
    "eyelash_service": ("Beauty", "Self-care", "$$"), "skin_care_and_makeup": ("Beauty", "Self-care", "$$"),
    "tanning_salon": ("Beauty", "Self-care", "$$"), "tattoo_and_piercing": ("Tattoo", "Self-care", "$$"),
}
# Every kind of food or drink place is kept: every *_restaurant category
# (thai_restaurant, fast_food_restaurant...) plus anything Overture files under
# these broad groups (delis, food stands, juice bars, tiki bars...).
FOOD_GROUPS = {
    "restaurant": ("Restaurant", "Eat", None), "casual_eatery": ("Restaurant", "Eat", "$"),
    "cafe": ("Cafe", "Eat", "$"), "coffee_shop": ("Cafe", "Eat", "$"),
    "smoothie_juice_bar": ("Cafe", "Eat", "$"), "dessert_shop": ("Dessert", "Eat", "$"),
    "bakery": ("Bakery", "Eat", "$"), "bar": ("Bar", "Drink", None),
    "lounge": ("Bar", "Drink", "$$"),
}
# Food shops worth a trip (not everyday grocery stores).
KEEP.update({
    "fast_food_restaurant": ("Fast food", "Eat", "$"),
    "cheese_shop": ("Food shop", "Shop", None), "custom_cakes_shop": ("Dessert", "Eat", "$$"),
    "pasta_store": ("Food shop", "Shop", None), "olive_oil_store": ("Food shop", "Shop", None),
    "seafood_market": ("Food shop", "Shop", None), "fishmonger": ("Food shop", "Shop", None),
    "butcher_shop": ("Food shop", "Shop", None), "honey_farm_shop": ("Food shop", "Shop", None),
    "pick_your_own_farm": ("Farm", "Do", "$"), "food_tour": ("Food tour", "Do", "$$"),
})
# In those groups but not somewhere you'd go to eat or drink.
SKIP_FOOD = {"airport_lounge", "internet_cafe", "food_and_drink"}

# historic_site is huge and includes roadside markers, so demand higher confidence.
MIN_CONF = 0.6
MIN_CONF_HISTORIC = 0.9


def main(src, out):
    # src can be one parquet file or several, comma-separated.
    files = ", ".join("'" + f + "'" for f in src.split(","))
    data = f"read_parquet([{files}], union_by_name = true)"
    con = duckdb.connect()
    con.execute("create temp table keep(cat text, label text, type text, price text)")
    con.executemany("insert into keep values (?,?,?,?)",
                    [(k, *v) for k, v in KEEP.items()])
    cats = [r[0] for r in con.execute(f"select distinct cat from {data} where cat like '%_restaurant'").fetchall()]
    extra = {c: ("Restaurant", "Eat", None) for c in cats if c not in KEEP}
    groups = ", ".join("'" + g + "'" for g in FOOD_GROUPS)
    for cat, basic in con.execute(
            f"select distinct cat, basic from {data} where basic in ({groups}) and cat is not null").fetchall():
        if cat not in KEEP and cat not in extra and cat not in SKIP_FOOD:
            extra[cat] = FOOD_GROUPS[basic]
    con.executemany("insert into keep values (?,?,?,?)", [(c, *v) for c, v in extra.items()])
    con.execute(f"""
    create temp table picked as
    select d.name, k.label as category, coalesce(d.city, '') as neighborhood,
           trim(concat_ws(', ', d.street, d.city, d.region)) as address,
           round(d.lat, 6) as lat, round(d.lon, 6) as lon,
           k.type, k.price, d.website as source_url,
           'overture' as source, d.id as source_id
    from {data} d join keep k on k.cat = d.cat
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
