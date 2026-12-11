import { useCallback, useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SITE_URL } from "./SpotActions";
import {
  myFriends,
  removeFriend,
  requestFriend,
  respondFriend,
  searchUsers,
} from "../lib/social";
import { track } from "../lib/track";

// Account screen: sign up / log in, username, friends.
// auth comes from useAuth(). onFriendsChanged() lets the map refresh friends' saves.
export default function Account({
  visible, onClose, auth, inviteWaiting, onFriendsChanged, onShowTerms,
}) {
  const { user, profile } = auth;
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.header}>
          <Text style={styles.title}>{profile ? `@${profile.username}` : "Your account"}</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.close}>Close</Text>
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {inviteWaiting && !profile && (
            <Text style={styles.banner}>
              A friend invited you! Sign up or log in and you&apos;ll be friends right away.
            </Text>
          )}
          {!user && <SignIn auth={auth} />}
          {user && !profile && <PickUsername auth={auth} />}
          {user && profile && (
            <Profile auth={auth} visible={visible} onFriendsChanged={onFriendsChanged} />
          )}
          <TouchableOpacity style={styles.secondary} onPress={onShowTerms}>
            <Text style={styles.link}>Terms & Privacy</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function SignIn({ auth }) {
  const [mode, setMode] = useState("signup");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  async function go() {
    if (!email.includes("@")) return setMessage("Please enter your email.");
    if (password.length < 6) return setMessage("Passwords need at least 6 characters.");
    if (mode === "signup" && username.trim().length < 3) {
      return setMessage("Pick a username (3 to 20 letters or numbers).");
    }
    setBusy(true);
    setMessage(null);
    const problem = mode === "signup"
      ? await auth.signUp(email, password, username)
      : await auth.signIn(email, password);
    setBusy(false);
    if (problem) setMessage(problem);
  }

  return (
    <View>
      <Text style={styles.lead}>
        Browsing works without an account. With one, your saves follow you to any phone,
        you can add friends and see what they save, and you get picks just for you.
      </Text>
      <View style={styles.tabs}>
        {[["signup", "Sign up"], ["login", "Log in"]].map(([key, label]) => (
          <TouchableOpacity
            key={key}
            style={[styles.tab, mode === key && styles.tabActive]}
            onPress={() => {
              setMode(key);
              setMessage(null);
            }}
          >
            <Text style={[styles.tabText, mode === key && styles.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {mode === "signup" && (
        <>
          <Text style={styles.label}>Username</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={(t) => setUsername(t.toLowerCase().replace(/[^a-z0-9_.]/g, ""))}
            placeholder="e.g. trisha"
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={20}
          />
        </>
      )}
      <Text style={styles.label}>Email</Text>
      <TextInput
        style={styles.input}
        value={email}
        onChangeText={setEmail}
        placeholder="you@email.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
      />
      <Text style={styles.label}>Password</Text>
      <TextInput
        style={styles.input}
        value={password}
        onChangeText={setPassword}
        placeholder="At least 6 characters"
        secureTextEntry
        autoComplete={mode === "signup" ? "new-password" : "current-password"}
        onSubmitEditing={go}
      />
      {message && <Text style={styles.error}>{message}</Text>}
      <TouchableOpacity style={styles.primary} onPress={go} disabled={busy}>
        <Text style={styles.primaryText}>
          {busy ? "One sec…" : mode === "signup" ? "Create account" : "Log in"}
        </Text>
      </TouchableOpacity>
      <Text style={styles.small}>
        By creating an account you agree to our Terms. Your username and saves are visible to
        your friends; your email is never shown.
      </Text>
    </View>
  );
}

function PickUsername({ auth }) {
  const [username, setUsername] = useState("");
  const [message, setMessage] = useState(null);
  return (
    <View>
      <Text style={styles.lead}>One last thing: pick a username so friends can find you.</Text>
      <TextInput
        style={styles.input}
        value={username}
        onChangeText={(t) => setUsername(t.toLowerCase().replace(/[^a-z0-9_.]/g, ""))}
        placeholder="e.g. trisha"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={20}
      />
      {message && <Text style={styles.error}>{message}</Text>}
      <TouchableOpacity
        style={styles.primary}
        onPress={async () => setMessage(await auth.pickUsername(username))}
      >
        <Text style={styles.primaryText}>Save username</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.secondary} onPress={auth.signOut}>
        <Text style={styles.secondaryText}>Log out</Text>
      </TouchableOpacity>
    </View>
  );
}

function Profile({ auth, visible, onFriendsChanged }) {
  const [people, setPeople] = useState([]); // my_friends()
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [note, setNote] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const reload = useCallback(() => {
    myFriends().then(setPeople).catch(() => {});
  }, []);

  useEffect(() => {
    if (visible) reload();
  }, [visible, reload]);

  async function search(text) {
    setQuery(text);
    if (text.trim().length < 2) return setResults([]);
    try {
      setResults(await searchUsers(text));
    } catch {
      setResults([]);
    }
  }

  async function act(fn) {
    try {
      await fn();
    } catch (e) {
      setNote(e.message);
    }
    reload();
    if (query.trim().length >= 2) search(query);
    onFriendsChanged?.();
  }

  async function invite() {
    track("invite_share");
    const url = `${SITE_URL}/?invite=${auth.profile.invite_code}`;
    const message = "Join me on theSpot! We can see each other's favorite spots:";
    try {
      await Share.share(
        Platform.OS === "ios" ? { message, url } : { message: `${message} ${url}`, url }
      );
    } catch {
      if (Platform.OS === "web" && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setNote("Invite link copied! Paste it in a text to your friends.");
      }
    }
  }

  const friends = people.filter((p) => p.status === "friends");
  const incoming = people.filter((p) => p.status === "wants_you");
  const outgoing = people.filter((p) => p.status === "requested");

  return (
    <View>
      <TouchableOpacity style={styles.primary} onPress={invite}>
        <Text style={styles.primaryText}>Invite friends</Text>
      </TouchableOpacity>
      <Text style={styles.small}>
        Send your link to friends. When they open it and sign up, you&apos;re friends.
      </Text>
      {note && <Text style={styles.note}>{note}</Text>}

      <Text style={styles.section}>Find friends</Text>
      <TextInput
        style={styles.input}
        value={query}
        onChangeText={search}
        placeholder="Search usernames"
        autoCapitalize="none"
        autoCorrect={false}
      />
      {results.map((r) => (
        <Row key={r.username} name={r.username}>
          {r.status === "none" && (
            <Small label="Add" onPress={() => act(async () => {
              track("friend_request");
              const res = await requestFriend(r.username);
              if (res !== "requested" && res !== "friends") setNote(res);
            })} />
          )}
          {r.status === "requested" && <Text style={styles.muted}>Requested</Text>}
          {r.status === "wants_you" && (
            <Small label="Accept" onPress={() => act(() => {
              track("friend_accept");
              return respondFriend(r.username, true);
            })} />
          )}
          {r.status === "friends" && <Text style={styles.muted}>Friends ✓</Text>}
        </Row>
      ))}
      {query.trim().length >= 2 && results.length === 0 && (
        <Text style={styles.muted}>No one found with that username.</Text>
      )}

      {incoming.length > 0 && <Text style={styles.section}>Friend requests</Text>}
      {incoming.map((p) => (
        <Row key={p.username} name={p.username}>
          <Small label="Accept" onPress={() => act(() => {
            track("friend_accept");
            return respondFriend(p.username, true);
          })} />
          <Small label="Decline" quiet onPress={() => act(() => respondFriend(p.username, false))} />
        </Row>
      ))}

      <Text style={styles.section}>Friends ({friends.length})</Text>
      {friends.length === 0 && (
        <Text style={styles.muted}>No friends yet. Invite some or search their usernames!</Text>
      )}
      {friends.map((p) => (
        <Row key={p.username} name={p.username} detail={`${p.saves} saves`}>
          <Small label="Remove" quiet onPress={() => act(() => removeFriend(p.username))} />
        </Row>
      ))}
      {outgoing.map((p) => (
        <Row key={p.username} name={p.username}>
          <Text style={styles.muted}>Requested</Text>
        </Row>
      ))}

      <TouchableOpacity style={[styles.secondary, { marginTop: 32 }]} onPress={auth.signOut}>
        <Text style={styles.secondaryText}>Log out</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.secondary}
        onPress={async () => {
          if (!confirmDelete) return setConfirmDelete(true);
          const problem = await auth.deleteAccount();
          if (problem) setNote(problem);
        }}
      >
        <Text style={[styles.secondaryText, { color: "#b91c1c" }]}>
          {confirmDelete ? "Tap again to delete your account forever" : "Delete account"}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function Row({ name, detail, children }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName}>@{name}</Text>
        {detail && <Text style={styles.muted}>{detail}</Text>}
      </View>
      <View style={styles.rowActions}>{children}</View>
    </View>
  );
}

function Small({ label, onPress, quiet }) {
  return (
    <TouchableOpacity style={[styles.smallBtn, quiet && styles.smallQuiet]} onPress={onPress}>
      <Text style={[styles.smallText, quiet && styles.smallQuietText]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "white" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: Platform.OS === "ios" ? 60 : 24,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  title: { fontSize: 22, fontWeight: "800", color: "#111" },
  close: { fontSize: 16, color: "#e11d48", fontWeight: "600" },
  body: { padding: 20, paddingBottom: 60, maxWidth: 560, width: "100%", alignSelf: "center" },
  banner: {
    backgroundColor: "#fff1f4", color: "#9f1239", padding: 12, borderRadius: 12,
    marginBottom: 16, lineHeight: 20,
  },
  lead: { fontSize: 15, color: "#333", lineHeight: 22, marginBottom: 16 },
  tabs: { flexDirection: "row", backgroundColor: "#f3f4f6", borderRadius: 12, padding: 4, marginBottom: 8 },
  tab: { flex: 1, paddingVertical: 10, borderRadius: 10, alignItems: "center" },
  tabActive: { backgroundColor: "white", elevation: 1, shadowOpacity: 0.08, shadowRadius: 3 },
  tabText: { fontSize: 15, color: "#666", fontWeight: "600" },
  tabTextActive: { color: "#111" },
  label: { fontSize: 14, fontWeight: "600", color: "#333", marginTop: 14, marginBottom: 6 },
  input: {
    borderWidth: 1, borderColor: "#ddd", borderRadius: 12, paddingHorizontal: 14,
    paddingVertical: 12, fontSize: 16, color: "#111",
  },
  error: { color: "#c0392b", marginTop: 12 },
  note: { color: "#166534", marginTop: 10 },
  primary: {
    backgroundColor: "#e11d48", borderRadius: 24, paddingVertical: 14,
    alignItems: "center", marginTop: 20,
  },
  primaryText: { color: "white", fontSize: 16, fontWeight: "700" },
  secondary: { paddingVertical: 12, alignItems: "center" },
  secondaryText: { fontSize: 15, color: "#555", fontWeight: "600" },
  link: { fontSize: 13, color: "#888", textDecorationLine: "underline" },
  small: { fontSize: 12, color: "#888", marginTop: 10, lineHeight: 17 },
  section: { fontSize: 17, fontWeight: "700", color: "#111", marginTop: 28, marginBottom: 8 },
  muted: { fontSize: 13, color: "#888" },
  row: {
    flexDirection: "row", alignItems: "center", paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: "#f1f1f1",
  },
  rowName: { fontSize: 16, fontWeight: "600", color: "#111" },
  rowActions: { flexDirection: "row", gap: 8, alignItems: "center" },
  smallBtn: { backgroundColor: "#e11d48", borderRadius: 16, paddingHorizontal: 14, paddingVertical: 7 },
  smallText: { color: "white", fontWeight: "700", fontSize: 13 },
  smallQuiet: { backgroundColor: "#f3f4f6" },
  smallQuietText: { color: "#444" },
});
