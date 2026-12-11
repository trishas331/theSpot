// theSpot AI trip planner (Supabase Edge Function).
//
// The app sends what the person wants ("4 of us from NJ, staying in Arlington
// this weekend, love food, want free stuff..."). Claude builds a day-by-day plan
// using ONLY real places from theSpot's database:
//   - all featured / trending spots are listed in the instructions
//   - Claude can call find_places to look up parks, museums, etc. near any area
//
// Secrets (Supabase dashboard -> Edge Functions -> Secrets):
//   ANTHROPIC_API_KEY   your key from console.anthropic.com
// SUPABASE_URL is provided automatically.

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "claude-opus-5-5";
const MAX_TOOL_ROUNDS = 5;
const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...CORS, "Content-Type": "application/json" } });

// ---------- The plan's shape (Claude must answer in exactly this JSON) ----------
const PLAN_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Short, fun title for the plan" },
    summary: {
      type: "string",
      description: "1-3 friendly sentences. On follow-ups, say what changed.",
    },
    days: {
      type: "array",
      items: {
        type: "object",
        properties: {
          label: { type: "string", description: 'e.g. "Saturday, Dec 12"' },
          stops: {
            type: "array",
            items: {
              type: "object",
              properties: {
                time: { type: "string", description: 'e.g. "10:00 AM" or "Afternoon"' },
                spot_id: {
                  anyOf: [{ type: "integer" }, { type: "null" }],
                  description: "id of the theSpot place, or null for a non-place step like driving",
                },
                name: { type: "string" },
                note: { type: "string", description: "One sentence: why go / what to do there" },
              },
              required: ["time", "spot_id", "name", "note"],
              additionalProperties: false,
            },
          },
        },
        required: ["label", "stops"],
        additionalProperties: false,
      },
    },
    tips: { type: "array", items: { type: "string" } },
  },
  required: ["title", "summary", "days", "tips"],
  additionalProperties: false,
};

const FIND_PLACES: Anthropic.Beta.BetaTool = {
  name: "find_places",
  description:
    "Look up places in theSpot's database near a spot in one of the areas theSpot covers (listed in your instructions). " +
    "Use it to find restaurants, cafes, bars, things to do, shops, salons, spas and other places " +
    "near where the person is staying or going. Returns up to 30 places with their ids.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      near: {
        type: "string",
        description: 'Neighborhood, landmark or address, always with its city and state, e.g. "Clarendon, Arlington, VA", "Lower East Side, New York, NY" or "Hoboken, NJ"',
      },
      categories: {
        type: "array",
        description: "Optional filter. Leave empty for any kind of place.",
        items: {
          type: "string",
          enum: [
            "Park", "Trail", "Outdoors", "Garden", "Plaza", "Landmark", "Museum", "Gallery",
            "Library", "Music", "Comedy", "Theater", "Movies", "Games", "Skating", "Climbing",
            "Animals", "On the water", "Make something", "Golf", "Fitness class", "Sports", "Camping",
            "Restaurant", "Fast food", "Cafe", "Bakery", "Dessert", "Food truck", "Food shop", "Food tour", "Farm",
            "Bar", "Brewery", "Winery", "Nightlife",
            "Market", "Thrift", "Books", "Records", "Clothing", "Boutique", "Mall", "Shoes", "Jewelry",
            "Gifts", "Beauty store", "Home", "Toys & games", "Sports gear", "Art supplies",
            "Hair salon", "Barber", "Nail salon", "Spa", "Massage", "Beauty", "Tattoo",
          ],
        },
      },
      free_only: { type: "boolean", description: "Only free places" },
    },
    required: ["near", "categories", "free_only"],
    additionalProperties: false,
  },
};

// The areas (cities) come from the areas table (supabase/areas.sql),
// so a new city needs no change here.
const instructions = (areas: { name: string; covers: string }[]) => `You are theSpot's trip planner. theSpot covers these areas: ${areas.map((a) => `${a.name} (${a.covers})`).join("; ")}.
If they ask about somewhere outside these areas, say theSpot doesn't cover it yet and plan what you can inside them.
Build a realistic plan from what the person tells you: who's coming, when, where they're staying, budget and what they like.

Rules:
- Only use places from theSpot: the featured list below, or results from find_places. Never invent places. Put the place's id in spot_id.
- Use find_places to look up things to do near where they're staying or heading, especially parks, museums and free things.
- Group nearby stops together so they aren't zig-zagging across the region; leave time for travel and meals.
- Prefer featured spots (they're trending or new) and free or cheap options when they mention budget.
- Respect one-time events' dates: only include an event if it falls on their trip dates.
- If they're driving in from somewhere (like NJ), the first stop can be on the way in or near where they're staying.
- Keep notes short and specific. Tips: 1-4 practical tips (parking, Metro or subway, timing, reservations).
- If something is unclear (like dates), make a sensible assumption and mention it in the summary.

Featured spots (id | name | category | type | price | neighborhood | why | event date):
`;

type Spot = {
  id: number; name: string; category: string; type: string | null; price: string | null;
  neighborhood: string | null; why_viral: string | null; lat: number; lon: number;
  address: string | null; starts_at: string | null; ends_at: string | null; source: string | null;
  source_url: string | null; added_at: string | null;
};

const line = (s: Spot) =>
  [s.id, s.name, s.category, s.type ?? "", s.price ?? "", s.neighborhood ?? "", s.why_viral ?? "",
    s.starts_at ? s.starts_at.slice(0, 10) : ""].join(" | ");

async function geocode(q: string) {
  const url = "https://nominatim.openstreetmap.org/search?format=json&limit=1" +
    "&q=" + encodeURIComponent(q);
  const res = await fetch(url, { headers: { "User-Agent": "theSpot-trip-planner/1.0" } });
  if (!res.ok) return null;
  const d = await res.json();
  return d?.[0] ? { lat: parseFloat(d[0].lat), lon: parseFloat(d[0].lon) } : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  try {
    const { messages, device } = await req.json();
    if (!Array.isArray(messages) || messages.length === 0) return json({ error: "busy" });

    // The app's public key, passed through so we can read spots like the app does.
    const apikey = req.headers.get("apikey") ?? "";
    const db = createClient(Deno.env.get("SUPABASE_URL")!, apikey);

    // Usage limits (see supabase/plan_limits.sql).
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
    const { data: quota, error: qErr } = await db.rpc("plan_quota", { p_device: device, p_ip: ip });
    if (qErr) return json({ error: "busy" });
    if (quota === "limit") return json({ error: "limit" });
    if (quota === "global") return json({ error: "paused" });

    // The areas theSpot covers.
    const { data: areas } = await db.from("areas")
      .select("name, covers").eq("active", true).order("sort");

    // Featured spots (skip events that are over).
    const { data: featured } = await db
      .from("spots")
      .select("*")
      .is("source", null)
      .or(`ends_at.is.null,ends_at.gte.${new Date().toISOString()}`);
    const known = new Map<number, Spot>((featured ?? []).map((s: Spot) => [s.id, s]));

    // Keep the conversation short: last 6 turns, each capped.
    const history: Anthropic.Beta.BetaMessageParam[] = messages.slice(-6).map(
      (m: { role: string; content: string }) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content).slice(0, 4000),
      }),
    );
    // Make sure the conversation starts with the person, not the planner.
    while (history.length && history[0].role !== "user") history.shift();
    if (history.length === 0) return json({ error: "busy" });
    const today = new Date().toLocaleDateString("en-US", {
      weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York",
    });
    history.push({ role: "user", content: `(Today is ${today}.) Reply with the plan.` });

    const system: Anthropic.Beta.BetaTextBlockParam[] = [{
      type: "text",
      text: instructions(areas ?? []) + [...known.values()].map(line).join("\n"),
      cache_control: { type: "ephemeral" }, // same list for every request -> cheaper
    }];

    let plan: unknown = null;
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const response = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default", // if the main model declines, Anthropic retries on a fallback model
        output_config: {
          effort: "medium",
          format: { type: "json_schema", schema: PLAN_SCHEMA },
        },
        system,
        tools: [FIND_PLACES],
        messages: history,
      });

      if (response.stop_reason === "refusal") return json({ error: "busy" });

      const calls = response.content.filter(
        (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use",
      );
      if (calls.length === 0) {
        const text = response.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
          .map((b) => b.text)
          .join("");
        plan = JSON.parse(text);
        break;
      }

      history.push({ role: "assistant", content: response.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        const input = call.input as { near: string; categories: string[]; free_only: boolean };
        let content = "No places found there. Try a broader area.";
        const at = await geocode(input.near);
        if (at) {
          const d = 0.045; // about 3 miles
          let q = db.from("spots").select("*")
            .gte("lat", at.lat - d).lte("lat", at.lat + d)
            .gte("lon", at.lon - d * 1.3).lte("lon", at.lon + d * 1.3)
            .limit(30);
          if (input.categories?.length) q = q.in("category", input.categories);
          if (input.free_only) q = q.eq("price", "Free");
          const { data } = await q;
          if (data?.length) {
            data.forEach((s: Spot) => known.set(s.id, s));
            content = data.map(line).join("\n");
          }
        }
        results.push({ type: "tool_result", tool_use_id: call.id, content });
      }
      history.push({ role: "user", content: results });
    }

    if (!plan) return json({ error: "busy" });

    // Attach the real place details for every stop (and drop made-up ids).
    const p = plan as { days: { stops: { spot_id: number | null }[] }[] };
    const spots: Record<number, Spot> = {};
    for (const day of p.days) {
      for (const stop of day.stops) {
        if (stop.spot_id != null && known.has(stop.spot_id)) spots[stop.spot_id] = known.get(stop.spot_id)!;
        else stop.spot_id = null;
      }
    }
    return json({ plan, spots });
  } catch (e) {
    console.error(e);
    // Billing problems (spending cap reached, no credits, bad key) -> "taking a break".
    if (
      e instanceof Anthropic.AuthenticationError ||
      e instanceof Anthropic.PermissionDeniedError ||
      e instanceof Anthropic.BadRequestError
    ) {
      return json({ error: "paused" });
    }
    return json({ error: "busy" });
  }
});
