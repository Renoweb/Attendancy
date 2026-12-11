import dayjs from "dayjs";
import { supabase } from "@/lib/supabaseClient";

/*
 * workDay — every database step behind Start / Break / Resume / Log Off.
 *
 * Rules every function here follows:
 *   1. Never assume a write worked: check `error` AND that a row came back.
 *      Anything that fails throws a WorkDayError with a human message.
 *   2. Never trust what the screen thinks: the running session is always
 *      looked up in the database right before it is changed.
 *   3. Be idempotent: pressing a button twice, or in two tabs, never creates
 *      a second running session or a second attendance row.
 */

export class WorkDayError extends Error {
  constructor(message, { cause, code } = {}) {
    super(message);
    this.name = "WorkDayError";
    this.cause = cause;
    this.code = code;
  }
}

export const todayStr = () => dayjs().format("YYYY-MM-DD");

const isUniqueViolation = (error) => error?.code === "23505";

// Turn Supabase / network errors into something a person can act on
function wrap(error, fallback) {
  if (!error) return new WorkDayError(fallback);
  if (error instanceof WorkDayError) return error;
  const msg = String(error.message || "");
  if (/failed to fetch|network|load failed|fetch/i.test(msg)) {
    return new WorkDayError(
      "No connection. Check your internet and try again.",
      { cause: error, code: "NETWORK" },
    );
  }
  if (
    error.code === "PGRST301" ||
    /jwt|token|expired/i.test(msg) ||
    error.status === 401
  ) {
    return new WorkDayError(
      "Your login has expired. Please refresh the page or sign in again.",
      { cause: error, code: "AUTH" },
    );
  }
  return new WorkDayError(fallback, { cause: error, code: error.code });
}

/**
 * The signed-in user with a FRESH access token.
 * Tabs left open for hours (or phones waking from sleep) can hold an expired
 * token; the database then silently rejects writes. Refresh it first.
 */
export async function getActiveUser() {
  let {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error) throw wrap(error, "Could not check your login.");

  const expiresSoon =
    session?.expires_at && session.expires_at * 1000 - Date.now() < 60_000;
  if (!session || expiresSoon) {
    const res = await supabase.auth.refreshSession();
    if (res.error || !res.data?.session) {
      throw new WorkDayError("Your login has expired. Please sign in again.", {
        cause: res.error,
        code: "AUTH",
      });
    }
    session = res.data.session;
  }
  return { user: session.user, accessToken: session.access_token };
}

/**
 * Today's running session (end_time IS NULL).
 *
 * Only TODAY's: sessions left running from an earlier day belong to the
 * Supabase cron job "auto-close-work-sessions", which closes them at
 * 23:59:59 IST of their own day and marks that day's attendance. The app must
 * not touch them, or it would log off / mark attendance on the wrong day.
 */
export async function fetchOpenSession(userId, date = todayStr()) {
  const { data, error } = await supabase
    .from("work_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("date", date)
    .is("end_time", null)
    .order("start_time", { ascending: false })
    .limit(1);
  if (error) throw wrap(error, "Could not read your running session.");
  return data?.[0] || null;
}

/**
 * Everything the Work Day card needs, read in parallel.
 * Returns { state, openSession, sessions, draft }.
 */
export async function fetchDayState(userId, date = todayStr()) {
  const [draftRes, attRes, sessRes, open] = await Promise.all([
    supabase
      .from("work_summary_drafts")
      .select("draft_content, updated_at")
      .eq("user_id", userId)
      .eq("date", date)
      .maybeSingle(),
    supabase
      .from("attendance")
      .select("id")
      .eq("user_id", userId)
      .eq("date", date)
      .limit(1),
    supabase
      .from("work_sessions")
      .select("id, date, start_time, end_time, duration_minutes")
      .eq("user_id", userId)
      .eq("date", date)
      .order("start_time", { ascending: true }),
    fetchOpenSession(userId, date),
  ]);
  for (const r of [draftRes, attRes, sessRes]) {
    if (r.error) throw wrap(r.error, "Could not load your status.");
  }

  const sessions = sessRes.data || [];

  let state;
  if (attRes.data?.length) state = "LOGGED_OFF";
  else if (open) state = "WORKING";
  else if (sessions.length) state = "BREAK";
  else state = "DAY_START";

  return {
    state,
    openSession: state === "LOGGED_OFF" ? null : open,
    sessions,
    draft: draftRes.data || null,
    // Only matters before the first session of the day
    midnightCut: state === "DAY_START" ? await fetchMidnightCut(userId, date) : null,
  };
}

/**
 * Was yesterday's session cut off at midnight? Sessions never cross midnight:
 * the cron job "auto-close-work-sessions" ends them at 23:59:59 IST of their
 * own day (it runs at 05:31 IST, so until then the session is still open in
 * the database). Someone working past midnight must press Start again; this
 * lets the screen tell them so instead of silently showing "Not started".
 * Returns { startedAt } or null.
 */
async function fetchMidnightCut(userId, date) {
  const yesterday = dayjs(date).subtract(1, "day").format("YYYY-MM-DD");
  const cutAt = new Date(`${yesterday}T23:59:59+05:30`).getTime();
  const { data, error } = await supabase
    .from("work_sessions")
    .select("start_time, end_time")
    .eq("user_id", userId)
    .eq("date", yesterday)
    .order("start_time", { ascending: false })
    .limit(1);
  if (error || !data?.length) return null; // a hint only: never block loading
  const last = data[0];
  const cut = !last.end_time || Math.abs(new Date(last.end_time).getTime() - cutAt) < 2000;
  return cut ? { startedAt: last.start_time } : null;
}

/** Start (or resume) work. If a session is already running, reuse it instead of creating another. */
export async function startSession(userId) {
  const existing = await fetchOpenSession(userId);
  if (existing) return existing;

  const { data, error } = await supabase
    .from("work_sessions")
    .insert({
      user_id: userId,
      date: todayStr(),
      start_time: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) {
    // Another tab/tap started one a moment ago (unique index) — use that one
    if (isUniqueViolation(error)) {
      const other = await fetchOpenSession(userId);
      if (other) return other;
    }
    throw wrap(error, "Could not start your session. Please try again.");
  }
  if (!data)
    throw new WorkDayError("Could not start your session. Please try again.");
  return data;
}

/**
 * Close EVERY running session (Take Break / part of Log Off).
 *
 * Normally there is only one. If duplicates exist (from before the unique
 * index), the older ones are closed at the moment the next one started, so
 * overlapping time is never counted twice; the newest is closed now.
 * Returns the newest closed row, or null if nothing was running (already on break).
 */
export async function closeOpenSession(userId, date = todayStr()) {
  const { data: open, error: readErr } = await supabase
    .from("work_sessions")
    .select("*")
    .eq("user_id", userId)
    .eq("date", date) // earlier days are left to the cron job
    .is("end_time", null)
    .order("start_time", { ascending: true });
  if (readErr) throw wrap(readErr, "Could not read your running session.");
  if (!open?.length) return null;

  const now = new Date();
  let newest = null;

  for (let i = 0; i < open.length; i++) {
    const s = open[i];
    const next = open[i + 1];
    const end = next ? new Date(next.start_time) : now;
    const duration = Math.max(
      0,
      Math.floor((end - new Date(s.start_time)) / 60000),
    );

    const { data, error } = await supabase
      .from("work_sessions")
      .update({ end_time: end.toISOString(), duration_minutes: duration })
      .eq("id", s.id)
      .is("end_time", null) // don't overwrite if another tab closed it first
      .select();

    if (error)
      throw wrap(error, "Could not start your break. Please try again.");
    if (!next) newest = data?.[0] || null;
  }

  // Verify: nothing may still be running (0 rows updated can mean the write was blocked)
  const still = await fetchOpenSession(userId, date);
  if (still)
    throw new WorkDayError("Could not start your break. Please try again.");
  return newest;
}

/**
 * Log off: close any running session, then mark attendance exactly once.
 * Returns { totalMinutes, alreadyMarked }.
 */
export async function markAttendance(userId, summary, date = todayStr()) {
  await closeOpenSession(userId, date);

  const { data: existing, error: exErr } = await supabase
    .from("attendance")
    .select("id")
    .eq("user_id", userId)
    .eq("date", date)
    .limit(1);
  if (exErr) throw wrap(exErr, "Could not check today's attendance.");

  let alreadyMarked = !!existing?.length;
  if (!alreadyMarked) {
    const { data, error } = await supabase
      .from("attendance")
      .insert({
        user_id: userId,
        date,
        status: "present",
        work_summary: summary || null,
      })
      .select("id");
    if (error) {
      if (isUniqueViolation(error))
        alreadyMarked = true; // marked from another tab
      else
        throw wrap(
          error,
          "Could not mark your attendance. Your work is safe — please try again.",
        );
    } else if (!data?.length) {
      throw new WorkDayError(
        "Could not mark your attendance. Please try again.",
      );
    }
  }

  const { data: sessions, error: sErr } = await supabase
    .from("work_sessions")
    .select("duration_minutes")
    .eq("user_id", userId)
    .eq("date", date);
  const totalMinutes = sErr
    ? 0
    : (sessions || []).reduce((s, x) => s + (x.duration_minutes || 0), 0);

  return { totalMinutes, alreadyMarked };
}

/** Fire-and-forget weekly-hours check (overtime alert). Never blocks the UI. */
export function pingHoursCheck(userId, accessToken) {
  fetch("/api/check-hours", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ user_id: userId }),
  }).catch(console.error);
}

/* Cross-tab sync: tell other open tabs to re-read the state after a change */
const CHANNEL = "attendancy:workday";
export function broadcastChange() {
  try {
    const bc = new BroadcastChannel(CHANNEL);
    bc.postMessage("changed");
    bc.close();
  } catch {
    /* unsupported */
  }
}
export function onRemoteChange(cb) {
  try {
    const bc = new BroadcastChannel(CHANNEL);
    bc.onmessage = () => cb();
    return () => bc.close();
  } catch {
    return () => {};
  }
}
