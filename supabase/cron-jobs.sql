-- =====================================================================
-- Renobase: database jobs and safety rules that live in Supabase
-- (not in the app code). Keep this file in sync with the dashboard.
--
-- To set up a NEW Supabase project: open SQL Editor, paste this whole
-- file and run it. It is safe to run more than once.
--
-- Times: pg_cron schedules are in GMT/UTC. India (IST) = UTC + 5:30.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 0. Enable pg_cron (Dashboard → Database → Extensions → pg_cron also works)
-- ---------------------------------------------------------------------
create extension if not exists pg_cron;


-- ---------------------------------------------------------------------
-- 1. auto-close-work-sessions
--    The automatic "log off". For every session still running from an
--    EARLIER day (IST), it:
--      a) closes it at 23:59:59 IST of that session's own day and
--         computes the minutes worked,
--      b) marks attendance (status 'present', no work summary) for every
--         person who worked that day but never logged off. NOT EXISTS
--         skips people who already logged off themselves.
--    The app never auto logs off; it only handles TODAY's sessions and
--    leaves earlier days to this job (see lib/workDay.js).
--
--    Schedule: '1 0 * * *' = 00:01 UTC = 05:31 AM IST (current setting).
--    To run right after midnight IST instead, use '31 18 * * *'
--    (18:31 UTC = 12:01 AM IST). Recorded times are the same either way.
-- ---------------------------------------------------------------------
select cron.unschedule('auto-close-work-sessions')
where exists (select 1 from cron.job where jobname = 'auto-close-work-sessions');

select cron.schedule(
  'auto-close-work-sessions',
  '1 0 * * *',
  $$
-- Close sessions (IST-safe)
UPDATE work_sessions
SET
  end_time = (
    date + INTERVAL '23 hours 59 minutes 59 seconds'
  ) AT TIME ZONE 'Asia/Kolkata',
  duration_minutes = FLOOR(
    EXTRACT(
      EPOCH FROM (
        ((date + INTERVAL '23:59:59') AT TIME ZONE 'Asia/Kolkata')
        - start_time
      )
    ) / 60
  )
WHERE end_time IS NULL
  AND date < (
    now() AT TIME ZONE 'Asia/Kolkata'
  )::date;

-- Mark attendance (IST-safe)
INSERT INTO attendance (user_id, date, status)
SELECT DISTINCT
  ws.user_id,
  ws.date,
  'present'
FROM work_sessions ws
WHERE ws.date < (
    now() AT TIME ZONE 'Asia/Kolkata'
  )::date
  AND NOT EXISTS (
    SELECT 1
    FROM attendance a
    WHERE a.user_id = ws.user_id
      AND a.date = ws.date
  );
  $$
);


-- ---------------------------------------------------------------------
-- 2. clear-expired-drafts
--    Deletes unsent work-summary drafts from previous days (IST).
--    Schedule: '30 18 * * *' = 18:30 UTC = 12:00 AM IST.
-- ---------------------------------------------------------------------
select cron.unschedule('clear-expired-drafts')
where exists (select 1 from cron.job where jobname = 'clear-expired-drafts');

select cron.schedule(
  'clear-expired-drafts',
  '30 18 * * *',
  $$
DELETE FROM public.work_summary_drafts
WHERE date < (CURRENT_TIMESTAMP AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Kolkata')::date
  $$
);


-- ---------------------------------------------------------------------
-- 3. Safety rules (unique indexes)
--    The app relies on these to make double taps / two tabs harmless.
--    If creating one fails with "duplicate key", clean up the duplicates
--    first (see the checks at the bottom).
-- ---------------------------------------------------------------------

-- At most ONE running session per person per day.
-- Per DAY (not per person) because yesterday's unclosed session may still
-- be running until the auto-close job above runs.
create unique index if not exists work_sessions_one_open_per_user_per_day
  on work_sessions (user_id, date) where end_time is null;

-- At most ONE attendance row per person per day.
create unique index if not exists attendance_one_per_user_per_day
  on attendance (user_id, date);


-- ---------------------------------------------------------------------
-- Checks (run any time)
-- ---------------------------------------------------------------------
-- Scheduled jobs and their last runs:
--   select jobid, jobname, schedule, active from cron.job;
--   select jobid, status, start_time, return_message
--   from cron.job_run_details order by start_time desc limit 20;
--
-- Both indexes present (should return 2 rows):
--   select indexname from pg_indexes
--   where indexname in ('work_sessions_one_open_per_user_per_day',
--                       'attendance_one_per_user_per_day');
--
-- Duplicates that would block the indexes:
--   select user_id, date, count(*) from work_sessions
--   where end_time is null group by user_id, date having count(*) > 1;
--   select user_id, date, count(*) from attendance
--   group by user_id, date having count(*) > 1;
