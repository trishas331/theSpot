import { supabase } from "./supabase";
import { deviceId } from "./saved";

// Anonymous usage tracking (see supabase/events.sql).
// Fire-and-forget: never slows the app down or shows errors.
export function track(name, { spotId = null, detail = null } = {}) {
  deviceId()
    .then((device) =>
      supabase.from("events").insert({
        device,
        name,
        spot_id: spotId,
        detail: detail ? String(detail).slice(0, 100) : null,
      })
    )
    .catch(() => {});
}
