// Browser version of the map. Same props/methods App.js already uses from
// react-native-maps (MapView, Marker, Polyline, fitToCoordinates,
// animateToRegion), drawn with Leaflet + OpenStreetMap tiles.
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Polyline as LeafletPolyline,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";

function useLeafletCss() {
  useEffect(() => {
    if (document.querySelector(`link[href="${LEAFLET_CSS}"]`)) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = LEAFLET_CSS;
    // once the stylesheet is in, tell Leaflet to re-measure the map
    link.onload = () => window.dispatchEvent(new Event("resize"));
    document.head.appendChild(link);
  }, []);
}

// react-native-maps describes zoom as a lat/lon span; Leaflet uses zoom levels.
const zoomFromDelta = (delta) =>
  Math.max(1, Math.min(18, Math.round(Math.log2(360 / (delta || 0.06)))));

// Lives inside the map: hands the Leaflet map to our ref and forwards taps.
function Bridge({ onReady, onPress }) {
  const map = useMap();
  useEffect(() => {
    onReady(map);
    return () => onReady(null);
  }, [map, onReady]);
  useMapEvents({ click: () => onPress && onPress() });
  return null;
}

const MapView = forwardRef(function MapView(
  { initialRegion, onPress, children },
  ref
) {
  useLeafletCss();
  const mapRef = useRef(null);
  const pending = useRef(null); // a call made before the map finished loading

  const handleReady = useCallback((map) => {
    mapRef.current = map;
    if (map && pending.current) {
      pending.current(map);
      pending.current = null;
    }
  }, []);

  const run = (fn) => {
    if (mapRef.current) fn(mapRef.current);
    else pending.current = fn;
  };

  useImperativeHandle(ref, () => ({
    fitToCoordinates(coords, options = {}) {
      if (!coords || coords.length === 0) return;
      const pad = options.edgePadding || {};
      run((map) =>
        map.fitBounds(
          coords.map((c) => [c.latitude, c.longitude]),
          {
            paddingTopLeft: [pad.left || 0, pad.top || 0],
            paddingBottomRight: [pad.right || 0, pad.bottom || 0],
            animate: !!options.animated,
            maxZoom: 17,
          }
        )
      );
    },
    animateToRegion(region, duration = 500) {
      run((map) =>
        map.flyTo(
          [region.latitude, region.longitude],
          zoomFromDelta(region.latitudeDelta),
          { duration: duration / 1000 }
        )
      );
    },
  }));

  const center = initialRegion
    ? [initialRegion.latitude, initialRegion.longitude]
    : [0, 0];
  const zoom = initialRegion ? zoomFromDelta(initialRegion.latitudeDelta) : 2;

  return (
    <MapContainer
      center={center}
      zoom={zoom}
      zoomControl={false}
      // zIndex 0 keeps Leaflet's internal layers underneath the app's buttons
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 0 }}
    >
      <TileLayer
        attribution="&copy; OpenStreetMap contributors"
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ZoomControl position="bottomright" />
      <Bridge onReady={handleReady} onPress={onPress} />
      {children}
    </MapContainer>
  );
});

export default MapView;

export function Marker({ coordinate, onPress }) {
  return (
    <CircleMarker
      center={[coordinate.latitude, coordinate.longitude]}
      radius={9}
      pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#e11d48", fillOpacity: 1 }}
      bubblingMouseEvents={false} // a pin tap must not also count as a map tap
      eventHandlers={{
        click: () => onPress && onPress({ stopPropagation() {} }),
      }}
    />
  );
}

export function Polyline({ coordinates, strokeWidth = 4, strokeColor = "#2563eb" }) {
  return (
    <LeafletPolyline
      positions={coordinates.map((c) => [c.latitude, c.longitude])}
      pathOptions={{ color: strokeColor, weight: strokeWidth }}
    />
  );
}
