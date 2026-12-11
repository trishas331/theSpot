import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";

// theSpot's Terms of Use and Privacy notice, in plain language.
// Shown from the "Terms & Privacy" link on the map, the Add a spot form and the
// trip planner. On the web it also opens with ...?terms
// If you change it, update UPDATED.
const UPDATED = "December 11, 2026";

const SECTIONS = [
  ["Using theSpot", [
    "theSpot helps you find places to eat, drink, shop, relax and explore, including cheap and free things to do and stops along your route, in the DC area (DC, Maryland, Northern Virginia, Baltimore and Delaware) and New York (the five boroughs and North Jersey). By using the app or website you agree to these terms. If you don't agree, please don't use theSpot.",
    "You must be at least 13 years old to use theSpot.",
  ]],
  ["Information may be wrong", [
    "Places, hours, prices and events come from public map data, news, social media and other users. They can be out of date or wrong. Always check with the place before you go, especially for events, hours, prices and tickets.",
    "theSpot doesn't own, run or endorse the places listed, and isn't responsible for what happens there.",
  ]],
  ["AI trip planner", [
    "The trip planner uses AI (Claude, made by Anthropic) to suggest plans. AI can make mistakes: it may get times, distances, prices or opening hours wrong. Treat plans as ideas, not promises, and double-check before you go.",
    "What you type into the planner is sent to Anthropic to create your plan. Don't type private information like your full name, phone number, home address or payment details.",
  ]],
  ["Directions and safety", [
    "Routes and directions are estimates. Follow road signs and local laws, and never use the app while driving. Use good judgment about your safety, especially at night or in places you don't know.",
  ]],
  ["Suggesting a spot", [
    "When you suggest a spot, only post real places and true information that you have the right to share. Don't post spam, ads, private homes, personal information about other people, or anything illegal, hateful, harassing or sexual.",
    "Suggestions are checked (with help from AI) and reviewed before they appear. We can edit, approve or remove any suggestion for any reason.",
    "By suggesting a spot, you let theSpot show, edit and share what you sent in the app and on the website, for free and without credit.",
  ]],
  ["Privacy", [
    "Accounts are optional. You can browse and save spots without one.",
    "If you create an account, we keep your email, your username and a securely scrambled version of your password (handled by our database provider, Supabase). Your email is never shown to anyone.",
    "Friends you add can see your username and the spots you save. Other people can find you by your username. We use your saves (and other people's) to suggest spots you might like.",
    "You can delete your account anytime from the Account screen. That removes your username, saves and friends.",
    "Without an account, your phone or browser keeps a random code (not linked to who you are) so the app can remember your saved spots and count how many different people use it.",
    "We collect anonymous usage stats, like which buttons and spots get tapped, to see what people like and improve the app. We don't sell your information or show ads based on it.",
    "To prevent spam, the app uses your internet (IP) address, but only stores it as a scrambled code that can't easily be turned back into the address.",
    "Your location is only used if you allow it, to show where you are and plan routes from there. It's sent to the map and route services to do that, and theSpot doesn't store it.",
    "Services that help run theSpot: Supabase (database), Vercel (website), Anthropic (AI planner and spot checking), OpenStreetMap and OSRM (maps, address search and routes), Google Maps (when you tap Directions) and Overture Maps (place data). Each has its own privacy policy.",
  ]],
  ["Links to other sites", [
    "theSpot links to other websites and apps, like TikTok, Instagram, news sites and Google Maps. We're not responsible for their content or how they use your information.",
  ]],
  ["No guarantees", [
    "theSpot is provided \"as is\" for free, without any guarantees. It may change, have errors or be unavailable at times. As far as the law allows, theSpot and its creator aren't responsible for any loss, injury or damage from using the app or the places in it.",
  ]],
  ["Changes", [
    "We may update these terms as the app grows. The date at the top shows the latest version. If you keep using theSpot after a change, you agree to the new terms.",
  ]],
];

export default function Terms({ visible, onClose }) {
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.title}>Terms & Privacy</Text>
          <Text style={styles.updated}>Last updated {UPDATED}</Text>
          {SECTIONS.map(([heading, paras]) => (
            <View key={heading} style={styles.section}>
              <Text style={styles.heading}>{heading}</Text>
              {paras.map((p) => (
                <Text key={p.slice(0, 30)} style={styles.para}>{p}</Text>
              ))}
            </View>
          ))}
        </ScrollView>
        <TouchableOpacity style={styles.close} onPress={onClose}>
          <Text style={styles.closeText}>Close</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  body: { padding: 20, paddingTop: 60, paddingBottom: 100, maxWidth: 700, width: "100%", alignSelf: "center" },
  title: { fontSize: 26, fontWeight: "800", color: "#111" },
  updated: { fontSize: 13, color: "#888", marginTop: 4, marginBottom: 12 },
  section: { marginTop: 14 },
  heading: { fontSize: 17, fontWeight: "700", color: "#e11d48", marginBottom: 6 },
  para: { fontSize: 15, color: "#222", lineHeight: 22, marginBottom: 8 },
  close: {
    position: "absolute", left: 20, right: 20, bottom: 30,
    backgroundColor: "#e11d48", borderRadius: 24, paddingVertical: 14, alignItems: "center",
  },
  closeText: { color: "white", fontSize: 16, fontWeight: "700" },
});
