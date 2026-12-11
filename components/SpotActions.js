import { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet, Linking, Platform, Share } from "react-native";
import { track } from "../lib/track";

export const SITE_URL = "https://thespot-tau.vercel.app";

export function spotLink(spot) {
  return `${SITE_URL}/?spot=${spot.id}`;
}

// Row of buttons under a spot: Directions · Share · Website / See post.
export default function SpotActions({ spot }) {
  const [note, setNote] = useState(null);

  function directions() {
    track("directions", { spotId: spot.id });
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${spot.lat},${spot.lon}`
    );
  }

  async function share() {
    track("share", { spotId: spot.id });
    const url = spotLink(spot);
    const message = spot.whyViral
      ? `${spot.name}: ${spot.whyViral}`
      : `${spot.name} on theSpot`;
    try {
      await Share.share(
        Platform.OS === "ios" ? { message, url } : { message: `${message} ${url}`, url }
      );
    } catch {
      // Some desktop browsers can't open a share menu: copy the link instead.
      if (Platform.OS === "web" && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setNote("Link copied!");
        setTimeout(() => setNote(null), 2000);
      }
    }
  }

  const link = spot.source_url;
  const isPost = link && /tiktok|instagram|reddit/.test(link);
  const isArticle = link && /eater\.com|washingtonian|arlnow|alxnow|ffxnow|citypaper/.test(link);

  return (
    <View>
      <View style={styles.row}>
        <Button label="Directions" onPress={directions} />
        <Button label="Share" onPress={share} />
        {link && (
          <Button label={isPost ? "See post" : isArticle ? "Read article" : "Website"} onPress={() => {
              track("website", { spotId: spot.id });
              Linking.openURL(link);
            }} />
        )}
      </View>
      {note && <Text style={styles.note}>{note}</Text>}
    </View>
  );
}

function Button({ label, onPress }) {
  return (
    <TouchableOpacity style={styles.btn} onPress={onPress}>
      <Text style={styles.btnText}>{label}</Text>
    </TouchableOpacity>
  );
}

// Heart button for saving a spot.
export function SaveButton({ saved, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} hitSlop={10} accessibilityLabel={saved ? "Unsave" : "Save"}>
      <Text style={[styles.heart, saved && styles.heartOn]}>{saved ? "♥" : "♡"}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", marginTop: 12 },
  btn: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
    marginRight: 8,
  },
  btnText: { fontSize: 13, fontWeight: "600", color: "#111" },
  note: { fontSize: 12, color: "#16a34a", marginTop: 6 },
  heart: { fontSize: 26, color: "#94a3b8" },
  heartOn: { color: "#e11d48" },
});
