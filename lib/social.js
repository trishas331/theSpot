import { supabase } from "./supabase";
import { fetchSpotsByIds } from "./spots";

// Friends and "For you". All of it runs on theSpot's own data (no AI).

// Spots your friends saved: { who: Map(spot id -> [usernames]), spots: [...] }
export async function fetchFriendsSaves() {
  const { data, error } = await supabase.rpc("friends_saves");
  if (error) throw error;
  const who = new Map(data.map((r) => [r.spot_id, r.usernames]));
  return { who, spots: await fetchSpotsByIds([...who.keys()]) };
}

// Picks for you: { why: Map(spot id -> reason), spots: [...] best first }
export async function fetchForYou() {
  const { data, error } = await supabase.rpc("for_you", { p_limit: 60 });
  if (error) throw error;
  const why = new Map(data.map((r) => [r.spot_id, r.reason]));
  const spots = await fetchSpotsByIds([...why.keys()]);
  const order = new Map(data.map((r, i) => [r.spot_id, i]));
  return { why, spots: spots.sort((a, b) => order.get(a.id) - order.get(b.id)) };
}

const call = async (fn, args) => {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data;
};

export const myFriends = () => call("my_friends");
export const searchUsers = (q) => call("search_users", { p_query: q });
export const requestFriend = (username) => call("request_friend", { p_username: username });
export const respondFriend = (username, accept) =>
  call("respond_friend", { p_username: username, p_accept: accept });
export const removeFriend = (username) => call("remove_friend", { p_username: username });
export const acceptInvite = (code) => call("accept_invite", { p_code: code });
