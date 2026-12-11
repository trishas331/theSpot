import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";
import { track } from "./track";
import { fetchSpotsByIds } from "./spots";

// Saved (hearted) spots live on the device, no account needed.
// When someone logs in, the saves made on this phone move into their account,
// and their account's saves (from any phone) show up here.
// We keep a copy of each saved spot so the Saved list works even when that
// spot isn't loaded on the map right now.
// Each save is also sent to the database anonymously (with a random code for
// this device) so the app can show what's trending.
const KEY = "theSpot.saved.v1";
const DEVICE_KEY = "theSpot.device.v1";

function randomUUID() {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function deviceId() {
  let id = await AsyncStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = randomUUID();
    await AsyncStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

// onChange(spot, nowSaved) lets the app update trending counts right away.
// user: the signed-in account, or null.
export function useSaved(onChange, user) {
  const [saved, setSaved] = useState([]);
  const userId = user?.id ?? null;

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => raw && setSaved(JSON.parse(raw)))
      .catch(() => {});
  }, []);

  // Logged in: bring this phone's saves into the account, then load the account's saves.
  // Logged out (after being logged in): clear them from this phone.
  const wasSignedIn = useRef(false);
  useEffect(() => {
    if (!userId) {
      if (wasSignedIn.current) {
        wasSignedIn.current = false;
        AsyncStorage.removeItem(KEY).finally(() => setSaved([]));
      }
      return;
    }
    wasSignedIn.current = true;
    (async () => {
      const device = await deviceId();
      await supabase.rpc("link_device", { p_device: device });
      const { data, error } = await supabase.rpc("my_saves");
      if (error) return;
      const spots = await fetchSpotsByIds(data.map((r) => r.spot_id));
      setSaved(spots);
      AsyncStorage.setItem(KEY, JSON.stringify(spots)).catch(() => {});
    })().catch(() => {});
  }, [userId]);

  const toggle = useCallback(
    (spot) => {
      const nowSaved = !saved.some((s) => s.id === spot.id);
      const next = nowSaved ? [...saved, spot] : saved.filter((s) => s.id !== spot.id);
      setSaved(next);
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      onChange?.(spot, nowSaved);
      track(nowSaved ? "save" : "unsave", { spotId: spot.id });
      // Tell the database (anonymously). If it fails, the save still works on this device.
      deviceId()
        .then((device) =>
          supabase.rpc("set_saved", { p_spot: spot.id, p_device: device, p_saved: nowSaved })
        )
        .then(({ error } = {}) => error && console.warn("Save not counted:", error.message))
        .catch(() => {});
    },
    [saved, onChange]
  );

  const isSaved = useCallback((spot) => saved.some((s) => s.id === spot.id), [saved]);

  return { saved, toggle, isSaved };
}
