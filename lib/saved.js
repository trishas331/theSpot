import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "./supabase";
import { track } from "./track";

// Saved (hearted) spots live on the device, no account needed.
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
export function useSaved(onChange) {
  const [saved, setSaved] = useState([]);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => raw && setSaved(JSON.parse(raw)))
      .catch(() => {});
  }, []);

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
