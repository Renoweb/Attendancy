"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import dayjs from "dayjs";
import { motion, AnimatePresence } from "framer-motion";
import {
  Play,
  Coffee,
  LogOut,
  CheckCircle2,
  Save,
  FileText,
  Clock,
  Loader2,
  AlertTriangle,
  RotateCw,
  X,
  Moon,
} from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import ConfirmModal from "./shared/ConfirmModal";
import { formatMinutes } from "@/lib/SharedFucntions";
import {
  getActiveUser,
  fetchDayState,
  startSession,
  closeOpenSession,
  markAttendance,
  pingHoursCheck,
  broadcastChange,
  onRemoteChange,
  todayStr,
} from "@/lib/workDay";
import WorkScene from "./WorkScene";
import dynamic from "next/dynamic";

const RichTextEditor = dynamic(() => import("./RichTextEditor"), {
  ssr: false,
});

const STATES = {
  LOADING: "LOADING", // until today's status has been read from the DB
  DAY_START: "DAY_START",
  WORKING: "WORKING",
  BREAK: "BREAK",
  LOGGED_OFF: "LOGGED_OFF",
};

export default function AttendanceSection() {
  const [today, setToday] = useState(todayStr); // re-read on focus so a tab left open overnight rolls over

  const [summary, setSummary] = useState("");
  const [state, setState] = useState(STATES.LOADING);
  const [openSession, setOpenSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showLogoffModal, setShowLogoffModal] = useState(false);
  const [savingDraft, setSavingDraft] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState(null);
  const [todaySessions, setTodaySessions] = useState([]); // for the timer + session list
  const [now, setNow] = useState(Date.now());
  const [actionError, setActionError] = useState(null); // message shown above the buttons
  const [errorDetail, setErrorDetail] = useState(null); // technical code, so screenshots can be diagnosed
  const [midnightCut, setMidnightCut] = useState(null); // yesterday's session ended at midnight
  const [loadError, setLoadError] = useState(null); // status couldn't be read at all

  const busyRef = useRef(false); // locks buttons the instant one is pressed (no double taps)
  const loadSeq = useRef(0); // ignore out-of-date responses when loads overlap
  const draftLoadedFor = useRef(null); // only fill the editor from the draft once per day

  /* ---------------- LOAD STATE FROM DB ---------------- */
  // The database is the single source of truth: this runs on open, after every
  // action, when the tab regains focus, when another tab changes something,
  // when the connection comes back, and every 2 minutes while visible.
  const loadState = useCallback(async () => {
    const seq = ++loadSeq.current;
    const date = todayStr();
    setToday(date);
    try {
      const { user } = await getActiveUser();
      const day = await fetchDayState(user.id, date);
      if (seq !== loadSeq.current) return; // a newer load has started

      if (draftLoadedFor.current !== date) {
        draftLoadedFor.current = date;
        setSummary(day.draft?.draft_content || "");
        setDraftSavedAt(day.draft ? new Date(day.draft.updated_at) : null);
      }
      setOpenSession(day.openSession);
      setTodaySessions(day.sessions);
      setState(day.state);
      setMidnightCut(day.midnightCut);
      setLoadError(null);
    } catch (e) {
      if (seq !== loadSeq.current) return;
      console.error("Failed to load today's status:", e);
      // Keep the last known state if we had one; otherwise show a retry
      // (never fall back to "Start Work", which could create a duplicate)
      setLoadError(e.message || "Could not load your status.");
    }
  }, []);

  useEffect(() => {
    loadState();

    const refreshIfIdle = () => {
      if (!busyRef.current) loadState();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfIdle();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", refreshIfIdle);
    window.addEventListener("online", refreshIfIdle);
    const stopSync = onRemoteChange(refreshIfIdle);
    const id = setInterval(
      () => {
        if (document.visibilityState === "visible") refreshIfIdle();
      },
      2 * 60 * 1000,
    );

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", refreshIfIdle);
      window.removeEventListener("online", refreshIfIdle);
      stopSync();
      clearInterval(id);
    };
  }, [loadState]);

  // Tick every second while working so the timer is live
  useEffect(() => {
    if (state !== STATES.WORKING) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [state]);

  /* ---------------- ACTION RUNNER ---------------- */
  // Every button goes through here: one action at a time, errors shown to the
  // person, and the real state re-read from the database afterwards.
  const run = async (action) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setActionError(null);
    setErrorDetail(null);
    try {
      await action();
      broadcastChange();
    } catch (e) {
      console.error("Work day action failed:", e);
      setActionError(e.message || "Something went wrong. Please try again.");
      const c = e.cause || e;
      setErrorDetail(
        [c.code, c.message, c.details, c.hint, new Date().toLocaleString()]
          .filter(Boolean)
          .join(" · "),
      );
    } finally {
      busyRef.current = false;
      await loadState();
      setLoading(false);
    }
  };

  /* ---------------- ACTIONS ---------------- */

  const saveDraft = async () => {
    if (!summary.trim()) return;
    setSavingDraft(true);
    try {
      const { user } = await getActiveUser();
      const { error } = await supabase.from("work_summary_drafts").upsert(
        {
          user_id: user.id,
          date: today,
          draft_content: summary,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,date" },
      );
      if (error) throw error;
      setDraftSavedAt(new Date());
    } catch (e) {
      console.error("Failed to save draft:", e);
      setActionError(
        "Could not save your draft. Check your connection and try again.",
      );
    } finally {
      setSavingDraft(false);
    }
  };

  // 1️⃣ Login / Start Work (also Resume) — reuses a running session instead of creating a duplicate
  const startWork = () =>
    run(async () => {
      const { user } = await getActiveUser();
      const session = await startSession(user.id);
      setOpenSession(session);
      setState(STATES.WORKING);
    });

  // 2️⃣ Take Break — closes whatever session the DATABASE says is running
  const takeBreak = () =>
    run(async () => {
      const { user, accessToken } = await getActiveUser();
      await closeOpenSession(user.id); // null = already on break (e.g. from another tab) → fine
      setOpenSession(null);
      setState(STATES.BREAK);
      pingHoursCheck(user.id, accessToken);
    });

  // 3️⃣ Resume Work
  const resumeWork = startWork;

  // 4️⃣ Log Off (End Day) — only reports success once attendance is really saved
  const logOff = () => {
    if (summaryEmpty) {
      setActionError("Please add a work summary before logging off.");
      return;
    }
    return run(async () => {
      const { user, accessToken } = await getActiveUser();
      const { totalMinutes } = await markAttendance(user.id, summary, today);
      setOpenSession(null);
      setState(STATES.LOGGED_OFF);
      pingHoursCheck(user.id, accessToken);
      window.dispatchEvent(
        new CustomEvent("attendance-marked", { detail: today }),
      );
      alert(`Attendance marked ✅\nTotal: ${formatMinutes(totalMinutes)} hrs`);
    });
  };

  /* ---------------- DERIVED (display only) ---------------- */
  const closedMinutes = todaySessions.reduce(
    (sum, x) => sum + (x.end_time ? x.duration_minutes || 0 : 0),
    0,
  );
  const runningSeconds =
    state === STATES.WORKING && openSession?.start_time
      ? Math.max(
          0,
          Math.floor((now - new Date(openSession.start_time).getTime()) / 1000),
        )
      : 0;
  const totalSeconds = closedMinutes * 60 + runningSeconds;
  const hh = Math.floor(totalSeconds / 3600);
  const mm = Math.floor((totalSeconds % 3600) / 60);
  const ss = totalSeconds % 60;
  const summaryEmpty = !summary || !summary.replace(/<[^>]*>/g, "").trim();

  const STATUS = {
    [STATES.LOADING]: {
      label: "Checking status…",
      dot: "bg-gray-400",
      pill: "bg-gray-100 text-gray-600 dark:bg-[#1a1a1a] dark:text-gray-400",
      pulse: true,
    },
    [STATES.DAY_START]: {
      label: "Not started",
      dot: "bg-gray-400",
      pill: "bg-gray-100 text-gray-600 dark:bg-[#1a1a1a] dark:text-gray-400",
    },
    [STATES.WORKING]: {
      label: "Working",
      dot: "bg-emerald-500",
      pill: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400",
      pulse: true,
    },
    [STATES.BREAK]: {
      label: "On break",
      dot: "bg-amber-500",
      pill: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400",
    },
    [STATES.LOGGED_OFF]: {
      label: "Day complete",
      dot: "bg-blue-500",
      pill: "bg-blue-50 text-blue-700 dark:bg-blue-500/10 dark:text-blue-400",
    },
  }[state];

  const btn =
    "inline-flex items-center justify-center gap-2 h-12 px-5 rounded-xl font-semibold text-sm transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed";

  return (
    <>
      <section className="flex-1 flex flex-col rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f] shadow-sm overflow-hidden">
        {/* Animated scene + date + status */}
        <WorkScene state={state} status={STATUS} totalSeconds={totalSeconds} />

        {/* Timer */}
        <div className="relative px-6 sm:px-7 pt-5 pb-6 sm:pb-7">
          <div className="relative">
            <div className="flex items-baseline gap-1 tabular-nums font-semibold tracking-tight">
              <span className="text-5xl sm:text-6xl">{hh}</span>
              <span className="text-xl text-gray-400 mr-2">h</span>
              <span className="text-5xl sm:text-6xl">
                {String(mm).padStart(2, "0")}
              </span>
              <span className="text-xl text-gray-400">m</span>
              {state === STATES.WORKING && (
                <span className="ml-2 text-xl text-gray-400 w-10">
                  {String(ss).padStart(2, "0")}s
                </span>
              )}
            </div>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              worked today
              {todaySessions.length
                ? ` · ${todaySessions.length} ${todaySessions.length === 1 ? "session" : "sessions"}`
                : ""}
            </p>
          </div>

          {/* Midnight notice: sessions never cross midnight, so say so plainly */}
          {state === STATES.DAY_START && midnightCut && (
            <div role="status" className="mt-5 flex items-start gap-3 rounded-xl px-4 py-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-amber-900 dark:text-amber-200">
              <Moon className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="text-sm">
                <div className="font-medium">
                  Your session from last night ({dayjs(midnightCut.startedAt).format("h:mm A")}) was ended automatically at 11:59 PM.
                </div>
                <div className="text-xs opacity-80 mt-0.5">
                  Sessions can&apos;t run past midnight. If you&apos;re still working, press Start Work now so the time after midnight counts for today.
                </div>
              </div>
            </div>
          )}

          {/* Errors — never fail silently */}
          <AnimatePresence initial={false}>
            {(actionError || (loadError && state !== STATES.LOADING)) && (
              <motion.div
                key="err"
                role="alert"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="mt-5 flex items-start gap-3 rounded-xl px-4 py-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <div className="flex-1 text-sm">
                    <div className="font-medium">
                      {actionError || "Couldn't refresh your status"}
                    </div>
                    {actionError && errorDetail && (
                      <div className="text-[11px] opacity-70 mt-1 font-mono break-all">
                        {errorDetail}
                      </div>
                    )}
                    {!actionError && (
                      <div className="text-xs opacity-80 mt-0.5">
                        {loadError} Showing the last known status.
                      </div>
                    )}
                  </div>
                  {!actionError && (
                    <button
                      onClick={() => loadState()}
                      className="text-xs font-semibold underline underline-offset-2 shrink-0"
                    >
                      Retry
                    </button>
                  )}
                  {actionError && (
                    <button
                      onClick={() => setActionError(null)}
                      aria-label="Dismiss"
                      className="shrink-0 opacity-70 hover:opacity-100"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Actions — only the ones that make sense right now */}
          <div className="relative mt-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={state}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.2 }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                {state === STATES.LOADING && loadError && (
                  <div className="flex-1 flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl px-4 py-3 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300">
                    <span className="flex-1 text-sm font-medium flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" /> {loadError}
                    </span>
                    <button
                      onClick={() => loadState()}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-700 text-white"
                    >
                      <RotateCw className="w-4 h-4" /> Retry
                    </button>
                  </div>
                )}
                {state === STATES.LOADING && !loadError && (
                  <div
                    role="status"
                    aria-live="polite"
                    className={`${btn} w-full sm:w-auto sm:flex-1 bg-gray-100 dark:bg-[#1a1a1a] text-gray-500 dark:text-gray-400 cursor-wait`}
                  >
                    <Loader2 className="w-4 h-4 animate-spin" /> Checking your
                    status…
                  </div>
                )}
                {state === STATES.DAY_START && (
                  <button
                    disabled={loading}
                    onClick={startWork}
                    className={`${btn} w-full sm:w-auto sm:flex-1 bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-600/20`}
                  >
                    <Play className="w-4 h-4 fill-current" />{" "}
                    {loading ? "Starting…" : "Login / Start Work"}
                  </button>
                )}
                {state === STATES.WORKING && (
                  <button
                    disabled={loading}
                    onClick={takeBreak}
                    className={`${btn} w-full sm:w-auto sm:flex-1 bg-amber-500 hover:bg-amber-600 text-white shadow-lg shadow-amber-500/20`}
                  >
                    <Coffee className="w-4 h-4" />{" "}
                    {loading ? "Saving…" : "Take Break"}
                  </button>
                )}
                {state === STATES.BREAK && (
                  <button
                    disabled={loading}
                    onClick={resumeWork}
                    className={`${btn} w-full sm:w-auto sm:flex-1 bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/20`}
                  >
                    <Play className="w-4 h-4 fill-current" />{" "}
                    {loading ? "Resuming…" : "Resume Work"}
                  </button>
                )}
                {(state === STATES.WORKING || state === STATES.BREAK) && (
                  <button
                    disabled={loading}
                    onClick={() => setShowLogoffModal(true)}
                    className={`${btn} w-full sm:w-auto shrink-0 border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-500/30 dark:text-red-400 dark:hover:bg-red-500/10`}
                  >
                    <LogOut className="w-4 h-4" /> Log Off (End Day)
                  </button>
                )}
                {state === STATES.LOGGED_OFF && (
                  <div className="flex-1 flex items-center gap-3 rounded-xl px-4 py-3.5 bg-blue-50 dark:bg-blue-500/10 text-blue-800 dark:text-blue-300">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <span className="text-sm font-medium">
                      Attendance marked for today. See you tomorrow!
                    </span>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Today's sessions */}
          {todaySessions.length > 0 && (
            <div className="relative mt-5 flex flex-wrap gap-2">
              {todaySessions.map((x, i) => (
                <span
                  key={x.id}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg bg-gray-50 dark:bg-[#151515] border border-gray-100 dark:border-[#1f1f1f] text-gray-600 dark:text-gray-300 tabular-nums"
                >
                  <Clock className="w-3 h-3 text-gray-400" />
                  {dayjs(x.start_time).format("h:mm A")} –{" "}
                  {x.end_time ? dayjs(x.end_time).format("h:mm A") : "now"}
                  {x.end_time && (
                    <span className="text-gray-400">
                      · {formatMinutes(x.duration_minutes || 0)}
                    </span>
                  )}
                  {!x.end_time && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                  <span className="sr-only">Session {i + 1}</span>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Work summary */}
        <div className="flex-1 flex flex-col gap-3 border-t border-gray-100 dark:border-[#1a1a1a] p-6 sm:p-7">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold">
              <FileText className="w-4 h-4 text-gray-400" /> Work summary
            </div>
            {state !== STATES.LOGGED_OFF && state !== STATES.LOADING && (
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                  summaryEmpty
                    ? "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400"
                    : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                }`}
              >
                {summaryEmpty ? "Required before logging off" : "Ready"}
              </span>
            )}
          </div>

          <RichTextEditor
            value={summary}
            onChange={setSummary}
            placeholder="What did you work on today?"
            readOnly={state === STATES.LOGGED_OFF || state === STATES.LOADING}
            fill
          />

          {state !== STATES.LOGGED_OFF && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-gray-500 dark:text-gray-400">
                {draftSavedAt
                  ? `Draft saved at ${dayjs(draftSavedAt).format("h:mm A")}`
                  : "Not saved yet"}
              </span>
              <button
                onClick={saveDraft}
                disabled={savingDraft || !summary.trim()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg text-blue-700 bg-blue-50 hover:bg-blue-100 dark:text-blue-300 dark:bg-blue-500/10 dark:hover:bg-blue-500/15 disabled:opacity-50 transition-colors"
              >
                <Save className="w-3.5 h-3.5" />{" "}
                {savingDraft ? "Saving…" : "Save Draft"}
              </button>
            </div>
          )}
        </div>
      </section>
      <ConfirmModal
        open={showLogoffModal}
        title="End work for today?"
        description="This will log you off and mark today's attendance. You won't be able to edit it later."
        confirmText="Yes, Log Off"
        cancelText="Cancel"
        loading={loading}
        onClose={() => setShowLogoffModal(false)}
        onConfirm={async () => {
          if (loading) return;
          setShowLogoffModal(false);
          await logOff(); // 🔥 same existing logic
        }}
      />
    </>
  );
}
