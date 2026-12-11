import { useState } from "react";
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  ActivityIndicator,
  Platform,
} from "react-native";
import { supabase } from "../lib/supabase";
import { deviceId } from "../lib/saved";
import { track } from "../lib/track";

// The deployed function's address in Supabase. It's displayed as "plan-trip"
// in the dashboard, but Supabase gave it the URL name "smart-action".
// Code: supabase/functions/plan-trip/index.ts
const PLAN_FUNCTION = "smart-action";

// Starter ideas people can tap instead of typing.
const IDEAS = [
  "Weekend trip from NJ, staying in Arlington. We love food and want some free stuff.",
  "Free day in DC with friends, mix of museums and outdoors.",
  "Rainy Saturday, something fun indoors for 4 people under $30 each.",
  "Date night in Arlington: dinner plus something to do after.",
  "Staying near Baltimore for the weekend: food, the harbor and cheap things to do.",
  "Driving down from NJ, stopping in Delaware on the way: what should we do?",
  "Saturday in the Lower East Side and Greenwich Village: food, vintage shops and a comedy show.",
  "Cheap day in Brooklyn with friends: Williamsburg, DUMBO and good pizza.",
  "Visiting Jersey City and Hoboken: waterfront views, brunch and something fun at night.",
];

// Friendly messages for when the planner can't answer.
const ERRORS = {
  paused:
    "✨ The trip planner is taking a break for now. You can still explore everything on the map: try the 🔥 Trending and Free filters, or use Route to find stops along your drive.",
  limit:
    "You've made a lot of plans! 😄 Give it a little while and try again. Your saved spots (♡) are still in Saved.",
  busy: "Couldn't make your plan right now. Please try again in a minute.",
};

// Full-screen AI planner. onPickSpot(spot) shows a stop on the map.
export default function PlanTrip({ visible, onClose, onPickSpot }) {
  const [input, setInput] = useState("");
  const [chat, setChat] = useState([]); // [{role, content}] sent to the planner
  const [result, setResult] = useState(null); // { plan, spots }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function ask(text) {
    const msg = (text ?? input).trim();
    if (msg.length < 3 || busy) return;
    const nextChat = [...chat, { role: "user", content: msg }];
    track(chat.length ? "plan_update" : "plan");
    setBusy(true);
    setError(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke(PLAN_FUNCTION, {
        body: { messages: nextChat, device: await deviceId() },
      });
      if (fnError || !data) throw fnError || new Error("no data");
      if (data.error) {
        setError(ERRORS[data.error] || ERRORS.busy);
        return;
      }
      // Remember the plan so follow-ups ("make dinner cheaper") can change it.
      setChat([...nextChat, { role: "assistant", content: JSON.stringify(data.plan) }]);
      setResult(data);
      setInput("");
    } catch {
      setError(ERRORS.busy);
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setChat([]);
    setResult(null);
    setError(null);
    setInput("");
  }

  const plan = result?.plan;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Text style={styles.title}>✨ Plan my trip</Text>
          <TouchableOpacity onPress={onClose} hitSlop={10}>
            <Text style={styles.close}>Close</Text>
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {!plan && !busy && (
            <>
              <Text style={styles.sub}>
                Tell us who&apos;s coming, when, where you&apos;re staying, and what you&apos;re into.
                We&apos;ll plan it with real spots from theSpot.
              </Text>
              <Text style={styles.disclaimer}>
                Plans are made by AI and can get hours or prices wrong, so double-check before you go.
                Don&apos;t include private info like your address or phone number.
              </Text>
              <Text style={styles.label}>Or start with an idea:</Text>
              {IDEAS.map((idea) => (
                <TouchableOpacity key={idea} style={styles.idea} onPress={() => setInput(idea)}>
                  <Text style={styles.ideaText}>{idea}</Text>
                </TouchableOpacity>
              ))}
            </>
          )}

          {busy && (
            <View style={styles.loading}>
              <ActivityIndicator size="large" color="#e11d48" />
              <Text style={styles.loadingText}>Planning your trip… this takes about 30 seconds.</Text>
            </View>
          )}

          {error && !busy && <Text style={styles.error}>{error}</Text>}

          {plan && !busy && (
            <View>
              <Text style={styles.planTitle}>{plan.title}</Text>
              <Text style={styles.summary}>{plan.summary}</Text>
              {plan.days.map((day, i) => (
                <View key={i} style={styles.day}>
                  <Text style={styles.dayLabel}>{day.label}</Text>
                  {day.stops.map((stop, j) => {
                    const spot = stop.spot_id != null ? result.spots[stop.spot_id] : null;
                    return (
                      <TouchableOpacity
                        key={j}
                        style={styles.stop}
                        disabled={!spot}
                        onPress={() => {
                          onPickSpot({ ...spot, whyViral: spot.why_viral });
                          onClose();
                        }}
                      >
                        <Text style={styles.time}>{stop.time}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.stopName, spot && styles.stopLink]}>
                            {stop.name}
                            {spot ? "  ›" : ""}
                          </Text>
                          <Text style={styles.note}>{stop.note}</Text>
                          {spot?.price && <Text style={styles.meta}>{spot.price}</Text>}
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              ))}
              {plan.tips.length > 0 && (
                <View style={styles.tips}>
                  <Text style={styles.dayLabel}>Tips</Text>
                  {plan.tips.map((t, i) => (
                    <Text key={i} style={styles.tip}>• {t}</Text>
                  ))}
                </View>
              )}
              <TouchableOpacity onPress={startOver}>
                <Text style={styles.startOver}>Start a new plan</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>

        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            value={input}
            onChangeText={setInput}
            placeholder={plan ? "Change something… e.g. make dinner cheaper" : "Describe your trip…"}
            multiline
            maxLength={1000}
            editable={!busy}
          />
          <TouchableOpacity
            style={[styles.send, (busy || input.trim().length < 3) && styles.sendOff]}
            onPress={() => ask()}
            disabled={busy || input.trim().length < 3}
          >
            <Text style={styles.sendText}>{plan ? "Update" : "Plan it"}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingTop: Platform.OS === "ios" ? 60 : 24,
    paddingBottom: 8,
  },
  title: { fontSize: 24, fontWeight: "700", color: "#111" },
  close: { fontSize: 15, color: "#666" },
  body: { padding: 20, paddingTop: 8, paddingBottom: 40 },
  sub: { fontSize: 15, color: "#444", lineHeight: 21, marginBottom: 16 },
  label: { fontSize: 13, fontWeight: "600", color: "#888", marginBottom: 8 },
  disclaimer: { fontSize: 12, color: "#888", lineHeight: 17, marginBottom: 14 },
  idea: { backgroundColor: "#fff1f4", borderRadius: 12, padding: 12, marginBottom: 8 },
  ideaText: { fontSize: 14, color: "#111" },
  loading: { alignItems: "center", paddingVertical: 60 },
  loadingText: { marginTop: 14, color: "#555", fontSize: 14, textAlign: "center" },
  error: { color: "#9f1239", backgroundColor: "#fff1f4", padding: 14, borderRadius: 12, lineHeight: 20 },
  planTitle: { fontSize: 22, fontWeight: "700", color: "#111" },
  summary: { fontSize: 15, color: "#333", marginTop: 6, lineHeight: 21 },
  day: { marginTop: 20 },
  dayLabel: { fontSize: 17, fontWeight: "700", color: "#e11d48", marginBottom: 6 },
  stop: {
    flexDirection: "row",
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#ddd",
  },
  time: { width: 78, fontSize: 13, fontWeight: "600", color: "#555", paddingTop: 2 },
  stopName: { fontSize: 16, fontWeight: "600", color: "#111" },
  stopLink: { color: "#111", textDecorationLine: "underline" },
  note: { fontSize: 14, color: "#444", marginTop: 2, lineHeight: 19 },
  meta: { fontSize: 12, color: "#888", marginTop: 2 },
  tips: { marginTop: 20 },
  tip: { fontSize: 14, color: "#333", marginBottom: 4, lineHeight: 19 },
  startOver: { color: "#2563eb", fontWeight: "600", marginTop: 24, textAlign: "center" },
  inputBar: {
    flexDirection: "row",
    alignItems: "flex-end",
    padding: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#ddd",
    paddingBottom: Platform.OS === "ios" ? 30 : 12,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ddd",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 120,
    color: "#111",
  },
  send: {
    backgroundColor: "#e11d48",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginLeft: 8,
  },
  sendOff: { opacity: 0.4 },
  sendText: { color: "white", fontWeight: "700" },
});
