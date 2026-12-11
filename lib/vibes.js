// "What's the vibe?" chips. Each vibe is a list of spot categories that fit it,
// so it works for every spot (featured or background) without extra data.
// A spot can also opt in directly with a `vibes` array, if one is ever added.
export const VIBES = {
  "Study spot": ["Library", "Cafe", "Bakery"],
  Date: [
    "Restaurant", "Bar", "Gallery", "Garden", "Theater", "Comedy", "Music",
    "Winery", "Make something", "Waterfront", "On the water", "Dessert", "Nightlife",
  ],
  Outdoors: [
    "Park", "Trail", "Outdoors", "Garden", "Plaza", "On the water",
    "Waterfront", "Landmark", "Animals",
  ],
  "Rainy day": [
    "Museum", "Gallery", "Library", "Games", "Movies", "Climbing", "Skating",
    "Books", "Records", "Theater", "Comedy", "Make something", "Cafe", "Bakery",
    "Mall", "Spa", "Fitness class", "Food shop",
  ],
  "With friends": [
    "Games", "Brewery", "Bar", "Skating", "Climbing", "Comedy", "Music",
    "Make something", "Market", "Thrift", "Restaurant", "On the water",
    "Nightlife", "Golf", "Dessert", "Sports", "Mall", "Fast food", "Food tour", "Farm",
  ],
  "Treat yourself": [
    "Hair salon", "Nail salon", "Barber", "Spa", "Massage", "Beauty", "Dessert",
    "Boutique", "Jewelry", "Bakery",
  ],
};

export const VIBE_NAMES = ["Any vibe", ...Object.keys(VIBES)];

export function matchesVibe(spot, vibe) {
  if (vibe === "Any vibe") return true;
  if (Array.isArray(spot.vibes) && spot.vibes.includes(vibe)) return true;
  return VIBES[vibe].includes(spot.category);
}
