import { Platform } from "react-native";
import * as Location from "expo-location";

// Turn text like "Ballston Quarter" or "4401 Wilson Blvd" into coordinates.
// Phones use the built-in geocoder; the web uses OpenStreetMap's Nominatim,
// because Location.geocodeAsync is not supported in browsers.
// Returns null if nothing is found.
export async function geocodeDestination(query) {
  if (Platform.OS === "web") return geocodeWeb(query);
  const results = await Location.geocodeAsync(query);
  if (results.length === 0) return null;
  return { latitude: results[0].latitude, longitude: results[0].longitude };
}

// Web geocoder. Results are biased toward the areas theSpot covers (DC area
// and New York) but not limited to them. Nominatim's free server allows about 1 request per second,
// which is fine for one search at a time.
async function geocodeWeb(query) {
  const url =
    "https://nominatim.openstreetmap.org/search?format=json&limit=1" +
    "&viewbox=-77.9,41.1,-73.65,38.4" +
    "&q=" + encodeURIComponent(query);
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Address search error (" + res.status + ")");
  const results = await res.json();
  if (!Array.isArray(results) || results.length === 0) return null;
  return {
    latitude: parseFloat(results[0].lat),
    longitude: parseFloat(results[0].lon),
  };
}

// Ask the OSRM routing service for a driving route between two points.
// Returns the route as a list of {latitude, longitude} points, plus distance and time.
export async function fetchRoute(from, to) {
  // OSRM expects longitude first, then latitude.
  const url =
    "https://router.project-osrm.org/route/v1/driving/" +
    `${from.longitude},${from.latitude};${to.longitude},${to.latitude}` +
    "?overview=full&geometries=geojson";
  const res = await fetch(url);
  if (!res.ok) throw new Error("Routing service error (" + res.status + ")");
  const json = await res.json();
  if (json.code !== "Ok" || !json.routes || json.routes.length === 0) {
    throw new Error("No route found");
  }
  const route = json.routes[0];
  return {
    // GeoJSON points are [longitude, latitude]; the map wants {latitude, longitude}.
    coordinates: route.geometry.coordinates.map(([lon, lat]) => ({
      latitude: lat,
      longitude: lon,
    })),
    distanceMiles: route.distance / 1609.34,
    durationMin: route.duration / 60,
  };
}
