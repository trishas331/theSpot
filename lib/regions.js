import { useEffect, useState } from "react";
import { supabase } from "./supabase";

// The areas (cities) theSpot covers. The real list lives in the database
// (supabase/areas.sql), so adding a city needs no app update. The two below
// are only a fallback for when the list can't load (offline, first launch).
const BUILT_IN = [
  {
    key: "dc",
    name: "DC area",
    short: "DC",
    covers: "DC, Maryland, Northern Virginia, Baltimore and Delaware",
    box: { S: 38.4, N: 39.95, W: -77.9, E: -74.95 },
    home: { latitude: 38.8875, longitude: -77.0935 },
    town: ", Arlington, VA",
  },
  {
    key: "ny",
    name: "New York",
    short: "NYC",
    covers: "the five boroughs, Jersey City, Hoboken, Newark and North Jersey",
    box: { S: 40.45, N: 41.1, W: -74.5, E: -73.65 },
    home: { latitude: 40.7235, longitude: -73.995 },
    town: ", New York, NY",
  },
];

let areas = BUILT_IN;
export const DEFAULT_REGION = BUILT_IN[0];

// A database row -> the shape the app uses.
const fromRow = (r) => ({
  key: r.key,
  name: r.name,
  short: r.short,
  covers: r.covers,
  box: { S: r.s, N: r.n, W: r.w, E: r.e },
  home: { latitude: r.home_lat, longitude: r.home_lon },
  town: r.town,
});

// Load the list once; every screen that calls useAreas() gets it.
let loading = null;
function loadAreas() {
  loading ??= supabase
    .from("areas")
    .select("*")
    .eq("active", true)
    .order("sort")
    .then(({ data, error }) => {
      if (!error && data?.length) areas = data.map(fromRow);
      return areas;
    })
    .catch(() => areas);
  return loading;
}

// All areas, as React state (starts with the built-in list, then the real one).
export function useAreas() {
  const [list, setList] = useState(areas);
  useEffect(() => {
    let live = true;
    loadAreas().then((l) => live && setList(l));
    return () => {
      live = false;
    };
  }, []);
  return list;
}

// Starting map view for an area, zoomed in enough to show places.
export function homeView(area) {
  return { ...area.home, latitudeDelta: 0.06, longitudeDelta: 0.06 };
}

// Which area a point ({latitude, longitude}) is in, or null if none.
// Uses the latest list from the database unless you pass one.
export function regionAt(p, list = areas) {
  if (!p) return null;
  return (
    list.find(
      ({ box }) =>
        p.latitude > box.S && p.latitude < box.N && p.longitude > box.W && p.longitude < box.E
    ) || null
  );
}

// Nominatim "viewbox" (west,north,east,south) that prefers results in one area.
export function viewbox(area) {
  const { box } = area;
  return `${box.W},${box.N},${box.E},${box.S}`;
}
