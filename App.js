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
  FOR_YOU,
  FRIENDS,
  fetchTrending,
  isNew,
  eventDate,
  matchesFilter,
  fetchSpotById,
} from "./lib/spots";
import { VIBE_NAMES, matchesVibe } from "./lib/vibes";
import { useSaved, deviceId } from "./lib/saved";
import { useAreas, DEFAULT_REGION, homeView, regionAt } from "./lib/regions";
import { useAuth } from "./lib/auth";
import { acceptInvite, fetchForYou, fetchFriendsSaves } from "./lib/social";
import Account from "./components/Account";
import SpotActions, { SaveButton } from "./components/SpotActions";
import PlanTrip from "./components/PlanTrip";
import { track } from "./lib/track";
import SubmitSpot from "./components/SubmitSpot";
import Terms from "./components/Terms";
import RouteSearch, { RouteResults } from "./components/RoutePanel";

// Vertical layout of the floating controls (two rows of chips, then buttons).
const TOP = Platform.OS === "ios" ? 56 : 16;
const ROW = 48;

// Where the map opens before we know your area.
const INITIAL_REGION = homeView(DEFAULT_REGION);

// Is a spot inside this area's box?
const spotIn = (area) => (s) =>
  s.lat > area.box.S && s.lat < area.box.N && s.lon > area.box.W && s.lon < area.box.E;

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
  const auth = useAuth();
  const { saved, toggle: toggleSaved, isSaved } = useSaved(onSaveChange, auth.user);

  // Friends and "For you" (only when logged in with a username).
  const [friendWho, setFriendWho] = useState(new Map()); // spot id -> friends who saved it
  const [friendSpots, setFriendSpots] = useState([]);
  const [forYouWhy, setForYouWhy] = useState(new Map()); // spot id -> why it's picked
  const [forYouSpots, setForYouSpots] = useState([]);
  const signedIn = !!auth.profile;
  const loadSocial = useCallback(() => {
    if (!auth.profile) return;
    fetchFriendsSaves()
      .then(({ who, spots: list }) => {
        setFriendWho(who);
        setFriendSpots(list);
      })
      .catch((e) => console.warn("Could not load friends:", e?.message));
  }, [auth.profile]);
  useEffect(() => {
    loadSocial();
  }, [loadSocial]);

  // Friend invite links look like ...?invite=abc123 (web).
  const [pendingInvite, setPendingInvite] = useState(() =>
    Platform.OS === "web" ? new URLSearchParams(window.location.search).get("invite") : null
  );
  const [showAccount, setShowAccount] = useState(() => !!pendingInvite);
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    if (!pendingInvite || !auth.profile) return;
    acceptInvite(pendingInvite)
      .then((name) => {
        setPendingInvite(null);
        window.history?.replaceState?.(null, "", window.location.pathname);
        if (name) {
          setNotice(`You're now friends with @${name}!`);
          setTimeout(() => setNotice(null), 5000);
          setShowAccount(false);
          loadSocial();
        }
      })
      .catch(() => setPendingInvite(null));
  }, [pendingInvite, auth.profile, loadSocial]);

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
  const [showVibes, setShowVibes] = useState(false);
  const [showTerms, setShowTerms] = useState(
    () => Platform.OS === "web" && new URLSearchParams(window.location.search).has("terms")
  );
  const [route, setRoute] = useState(null); // active route, or null
  // Which area (city) you're looking at: the one you picked, else the one
  // you're in, else the first. The list comes from the database (areas table).
  const areaList = useAreas();
  const [pickedKey, setPickedKey] = useState(null);
  const area = useMemo(
    () =>
      areaList.find((a) => a.key === pickedKey) ||
      regionAt(userLoc, areaList) ||
      areaList[0] ||
      DEFAULT_REGION,
    [areaList, pickedKey, userLoc]
  );
  const [showAreas, setShowAreas] = useState(false);

  // "For you" picks: from your saves and taps, for the area you're in.
  // Works signed in or not (signed in adds your friends).
  const loadForYou = useCallback(() => {
    deviceId()
      .then((device) => fetchForYou(device, area.box))
      .then(({ why, spots: list }) => {
        setForYouWhy(why);
        setForYouSpots(list);
      })
      .catch((e) => console.warn("Could not load picks:", e?.message));
    // auth.profile: logging in or out changes whose picks these are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [area.key, auth.profile]);
  useEffect(() => {
    if (filter === FOR_YOU) loadForYou();
  }, [filter, loadForYou]);

  function pickArea(a) {
    setShowAreas(false);
    setSelected(null);
    setRoute(null);
    setPickedKey(a.key);
    track("filter", { detail: "area:" + a.key });
  }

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
        const a = regionAt({ latitude: spot.lat, longitude: spot.lon });
        if (a) setPickedKey(a.key);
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
    // (Knowing where you are also opens the map on your area.)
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
  const showingFriends = filter === FRIENDS;
  const showingForYou = filter === FOR_YOU;
  const showingList = showingSaved || showingTrending || showingFriends || showingForYou;
  const savesOf = (spot) => trendCounts.get(spot.id) || 0;

  // What's on the map: saved spots only, or featured spots + nearby places.
  const mapSpots = useMemo(() => {
    if (showingSaved) return saved.filter((s) => matchesVibe(s, vibe));
    if (showingFriends) return (signedIn ? friendSpots : []).filter((s) => matchesVibe(s, vibe));
    if (showingForYou) return forYouSpots.filter((s) => matchesVibe(s, vibe));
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
  }, [spots, places, saved, trendSpots, trendCounts, filter, vibe, zoomedOut,
      signedIn, friendSpots, forYouSpots]);

  // Opening Friends or For you fetches the latest.
  useEffect(() => {
    if (filter === FRIENDS) loadSocial();
  }, [filter, loadSocial]);

  // The message pill under the chips (loading, empty lists, tips).
  let bannerMsg = null;
  if (loading) bannerMsg = "Loading spots...";
  else if (error) bannerMsg = `Couldn't load spots: ${error}`;
  else if (notice) bannerMsg = notice;
  else if (showingSaved && saved.length === 0) bannerMsg = "Tap ♡ on any spot to save it here";
  else if (showingTrending && mapSpots.length === 0) {
    bannerMsg = "Nothing trending for this vibe yet. Save spots with ♡!";
  } else if (showingFriends && !signedIn) {
    bannerMsg = "Log in to see what your friends save";
  } else if (showingFriends && mapSpots.length === 0) {
    bannerMsg = "No friend saves yet. Invite friends from your account!";
  } else if (showingForYou && mapSpots.length === 0) {
    bannerMsg = "Save a few spots with ♡ to get picks for you";
  } else if (zoomedOut && !route && !showingList) {
    bannerMsg = "Zoom in to see more places";
  }

  // The route list follows the same filters ("free + outdoors along my drive").
  const routeSpots = useMemo(
    () => (route ? route.spots
          .filter(keep)
          .filter((s) => !showingSaved || isSaved(s))
          .filter((s) => !showingTrending || savesOf(s) > 0 || isNew(s)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [route, filter, vibe, saved, trendCounts]
  );

  // Show the whole area: fit the map to its featured pins (or its home view
  // if it has none yet). Runs when spots load, the area changes, or a route is cleared.
  useEffect(() => {
    if (!mapRef.current || route) return;
    const points = spots
      .filter(spotIn(area))
      .map((s) => ({ latitude: s.lat, longitude: s.lon }));
    if (points.length < 2) {
      mapRef.current.animateToRegion(homeView(area), 600);
      return;
    }
    mapRef.current.fitToCoordinates(points, {
      edgePadding: { top: 200, right: 60, bottom: 220, left: 60 },
      animated: true,
    });
    // area.key, not area: don't re-zoom just because the area list reloaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spots, area.key, route]);

  // Zoom to the route when one is set.
  useEffect(() => {
    if (!mapRef.current || !route) return;
    mapRef.current.fitToCoordinates(route.coordinates, {
      edgePadding: { top: 200, right: 60, bottom: 340, left: 60 },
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

      {/* Top bar: logo and account */}
      <View style={[styles.topBar, { top: TOP }]} pointerEvents="box-none">
        <TouchableOpacity
          style={styles.logo}
          onPress={() => setShowAreas((v) => !v)}
          accessibilityLabel="Change area"
        >
          <Text style={styles.logoText}>
            <Text style={styles.logoPin}>●</Text> theSpot
            <Text style={styles.logoArea}>  {area.short} ▾</Text>
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.avatar, !auth.profile && styles.avatarOut]}
          onPress={() => setShowAccount(true)}
          accessibilityLabel="Account"
        >
          <Text style={[styles.avatarText, !auth.profile && styles.avatarOutText]}>
            {auth.profile ? auth.profile.username[0].toUpperCase() : "Log in"}
          </Text>
        </TouchableOpacity>
      </View>

      {showAreas && (
        <View style={[styles.vibeMenu, styles.areaMenu, { top: TOP + ROW }]}>
          <Text style={styles.vibeTitle}>Where are you exploring?</Text>
          {areaList.map((a) => (
            <TouchableOpacity
              key={a.key}
              onPress={() => pickArea(a)}
              style={[styles.areaRow, area.key === a.key && styles.areaRowActive]}
            >
              <Text style={styles.areaName}>{a.name}</Text>
              <Text style={styles.areaCovers}>{a.covers}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* One row of filters; the vibes live behind the first chip */}
      <View style={[styles.chipBar, { top: TOP + ROW }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <TouchableOpacity
            onPress={() => setShowVibes((v) => !v)}
            style={[styles.chip, vibe !== "Any vibe" && styles.chipActive]}
          >
            <Text style={[styles.chipText, vibe !== "Any vibe" && styles.chipTextActive]}>
              {vibe === "Any vibe" ? "Vibe" : vibe} ▾
            </Text>
          </TouchableOpacity>
          {FILTERS.map((o) => (
            <TouchableOpacity
              key={o}
              onPress={() => pickFilter(o)}
              style={[styles.chip, filter === o && styles.chipActive]}
            >
              <Text style={[styles.chipText, filter === o && styles.chipTextActive]}>{o}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
      {showVibes && (
        <View style={[styles.vibeMenu, { top: TOP + 2 * ROW }]}>
          <Text style={styles.vibeTitle}>What&apos;s the vibe?</Text>
          <View style={styles.vibeWrap}>
            {VIBE_NAMES.map((v) => (
              <TouchableOpacity
                key={v}
                onPress={() => {
                  pickVibe(v);
                  setShowVibes(false);
                }}
                style={[styles.chip, styles.vibeChip, vibe === v && styles.chipActive]}
              >
                <Text style={[styles.chipText, vibe === v && styles.chipTextActive]}>{v}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {bannerMsg && (
        <TouchableOpacity
          style={styles.banner}
          disabled={!showingFriends || signedIn}
          onPress={() => setShowAccount(true)}
        >
          <Text style={styles.bannerText}>{bannerMsg}</Text>
        </TouchableOpacity>
      )}

      {/* Credit for the background place data (required by its license). */}
      {Platform.OS !== "web" && (
        <Text style={styles.credit}>
          Places: Overture Maps Foundation · OpenStreetMap
        </Text>
      )}

      <Account
        visible={showAccount}
        onClose={() => setShowAccount(false)}
        auth={auth}
        inviteWaiting={!!pendingInvite}
        onFriendsChanged={loadSocial}
        onShowTerms={() => {
          setShowAccount(false);
          setShowTerms(true);
        }}
      />

      <Terms visible={showTerms} onClose={() => setShowTerms(false)} />

      {/* Round buttons on the right: my location, suggest a spot */}
      {!selected && !route && (
        <View style={styles.fabs}>
          {userLoc && (
            <TouchableOpacity style={styles.fab} onPress={goToMe} accessibilityLabel="Near me">
              <Text style={styles.fabText}>◎</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.fab}
            accessibilityLabel="Add a spot"
            onPress={() => {
              setShowSubmit(true);
              track("submit_open");
            }}
          >
            <Text style={styles.fabText}>＋</Text>
          </TouchableOpacity>
        </View>
      )}
      <SubmitSpot visible={showSubmit} onClose={() => setShowSubmit(false)} />

      <RouteSearch
        visible={showRoute}
        onClose={() => setShowRoute(false)}
        userLoc={userLoc}
        requestLocation={locateUser}
        spots={spots}
        filter={filter}
        vibe={vibe}
        area={area}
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

      {/* Bottom bar: route and AI trip planner */}
      {!selected && !route && (
        <View style={styles.bottomBar}>
          <TouchableOpacity style={styles.routeBtn} onPress={() => setShowRoute(true)}>
            <Text style={styles.routeText}>Route</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.planBtn} onPress={() => setShowPlan(true)}>
            <Text style={styles.planText}>✨ Plan my trip</Text>
          </TouchableOpacity>
        </View>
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
          {signedIn && friendWho.get(selected.id) && (
            <Text style={styles.cardTrend}>
              👥 Saved by {friendWho.get(selected.id).slice(0, 3).map((n) => `@${n}`).join(", ")}
              {friendWho.get(selected.id).length > 3
                ? ` and ${friendWho.get(selected.id).length - 3} more`
                : ""}
            </Text>
          )}
          {showingForYou && forYouWhy.get(selected.id) && (
            <Text style={styles.cardTrend}>✨ {forYouWhy.get(selected.id)}</Text>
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
  topBar: {
    position: "absolute",
    left: 12,
    right: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  logo: {
    backgroundColor: "white",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  logoText: { fontSize: 17, fontWeight: "800", color: "#111", letterSpacing: -0.3 },
  logoPin: { color: "#e11d48" },
  logoArea: { fontSize: 14, fontWeight: "600", color: "#6b7280" },
  areaMenu: { zIndex: 20, elevation: 8 },
  areaRow: { paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12, marginTop: 4 },
  areaRowActive: { backgroundColor: "#fff1f2" },
  areaName: { fontSize: 16, fontWeight: "700", color: "#111" },
  areaCovers: { fontSize: 13, color: "#6b7280", marginTop: 2 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#e11d48",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  avatarText: { color: "white", fontSize: 17, fontWeight: "700" },
  avatarOut: { width: "auto", paddingHorizontal: 14, backgroundColor: "white" },
  avatarOutText: { color: "#111", fontSize: 14 },
  chipBar: {
    position: "absolute",
    left: 0,
    right: 0,
    paddingLeft: 12,
  },
  chip: {
    backgroundColor: "white",
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    marginRight: 6,
    marginBottom: 4,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  chipActive: { backgroundColor: "#111" },
  chipText: { fontSize: 14, fontWeight: "600", color: "#222" },
  chipTextActive: { color: "white" },
  vibeMenu: {
    position: "absolute",
    left: 12,
    right: 12,
    backgroundColor: "white",
    borderRadius: 16,
    padding: 14,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  vibeTitle: { fontSize: 13, fontWeight: "700", color: "#888", marginBottom: 10 },
  vibeWrap: { flexDirection: "row", flexWrap: "wrap" },
  vibeChip: { backgroundColor: "#f3f4f6", shadowOpacity: 0, elevation: 0, marginBottom: 8 },
  banner: {
    position: "absolute",
    top: TOP + 2 * ROW + 2,
    alignSelf: "center",
    backgroundColor: "rgba(17,17,17,0.85)",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 18,
  },
  bannerText: { fontSize: 13, color: "white", fontWeight: "500" },
  fabs: { position: "absolute", right: 16, bottom: 104, gap: 10 },
  fab: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "white",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  fabText: { fontSize: 22, color: "#111", lineHeight: 26 },
  bottomBar: {
    position: "absolute",
    left: 16,
    right: 16,
    bottom: 36,
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },
  routeBtn: {
    backgroundColor: "white",
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 28,
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  routeText: { color: "#111", fontSize: 16, fontWeight: "700" },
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
    backgroundColor: "#e11d48",
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderRadius: 28,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  planText: { color: "white", fontSize: 16, fontWeight: "700" },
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

