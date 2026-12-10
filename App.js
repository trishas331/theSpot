import { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
} from "react-native";
import MapView, { Marker, Polyline } from "./MapWrapper";
import * as Location from "expo-location";
import {
  fetchFeatured,
  fetchPlacesInBox,
  regionToBox,
  PLACES_MAX_DELTA,
  FILTERS,
  matchesFilter,
} from "./lib/spots";
import SubmitSpot from "./SubmitSpot";
import RouteSearch, { RouteResults } from "./RoutePanel";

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
  const [userLoc, setUserLoc] = useState(null); // { latitude, longitude } or null
  const [spots, setSpots] = useState([]); // featured (trending) spots, all loaded at start
  const [places, setPlaces] = useState([]); // background places for the area on screen
  const [zoomedOut, setZoomedOut] = useState(false);
  const placesRequest = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showSubmit, setShowSubmit] = useState(false);
  const [showRoute, setShowRoute] = useState(false);
  const [route, setRoute] = useState(null); // active route, or null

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
    const tooFar = region.latitudeDelta > PLACES_MAX_DELTA;
    setZoomedOut(tooFar);
    if (tooFar) return;
    const req = ++placesRequest.current; // ignore answers to older requests
    try {
      const found = await fetchPlacesInBox(regionToBox(region));
      if (req === placesRequest.current) setPlaces(found);
    } catch (e) {
      console.warn("Could not load places:", e?.message);
    }
  }

  // Ask for location once when the app opens; Route asks again if this didn't work.
  useEffect(() => {
    getLocation().then((loc) => loc && setUserLoc(loc));
  }, []);

  async function locateUser() {
    const loc = await getLocation();
    if (loc) setUserLoc(loc);
    return loc;
  }

  const visibleSpots = useMemo(
    () => spots.filter((s) => matchesFilter(s, filter)),
    [spots, filter]
  );
  const visiblePlaces = useMemo(
    () => (zoomedOut ? [] : places.filter((s) => matchesFilter(s, filter))),
    [places, filter, zoomedOut]
  );

  // Once spots load, zoom the map to fit all the pins.
  useEffect(() => {
    if (!mapRef.current || spots.length === 0) return;
    mapRef.current.fitToCoordinates(
      spots.map((s) => ({ latitude: s.lat, longitude: s.lon })),
      {
        edgePadding: { top: 140, right: 60, bottom: 220, left: 60 },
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
      edgePadding: { top: 140, right: 60, bottom: route ? 340 : 220, left: 60 },
      animated: true,
    });
  }, [route]);

  function pickFilter(f) {
    setFilter(f);
    setSelected(null); // close the card so it can't show a spot that's now hidden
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
        {(route ? route.spots : [...visiblePlaces, ...visibleSpots]).map((spot) => (
          <Marker
            key={spot.id}
            coordinate={{ latitude: spot.lat, longitude: spot.lon }}
            // Trending spots are pink; background places are a quieter blue-gray.
            pinColor={spot.source ? "#64748b" : "#e11d48"}
            onPress={(e) => {
              e.stopPropagation(); // don't let the map's onPress close the card
              setSelected(spot);
            }}
          />
        ))}
      </MapView>

      {/* Filter chips: All, Free, Eat, Drink, Do, See, Shop */}
      <View style={styles.chipBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f}
              onPress={() => pickFilter(f)}
              style={[styles.chip, filter === f && styles.chipActive]}
            >
              <Text
                style={[
                  styles.chipText,
                  filter === f && styles.chipTextActive,
                ]}
              >
                {f}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {(loading || error || (zoomedOut && !route)) && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            {loading
              ? "Loading spots..."
              : error
                ? `Couldn't load spots: ${error}`
                : "Zoom in to see parks, museums & more"}
          </Text>
        </View>
      )}

      {/* Credit for the background place data (required by its license). */}
      {Platform.OS !== "web" && (
        <Text style={styles.credit}>Places: Overture Maps Foundation · OpenStreetMap</Text>
      )}

      {/* Jump to my location */}
      {userLoc && (
        <TouchableOpacity style={styles.locateBtn} onPress={goToMe}>
          <Text style={styles.locateText}>Near me</Text>
        </TouchableOpacity>
      )}

      {/* Suggest a spot */}
      <TouchableOpacity style={styles.addBtn} onPress={() => setShowSubmit(true)}>
        <Text style={styles.locateText}>+ Add a spot</Text>
      </TouchableOpacity>
      <SubmitSpot visible={showSubmit} onClose={() => setShowSubmit(false)} />

      {/* Route-based discovery */}
      <TouchableOpacity
        style={[styles.addBtn, { top: Platform.OS === "ios" ? 204 : 184 }]}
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
        onRoute={(r) => {
          setSelected(null);
          setRoute(r);
        }}
      />
      {route && (
        <RouteResults
          route={route}
          selected={selected}
          onSelect={setSelected}
          onClear={() => {
            setRoute(null);
            setSelected(null);
          }}
        />
      )}

      {/* Detail card for the tapped spot */}
      {selected && !route && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{selected.name}</Text>
          <Text style={styles.cardMeta}>
            {[selected.category, selected.price, selected.neighborhood]
              .filter(Boolean)
              .join(" · ")}
            {selectedDistance !== null
              ? ` · ${selectedDistance.toFixed(1)} mi away`
              : ""}
          </Text>
          {selected.whyViral && <Text style={styles.cardWhy}>{selected.whyViral}</Text>}
          <Text style={styles.cardAddress}>{selected.address}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  chipBar: {
    position: "absolute",
    top: Platform.OS === "ios" ? 60 : 40,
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
    top: Platform.OS === "ios" ? 110 : 90,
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
    top: Platform.OS === "ios" ? 110 : 90,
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
    top: Platform.OS === "ios" ? 158 : 138,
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
  credit: {
    position: "absolute",
    left: 8,
    bottom: 8,
    fontSize: 9,
    color: "#555",
    backgroundColor: "rgba(255,255,255,0.7)",
    paddingHorizontal: 4,
  },
  cardTitle: { fontSize: 20, fontWeight: "700", color: "#111" },
  cardMeta: { fontSize: 13, color: "#666", marginTop: 2, marginBottom: 8 },
  cardWhy: { fontSize: 14, color: "#222", lineHeight: 20 },
  cardAddress: { fontSize: 12, color: "#888", marginTop: 8 },
});
