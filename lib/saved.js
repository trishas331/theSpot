import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

// Saved (hearted) spots live on the device, no account needed.
// We keep a copy of each saved spot so the Saved list works even when that
// spot isn't loaded on the map right now.
const KEY = "theSpot.saved.v1";

export function useSaved() {
  const [saved, setSaved] = useState([]);

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => raw && setSaved(JSON.parse(raw)))
      .catch(() => {});
  }, []);

  const toggle = useCallback((spot) => {
    setSaved((prev) => {
      const next = prev.some((s) => s.id === spot.id)
        ? prev.filter((s) => s.id !== spot.id)
        : [...prev, spot];
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const isSaved = useCallback((spot) => saved.some((s) => s.id === spot.id), [saved]);

  return { saved, toggle, isSaved };
}
