import { supabase } from "./supabase";
import { VIBES } from "./vibes";

// Two kinds of spots live in the same table:
//   featured: hand-picked / trending spots (source is empty). Few, always loaded.
//   places:   the big background layer from Overture Maps (source = 'overture').
//             Thousands, so only loaded for the area on screen or along a route.

// Zoomed out wider than this (degrees of latitude on screen), we skip the
// background layer: too many pins to be useful, and too many to draw.
export const PLACES_MAX_DELTA = 0.12;
const PLACES_LIMIT = 600;

// The database uses why_viral; the rest of the app uses whyViral.
const shape = (rows) => rows.map((r) => ({ ...r, whyViral: r.why_viral }));

export async function fetchFeatured() {
  // Skip one-time events that are already over.
  const { data, error } = await supabase
    .from("spots")
    .select("*")
    .is("source", null)
    .or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`);
  if (error) throw error;
  return shape(data);
}

// box: { south, north, west, east }
// With tens of thousands of places, the chosen filter and vibe are applied by the
// database, so "Self-care" or "Eat" always fills the map with matching places.
export async function fetchPlacesInBox(box, { filter = "All", vibe = "Any vibe" } = {}, limit = PLACES_LIMIT) {
  let query = supabase
    .from("spots")
    .select("*")
    .eq("source", "overture")
    .gte("lat", box.south)
    .lte("lat", box.north)
    .gte("lon", box.west)
    .lte("lon", box.east);
  if (filter === "Free") query = query.eq("price", "Free");
  else if (TYPES.includes(filter)) query = query.eq("type", filter);
  if (VIBES[vibe]) query = query.in("category", VIBES[vibe]);
  // source_id is a random-looking code, so sorting by it spreads places evenly
  // across the screen instead of bunching them in one corner.
  const { data, error } = await query.order("source_id").limit(limit);
  if (error) throw error;
  return shape(data);
}

export function regionToBox(r) {
  return {
    south: r.latitude - r.latitudeDelta / 2,
    north: r.latitude + r.latitudeDelta / 2,
    west: r.longitude - r.longitudeDelta / 2,
    east: r.longitude + r.longitudeDelta / 2,
  };
}

// Box around a list of {latitude, longitude} points, grown by `miles` on every side.
export function boxAround(points, miles) {
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const dLat = miles / 69;
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const dLon = miles / (69 * Math.cos((midLat * Math.PI) / 180));
  return {
    south: Math.min(...lats) - dLat,
    north: Math.max(...lats) + dLat,
    west: Math.min(...lons) - dLon,
    east: Math.max(...lons) + dLon,
  };
}

// Background places near a route. A long drive covers a big box, so we split the
// route into ~5-mile pieces and look up a small box around each piece.
export async function fetchPlacesAlongRoute(coords, miles, choices = {}) {
  const chunks = [];
  let start = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[start];
    const b = coords[i];
    const roughMiles = Math.hypot(b.latitude - a.latitude, b.longitude - a.longitude) * 60;
    if (roughMiles >= 5 || i === coords.length - 1) {
      chunks.push(coords.slice(start, i + 1));
      start = i;
    }
  }
  if (chunks.length === 0) chunks.push(coords);
  const results = await Promise.all(
    chunks.slice(0, 40).map((c) => fetchPlacesInBox(boxAround(c, miles), choices, 300))
  );
  const byId = new Map();
  results.flat().forEach((s) => byId.set(s.id, s));
  return [...byId.values()];
}

// Most-saved spots this week. Returns { counts: Map(id -> saves), spots: [...] }.
export async function fetchTrending() {
  const { data, error } = await supabase.rpc("trending");
  if (error) throw error;
  const counts = new Map(data.map((r) => [r.spot_id, Number(r.saves)]));
  if (counts.size === 0) return { counts, spots: [] };
  const { data: rows, error: e2 } = await supabase
    .from("spots")
    .select("*")
    .in("id", [...counts.keys()]);
  if (e2) throw e2;
  return { counts, spots: shape(rows) };
}

// Several spots by id (saved lists, friends, For you).
export async function fetchSpotsByIds(ids) {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from("spots").select("*").in("id", ids.slice(0, 300));
  if (error) throw error;
  return shape(data);
}

// One spot by id (for shared links like ?spot=123).
export async function fetchSpotById(id) {
  const { data, error } = await supabase.from("spots").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? shape([data])[0] : null;
}

// Filter chips. "Trending" and "Saved" are handled by the app (they swap in their own list),
// "Free" matches on price, and the rest match on type.
export const TRENDING = "🔥 Trending";
export const FOR_YOU = "✨ For you";
export const FRIENDS = "👥 Friends";
export const SAVED = "♡ Saved";
const TYPES = ["Eat", "Drink", "Do", "See", "Shop", "Self-care"];
export const FILTERS = ["All", TRENDING, FOR_YOU, FRIENDS, SAVED, "Free", ...TYPES];

export function matchesFilter(spot, filter) {
  if (["All", SAVED, TRENDING, FOR_YOU, FRIENDS].includes(filter)) return true;
  if (filter === "Free") return spot.price === "Free";
  return spot.type === filter;
}

// Spots added from the news in the last 3 weeks get a "🆕 In the news" badge.
const NEW_DAYS = 21;
export function isNew(spot) {
  return !!spot.added_at && Date.now() - new Date(spot.added_at).getTime() < NEW_DAYS * 864e5;
}

// "Sat, Dec 19" for one-time events, or null.
export function eventDate(spot) {
  if (!spot.starts_at) return null;
  return new Date(spot.starts_at).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
