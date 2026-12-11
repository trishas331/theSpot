// The areas theSpot covers. Each has a box (south, north, west, east edges),
// a starting view for the map, and a town to assume when someone types a
// place name with no city ("Ballston Quarter", "Katz's").
export const REGIONS = [
  {
    key: "dc",
    name: "DC area",
    short: "DC",
    covers: "DC, Maryland, Northern Virginia, Baltimore and Delaware",
    box: { S: 38.4, N: 39.95, W: -77.9, E: -74.95 },
    // Clarendon / Courthouse / Ballston, where the picks are densest.
    home: { latitude: 38.8875, longitude: -77.0935 },
    town: ", Arlington, VA",
  },
  {
    key: "ny",
    name: "New York",
    short: "NYC",
    covers: "the five boroughs, Jersey City, Hoboken, Newark and North Jersey",
    box: { S: 40.45, N: 41.1, W: -74.5, E: -73.65 },
    // Lower Manhattan: the Village, SoHo and the Lower East Side.
    home: { latitude: 40.7235, longitude: -73.995 },
    town: ", New York, NY",
  },
];

export const DEFAULT_REGION = REGIONS[0];

// Starting map view for a region, zoomed in enough to show places.
export function homeView(region) {
  return { ...region.home, latitudeDelta: 0.06, longitudeDelta: 0.06 };
}

// Which region a point ({latitude, longitude}) is in, or null if none.
export function regionAt(p) {
  if (!p) return null;
  return (
    REGIONS.find(
      ({ box }) =>
        p.latitude > box.S && p.latitude < box.N && p.longitude > box.W && p.longitude < box.E
    ) || null
  );
}

// Nominatim "viewbox" (west,north,east,south) that prefers results in one region.
export function viewbox(region) {
  const { box } = region;
  return `${box.W},${box.N},${box.E},${box.S}`;
}
