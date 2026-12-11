# Deploying theSpot (web link + shareable phone app)

## 0. Before anything: one known blocker
`react-native-maps` does NOT run on web. The web build will crash on `MapView`
until there is a web version of the map (a `Map.web.js` using Leaflet or Google
Maps). Phone builds are unaffected. See "Web map" below.

## 1. Secrets and database (do first)
- [ ] `lib/supabase.js` reads `process.env.EXPO_PUBLIC_SUPABASE_URL` and
      `process.env.EXPO_PUBLIC_SUPABASE_KEY` (no keys typed into code).
- [ ] `.env` is in `.gitignore`; `.env.example` is committed.
- [ ] Supabase > Authentication > Policies: RLS is ON for `spots` and
      `submissions`. `spots`: public read only. `submissions`: insert only.
- [ ] Never ship the `service_role` key in the app.
- [ ] Add rate-limit / length checks on submissions (spam protection).

## 2. Routing
- [ ] OSRM public demo server is for prototypes only (rate-limited, no SLA).
      Fine for friends; swap to a hosted router (OpenRouteService free tier,
      Mapbox, or Google Directions) before real traffic.

## 3. Web (public link) -- Vercel, free
1. In `app.json`: `"web": { "bundler": "metro", "output": "single" }`
2. `npx expo export --platform web` (check that `dist/` appears and loads)
3. Push repo to GitHub, import it at vercel.com, add the two EXPO_PUBLIC_ env
   vars in Vercel > Settings > Environment Variables, deploy.
4. Open on a phone, Share > Add to Home Screen.

## 4. Shareable phone app -- free
- Android: `npm i -g eas-cli && eas login && eas init`
  then `eas build -p android --profile preview` -> shareable APK link.
- iPhone (no $99 account): friends open the project in Expo Go through an
  update link: `eas update:configure` then
  `eas update --branch preview --message "first share"`.
  (Real iOS installs without Expo Go need an Apple Developer account, $99/yr.)

## 5. Before inviting people
- [ ] Test on one iPhone and one Android phone, plus mobile Safari/Chrome.
- [ ] Add a short privacy note (location is used on-device; submissions are
      stored in Supabase).
- [ ] README: add the live link and 2-3 screenshots.

## Web map
Create `components/Map.web.js` exporting the same props your phone map uses
(markers, route polyline, fit-to-bounds). Expo automatically picks `.web.js`
on web, so `App.js` does not change much.
