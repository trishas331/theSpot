# theSpot

**Live: https://thespot-tau.vercel.app**

A React Native + Expo app (phone and web) for finding what's worth going to in a city. Today it covers the DC area (DC, Maryland, Northern Virginia, Baltimore, Delaware) and New York (the five boroughs, Jersey City, Hoboken, Newark, North Jersey); cities are rows in a database table, so more can be added without code changes. Features: trending spots, free and cheap things to do, stops along your route, and an AI trip planner. Data lives in Supabase (Postgres): hand-picked and news-sourced featured spots, plus about 245,000 places from Overture Maps: every kind of restaurant and food spot, cafes, bars, things to do, shops, salons and spas.

<p>
  <img src="docs/screenshots/map.png" width="250" />
  <img src="docs/screenshots/card.png" width="250" />
</p>

## Features
- Featured and trending spots in every covered city (switch cities from the logo; it opens on the one you're in), plus nearby places that load as you zoom in
- ✨ AI trip planner (Claude): describe your trip, get a day-by-day plan built only from real theSpot places
- AI checker for suggested spots: flags spam, duplicates and places it can't find; nothing goes live until approved
- Terms & Privacy page (in the app, or `?terms` on the website)
- Vibe chips (Study spot, Date, Outdoors, Rainy day, With friends) and filters (Free, Eat, Drink, Do, See, Shop)
- 🔥 Trending from anonymous saves, and 🆕 spots from this week's local news
- ♡ Save spots (no account), plus Directions, Share and Website buttons
- ✨ For you: picks from your saves and taps, people with similar taste, your friends and what's popular nearby (plain SQL in `supabase/for_you.sql`, no AI, so it's free at any scale)
- Accounts (email + password), friends (invite link or username search) and 👥 Friends' saves
- Route: enter a destination to see spots along your drive, using your filters
- Add a spot: anyone can suggest a place (reviewed before it goes live; rate-limited)
- Tap a pin to see why it's trending, its address, and how far away it is
- "Near me" button that recenters the map on your location
- Route-based discovery: enter a destination, see the driving route and the trending spots within 0.5 mi of it, ranked by distance off the route

## What's where
| Folder / file | What it is |
| --- | --- |
| `App.js` | The main map screen |
| `components/` | Screens and buttons: trip planner, route search, add a spot, spot buttons, terms, map |
| `lib/` | Helpers: loading spots, saves, vibes, directions, usage stats |
| `supabase/` | Database setup SQL (run in Supabase's SQL Editor) and the AI functions in `supabase/functions/` |
| `supabase/imports/` | One-time data imports (news spots, Baltimore + Delaware, New York) |
| `supabase/stats.sql`, `supabase/review_queue.sql` | Saved queries: usage stats, and the review list for suggested spots |
| `scripts/` | Python tools for importing map data and news spots |
| `public/` | Website icons, link-preview image and page settings |
| `assets/` | App icon and splash images |
| `docs/` | Deployment notes and screenshots |

## Tech stack
React Native, Expo (SDK 58), react-native-maps (phone) / Leaflet (web), expo-location, Supabase (Postgres + Edge Functions), Claude API (trip planner, spot checker), OSRM (routing), Vercel (website)

## Run it locally
1. Clone the repo and install packages:
   ```bash
   npm install
   ```
2. Create a free [Supabase](https://supabase.com) project. In its SQL Editor, run `supabase/setup.sql` to create the `spots` table and load the 15 venues, then run `supabase/submissions.sql` to create the submissions table.
3. Create a file named `.env.local` in the project root with your project's URL and publishable key (Project Settings, then API):
   ```
   EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT-ID.supabase.co
   EXPO_PUBLIC_SUPABASE_KEY=YOUR-PUBLISHABLE-KEY
   ```
   This file is git-ignored. Never commit it.
4. Start the app and scan the QR code with Expo Go (the Expo Go version must match the project's SDK):
   ```bash
   npx expo start -c
   ```

## Adding a city
No app code changes and no function redeploys: everything reads the `areas` table.

1. **Add the city.** In the Supabase SQL editor, insert a row into `areas` (copy the example at the bottom of `supabase/areas.sql`): its name, a box around it (south/north latitude, west/east longitude), where the map should open, and the town to assume for addresses typed without a city.
2. **Get its places.** In a terminal, with the `duckdb` Python package:
   ```bash
   python scripts/fetch_overture.py boston                       # downloads boston_places.parquet
   python scripts/overture_places.py boston_places.parquet boston_places.csv
   ```
   Split the CSV into files of about 15,000 rows and upload each one in Table Editor → spots → Import data from CSV. Wait for each to finish.
3. **Optional: hand-picked featured spots.** Write a JSON list (see `scripts/make_import_sql.py`), run it to make SQL, and run that SQL in Supabase.

The app shows the new city in its menu the next time it opens. The trip planner, spot checker and For you picks cover it right away.

## Roadmap
- [x] Map screen with category filtering and distance
- [x] Move spot data from a local file to Supabase
- [x] Spot submission form (submissions go to a pending table and are reviewed before appearing on the map)
- [x] Route-based discovery (spots within 0.5 mi of a driving route to a destination)
- [x] Verify venue coordinates against OpenStreetMap and Google Maps (see analysis repo)
- [ ] ML: extract venue names from TikTok captions (spaCy NER, planned)

## Data analysis
Hotspot clustering (DBSCAN) and venue geocoding live in a companion repo: `theSpot-analysis`.

## Data notes
- Coordinates were verified against OpenStreetMap and Google Maps; see the analysis repo for the method and the `coord_source` column.
- The "why it's trending" text comes from web research, not verified TikTok data.
- Routing uses the free public OSRM demo server (driving only, rate-limited), which is fine for a prototype but not for production. Distance to the route is computed in `lib/route.js` by projecting each spot onto the nearest route segment.
