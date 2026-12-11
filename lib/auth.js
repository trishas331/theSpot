import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { track } from "./track";

// Who is signed in, and their theSpot username.
// user: the Supabase account (or null) · profile: { username, invite_code } (or null)
export function useAuth() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [ready, setReady] = useState(false);

  const loadProfile = useCallback(async (u) => {
    if (!u) {
      setProfile(null);
      return;
    }
    const { data } = await supabase.rpc("my_profile");
    setProfile(data?.[0] ?? null);
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const u = data.session?.user ?? null;
      setUser(u);
      loadProfile(u).finally(() => setReady(true));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null;
      setUser((prev) => (prev?.id === u?.id ? prev : u));
      loadProfile(u);
    });
    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  // Returns null when it worked, or a message to show.
  const signUp = useCallback(async (email, password, username) => {
    const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
    if (error) return error.message;
    if (!data.session) return "Check your email to confirm your account, then log in.";
    track("sign_up");
    return claimUsername(username, () => loadProfile(data.session.user));
  }, [loadProfile]);

  const signIn = useCallback(async (email, password) => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return error.message === "Invalid login credentials"
      ? "Wrong email or password." : error.message;
    track("sign_in");
    return null;
  }, []);

  const pickUsername = useCallback(
    (username) => claimUsername(username, () => loadProfile(user)),
    [user, loadProfile]
  );

  const signOut = useCallback(() => supabase.auth.signOut(), []);

  const deleteAccount = useCallback(async () => {
    const { error } = await supabase.rpc("delete_my_account");
    if (error) return error.message;
    await supabase.auth.signOut();
    return null;
  }, []);

  return { user, profile, ready, signUp, signIn, signOut, pickUsername, deleteAccount };
}

async function claimUsername(username, reload) {
  const { data, error } = await supabase.rpc("claim_username", { p_username: username });
  if (error) return error.message;
  if (data !== "ok") return data;
  await reload();
  return null;
}
