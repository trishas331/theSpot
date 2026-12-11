import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
} from "react-native";
import MapView, { Marker, Polyline } from "./components/MapWrapper";
import * as Location from "expo-location";
import {
  fetchFeatured,
  fetchPlacesInBox,
  regionToBox,
  PLACES_MAX_DELTA,
  FILTERS,
  SAVED,
  TRENDING,
  fetchTrending,
  isNew,
  eventDate,
  matchesFilter,
  fetchSpotById,
} from "./lib/spots";
import { VIBE_NAMES, matchesVibe } from "./lib/vibes";
import { useSaved } from "./lib/saved";
import SpotActions, { SaveButton } from "./components/SpotActions";
import PlanTrip from "./components/PlanTrip";
import { track } from "./lib/track";
import SubmitSpot from "./components/SubmitSpot";
import Terms from "./components/Terms";
import RouteSearch, { RouteResults } from "./components/RoutePanel";

// Vertical layout of the floating controls (two rows of chips, then buttons).
const TOP = Platform.OS === "ios" ? 60 : 40;
const ROW = 44;

// Where the map opens: the Clarendon / Courthouse / Ballston corridor,
// where the seed data is densest.
const INITIAL_REGION = {
  latitude: 38.8875,
  longitude: -77.0935,
  latitudeDelta: 0.06,
  longitudeDelta: 0.06,
};

// Straight-line distance between two lat/lon points, in miles (haversine formula).
function distanceMiles(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 3958.8; // Earth's radius in miles
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// Ask for the user's location. Returns { latitude, longitude } or null.
// Never throws: the app still works without location, just without distances.
async function getLocation() {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== "granted") return null;
    const pos = await Location.getCurrentPositionAsync({});
    return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  } catch (e) {
    console.warn("Could not get location:", e?.message);
    return null;
  }
}

export default function App() {
  const mapRef = useRef(null);
  const [selected, setSelected] = useState(null); // the spot whose card is open
  const [filter, setFilter] = useState("All");
  const [vibe, setVibe] = useState("Any vibe");
  const [trendCounts, setTrendCounts] = useState(new Map()); // spot id -> saves this week
  const [trendSpots, setTrendSpots] = useState([]);
  // Keep trending numbers in step with this device's own taps.
  const onSaveChange = useCallback((spot, nowSaved) => {
    setTrendCounts((prev) => {
      const next = new Map(prev);
      const n = Math.max(0, (next.get(spot.id) || 0) + (nowSaved ? 1 : -1));
      if (n === 0) next.delete(spot.id);
      else next.set(spot.id, n);
      return next;
    });
    if (nowSaved) {
      setTrendSpots((prev) => (prev.some((s) => s.id === spot.id) ? prev : [...prev, spot]));
    }
  }, []);
  const { saved, toggle: toggleSaved, isSaved } = useSaved(onSaveChange);

  // Load this week's most-saved spots once, when the app opens.
  useEffect(() => {
    fetchTrending()
      .then(({ counts, spots }) => {
        setTrendCounts(counts);
        setTrendSpots(spots);
      })
      .catch((e) => console.warn("Could not load trending:", e?.message));
  }, []);
  const [userLoc, setUserLoc] = useState(null); // { latitude, longitude } or null
  const [spots, setSpots] = useState([]); // featured (trending) spots, all loaded at start
  const [places, setPlaces] = useState([]); // background places for the area on screen
  const [zoomedOut, setZoomedOut] = useState(false);
  const placesRequest = useRef(0);
  const lastRegion = useRef(null); // where the map was when it last stopped moving
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [showRoute, setShowRoute] = useState(false);
  const [showPlan, setShowPlan] = useState(false);
  // ...?terms in the web address opens the Terms & Privacy page.
  const [showTerms, setShowTerms] = useState(
    () => Platform.OS === "web" && new URLSearchParams(window.location.search).has("terms")
  );
  const [route, setRoute] = useState(null); // active route, or null

  // Count one "app open" per visit (anonymous).
  useEffect(() => {
    track("app_open", { detail: Platform.OS });
  }, []);

  // Load the featured spots once, when the app opens.
  useEffect(() => {
    fetchFeatured()
      .then(setSpots)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  // When the map stops moving, load background places for that area
  // (only when zoomed in enough for them to be useful).
  async function onRegionChange(region) {
    lastRegion.current = region;
    const tooFar = region.latitudeDelta > PLACES_MAX_DELTA;
    setZoomedOut(tooFar);
    if (!tooFar) loadPlaces(region, filter, vibe);
  }

  const loadPlaces = useCallback(async (region, f, v) => {
    const req = ++placesRequest.current; // ignore answers to older requests
    try {
      const found = await fetchPlacesInBox(regionToBox(region), { filter: f, vibe: v });
      if (req === placesRequest.current) setPlaces(found);
    } catch (e) {
      console.warn("Could not load places:", e?.message);
    }
  }, []);

  // A new filter or vibe reloads the places on screen to match it.
  useEffect(() => {
    const region = lastRegion.current;
    if (region && region.latitudeDelta <= PLACES_MAX_DELTA) loadPlaces(region, filter, vibe);
  }, [filter, vibe, loadPlaces]);

  // Shared links look like ...?spot=123: open that spot when the app starts (web).
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const id = new URLSearchParams(window.location.search).get("spot");
    if (!id) return;
    fetchSpotById(id)
      .then((spot) => {
        if (!spot) return;
        setSelected(spot);
        setTimeout(() => {
          mapRef.current?.animateToRegion(
            { latitude: spot.lat, longitude: spot.lon, latitudeDelta: 0.02, longitudeDelta: 0.02 },
            600
          );
        }, 800); // after the first "fit all pins" zoom
      })
      .catch(() => {});
  }, []);

  // Ask for location once when the app opens; Route asks again if this didn't work.
  useEffect(() => {
    getLocation().then((loc) => loc && setUserLoc(loc));
  }, []);

  async function locateUser() {
    const loc = await getLocation();
    if (loc) setUserLoc(loc);
    return loc;
  }

  const keep = (s) => matchesFilter(s, filter) && matchesVibe(s, vibe);
  const showingSaved = filter === SAVED;
  const showingTrending = filter === TRENDING;
  const savesOf = (spot) => trendCounts.get(spot.id) || 0;

  // What's on the map: saved spots only, or featured spots + nearby places.
  const mapSpots = useMemo(() => {
    if (showingSaved) return saved.filter((s) => matchesVibe(s, vibe));
    if (showingTrending) {
      // Most-saved this week, plus spots that just made the local news.
      const hot = trendSpots.filter((s) => trendCounts.get(s.id) > 0);
      const news = spots.filter((s) => isNew(s) && !hot.some((h) => h.id === s.id));
      return [...hot, ...news].filter((s) => matchesVibe(s, vibe));
    }
    const featured = spots.filter(keep);
    const nearby = zoomedOut ? [] : places.filter(keep);
    return [...nearby, ...featured]; // featured last so their pins draw on top
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spots, places, saved, trendSpots, trendCounts, filter, vibe, zoomedOut]);

  // The route list follows the same filters ("free + outdoors along my drive").
  const routeSpots = useMemo(
    () => (route ? route.spots
          .filter(keep)
          .filter((s) => !showingSaved || isSaved(s))
          .filter((s) => !showingTrending || savesOf(s) > 0 || isNew(s)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [route, filter, vibe, saved, trendCounts]
  );

  // Once spots load, zoom the map to fit all the pins.
  useEffect(() => {
    if (!mapRef.current || spots.length === 0) return;
    mapRef.current.fitToCoordinates(
      spots.map((s) => ({ latitude: s.lat, longitude: s.lon })),
      {
        edgePadding: { top: 200, right: 60, bottom: 220, left: 60 },
        animated: false,
      }
    );
  }, [spots]);

  // Zoom to the route when one is set; zoom back out to all spots when cleared.
  useEffect(() => {
    if (!mapRef.current) return;
    const points = route
      ? route.coordinates
      : spots.map((s) => ({ latitude: s.lat, longitude: s.lon }));
    if (points.length === 0) return;
    mapRef.current.fitToCoordinates(points, {
      edgePadding: { top: 200, right: 60, bottom: route ? 340 : 220, left: 60 },
      animated: true,
    });
  }, [route]);

  function pickFilter(f) {
    setFilter(f);
    track("filter", { detail: f });
    setSelected(null); // close the card so it can't show a spot that's now hidden
  }

  function pickVibe(v) {
    setVibe(v);
    track("vibe", { detail: v });
    setSelected(null);
  }

  function goToMe() {
    if (!userLoc || !mapRef.current) return;
    mapRef.current.animateToRegion(
      { ...userLoc, latitudeDelta: 0.02, longitudeDelta: 0.02 },
      600
    );
  }

  const selectedDistance =
    selected && userLoc
      ? distanceMiles(
          userLoc.latitude,
          userLoc.longitude,
          selected.lat,
          selected.lon
        )
      : null;

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={INITIAL_REGION}
        showsUserLocation
        onPress={() => setSelected(null)}
        onRegionChangeComplete={onRegionChange}
      >
        {route && (
          <Polyline coordinates={route.coordinates} strokeWidth={4} strokeColor="#2563eb" />
        )}
        {(route ? routeSpots : mapSpots).map((spot) => (
          <Marker
            key={spot.id}
            coordinate={{ latitude: spot.lat, longitude: spot.lon }}
            onPress={(e) => {
              e.stopPropagation(); // don't let the map's onPress close the card
              setSelected(spot);
              track("spot_open", { spotId: spot.id, detail: "map" });
            }}
          />
        ))}
      </MapView>

      {/* Row 1: what's the vibe?  Row 2: Saved, Free, Eat, Drink, Do, See, Shop */}
      <ChipRow top={TOP} options={VIBE_NAMES} value={vibe} onPick={pickVibe} />
      <ChipRow top={TOP + ROW} options={FILTERS} value={filter} onPick={pickFilter} />

      {(loading || error || (zoomedOut && !route && !showingSaved && !showingTrending) ||
        (showingSaved && saved.length === 0) ||
        (showingTrending && mapSpots.length === 0)) && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            {loading
              ? "Loading spots..."
              : error
                ? `Couldn't load spots: ${error}`
                : showingSaved
                  ? "Tap ♡ on any spot to save it here"
                  : showingTrending
                    ? "Nothing trending for this vibe yet. Save spots with ♡!"
                  : "Zoom in to see parks, museums & more"}
          </Text>
        </View>
      )}

      {/* Credit for the background place data (required by its license). */}
      {Platform.OS !== "web" && (
        <Text style={styles.credit}>
          Anonymous usage stats, no accounts · Places: Overture Maps Foundation · OpenStreetMap
        </Text>
      )}

      {/* Terms & Privacy */}
      <TouchableOpacity style={styles.termsLink} onPress={() => setShowTerms(true)}>
        <Text style={styles.termsText}>Terms & Privacy</Text>
      </TouchableOpacity>
      <Terms visible={showTerms} onClose={() => setShowTerms(false)} />

      {/* Jump to my location */}
      {userLoc && (
        <TouchableOpacity style={styles.locateBtn} onPress={goToMe}>
          <Text style={styles.locateText}>Near me</Text>
        </TouchableOpacity>
      )}

      {/* Suggest a spot */}
      <TouchableOpacity
        style={styles.addBtn}
        onPress={() => {
          setShowSubmit(true);
          track("submit_open");
        }}
      >
        <Text style={styles.locateText}>+ Add a spot</Text>
      </TouchableOpacity>
      <SubmitSpot visible={showSubmit} onClose={() => setShowSubmit(false)} />

      {/* Route-based discovery */}
      <TouchableOpacity
        style={[styles.addBtn, { top: TOP + 2 * ROW + 100 }]}
        onPress={() => setShowRoute(true)}
      >
        <Text style={styles.locateText}>Route</Text>
      </TouchableOpacity>
      <RouteSearch
        visible={showRoute}
        onClose={() => setShowRoute(false)}
        userLoc={userLoc}
        requestLocation={locateUser}
        spots={spots}
        filter={filter}
        vibe={vibe}
        onRoute={(r) => {
          track("route", { detail: `${r.spots.length} spots` });
          setSelected(null);
          setRoute(r);
        }}
      />
      {route && (
        <RouteResults
          route={{ ...route, spots: routeSpots }}
          isSaved={isSaved}
          onToggleSave={toggleSaved}
          selected={selected}
          onSelect={(s) => {
            setSelected(s);
            track("spot_open", { spotId: s.id, detail: "route" });
          }}
          onClear={() => {
            setRoute(null);
            setSelected(null);
          }}
        />
      )}

      {/* AI trip planner */}
      {!selected && !route && (
        <TouchableOpacity style={styles.planBtn} onPress={() => setShowPlan(true)}>
          <Text style={styles.planText}>✨ Plan my trip</Text>
        </TouchableOpacity>
      )}
      <PlanTrip
        visible={showPlan}
        onClose={() => setShowPlan(false)}
        onPickSpot={(spot) => {
          setSelected(spot);
          track("spot_open", { spotId: spot.id, detail: "plan" });
          mapRef.current?.animateToRegion(
            { latitude: spot.lat, longitude: spot.lon, latitudeDelta: 0.02, longitudeDelta: 0.02 },
            600
          );
        }}
      />

      {/* Detail card for the tapped spot */}
      {selected && !route && (
        <View style={styles.card}>
          <View style={styles.cardHead}>
            <Text style={styles.cardTitle}>{selected.name}</Text>
            <SaveButton saved={isSaved(selected)} onPress={() => toggleSaved(selected)} />
          </View>
          <Text style={styles.cardMeta}>
            {[selected.category, selected.price, selected.neighborhood]
              .filter(Boolean)
              .join(" · ")}
            {selectedDistance !== null
              ? ` · ${selectedDistance.toFixed(1)} mi away`
              : ""}
          </Text>
          {selected.whyViral && <Text style={styles.cardWhy}>{selected.whyViral}</Text>}
          {(isNew(selected) || eventDate(selected)) && (
            <Text style={styles.cardTrend}>
              {[eventDate(selected) && `📅 ${eventDate(selected)}`, isNew(selected) && "🆕 In the news"]
                .filter(Boolean)
                .join("  ·  ")}
            </Text>
          )}
          {savesOf(selected) > 0 && (
            <Text style={styles.cardTrend}>
              🔥 {savesOf(selected)} save{savesOf(selected) === 1 ? "" : "s"} this week
            </Text>
          )}
          <Text style={styles.cardAddress}>{selected.address}</Text>
          <SpotActions spot={selected} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  chipBar: {
    position: "absolute",
    left: 0,
    right: 0,
    paddingHorizontal: 12,
  },
  chip: {
    backgroundColor: "white",
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  chipActive: { backgroundColor: "#111" },
  chipText: { fontSize: 14, fontWeight: "600", color: "#111" },
  chipTextActive: { color: "white" },
  banner: {
    position: "absolute",
    top: TOP + 2 * ROW + 6,
    left: 16,
    backgroundColor: "white",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    elevation: 3,
  },
  bannerText: { fontSize: 13, color: "#111" },
  locateBtn: {
    position: "absolute",
    right: 16,
    top: TOP + 2 * ROW + 6,
    backgroundColor: "white",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  locateText: { fontWeight: "600", color: "#111" },
  addBtn: {
    position: "absolute",
    left: 16,
    top: TOP + 2 * ROW + 54,
    backgroundColor: "white",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    elevation: 3,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
  },
  card: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 40,
    backgroundColor: "white",
    borderRadius: 16,
    padding: 16,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  planBtn: {
    position: "absolute",
    alignSelf: "center",
    bottom: 40,
    backgroundColor: "#e11d48",
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 28,
    elevation: 6,
    shadowColor: "#000",
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  planText: { color: "white", fontSize: 16, fontWeight: "700" },
  termsLink: {
    position: "absolute",
    left: 8,
    bottom: Platform.OS === "web" ? 8 : 24,
    backgroundColor: "rgba(255,255,255,0.8)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  termsText: { fontSize: 11, color: "#555", textDecorationLine: "underline" },
  credit: {
    position: "absolute",
    left: 8,
    bottom: 8,
    fontSize: 9,
    color: "#555",
    backgroundColor: "rgba(255,255,255,0.7)",
    paddingHorizontal: 4,
  },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { fontSize: 20, fontWeight: "700", color: "#111", flex: 1, marginRight: 8 },
  cardMeta: { fontSize: 13, color: "#666", marginTop: 2, marginBottom: 8 },
  cardWhy: { fontSize: 14, color: "#222", lineHeight: 20 },
  cardTrend: { fontSize: 13, fontWeight: "600", color: "#e11d48", marginTop: 8 },
  cardAddress: { fontSize: 12, color: "#888", marginTop: 8 },
});

// One horizontally scrolling row of filter chips.
function ChipRow({ top, options, value, onPick }) {
  return (
    <View style={[styles.chipBar, { top }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {options.map((o) => (
          <TouchableOpacity
            key={o}
            onPress={() => onPick(o)}
            style={[styles.chip, value === o && styles.chipActive]}
          >
            <Text style={[styles.chipText, value === o && styles.chipTextActive]}>{o}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
}
