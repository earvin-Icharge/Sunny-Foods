# LESSONS.md — Mistakes I must not repeat

Read this before every task. Newest lessons at the bottom of "All Lessons".
Never put passwords, API keys, or customer data in this file.

## Top Rules (repeated or high-risk — follow always)

- NEVER put the Supabase service_role key, or any secret, in front-end code or in a NEXT_PUBLIC_ variable.
- ALWAYS turn on RLS and write its policies in the same migration for every new table.
- ALWAYS run the Done Check (LESSONS-SPEC.md Section 5) before saying "done".
- NEVER rewrite 01-SPEC.md / SPEC.md. Edit in place, and only when asked. Build notes go in 02-BUILD-STATUS.md (merged L-009).
- ALWAYS open the page under test by its exact address (openExact) in browser checks, and confirm the page before judging it (L-013, repeated).
- ALWAYS wait for the result itself in browser tests (clickTo for page changes), never a pause or "network idle" (OH-007, repeated).
- ALWAYS screenshot every changed page at 360 px before saying done (phone layouts broke 4 times in Office Hub: OH-002, OH-010, OH-011, OH-013).
- ALWAYS save test helpers and guards in the repo; a guard that is not in git does not exist (X-002).
- ALWAYS take browser pictures and checks with the scripts in scripts/e2e (they use lib.cjs); NEVER write a one-off browser script outside the repo, and wait only for things a person can see (":visible") (L-021, repeated).
- ALWAYS test login on a real phone, in the Android app (close and reopen), from a chat/email link, and on the boss's own device before saying login works (X-004, repeated x5).
- NEVER assume how the system works (addresses, roles, status rules, running jobs, what a page, a phone or a browser answers); look it up in the code, database, dashboard or the feature's own documentation first, and look at one real answer before building on it; for a phone feature (location, camera, notifications) ALWAYS test the answers a real phone gives (rough first, exact later, none), not one perfect test answer. ALWAYS read how the framework itself handles a thing (how it finds a save, what a form sends) and make one real call from another page before wrapping it. Assumed instead of checked 34 times: L-005, L-011, L-020, L-022, L-024, L-027 (x5), L-029, L-031, L-032, L-035, L-036, L-038, L-039, L-042 (x5), L-047 (x4), L-048, L-049, L-051 (x4), L-055, L-056.
- ALWAYS write anything Earvin must do as numbered steps (one action each, exact link or menu path, what he will see when it worked), with no code words; ALWAYS open each screen (screenshot or its code) and write its boxes as they are when it opens (already ticked, already filled) before sending the steps (L-035); and ALWAYS look up past answers before asking him, and ask each question once (X-009, repeated).
- ALWAYS try a look-up query for the real database on the local copy first (bash scripts/try-sql.sh "..." must end with "TRY-SQL OK"), and a change for the real database the same way with --change (it runs, then is undone); NEVER type a table or column name from memory (L-027, repeated x5). try-sql.sh starts the local database itself when a restarted machine left it stopped (L-032 note, repeated x2).
- ALWAYS make a script check every file it creates and every program it starts before its next step; NEVER report success from the last step alone (L-030, repeated).
- NEVER send a file through the app server (Vercel refuses any request above 4.5 MB); ALWAYS send it from the browser straight to file storage with a one-time upload link, then check the stored file on the server (L-031).
- NEVER write words a person reads outside messages/<language>: screens, tab titles, error messages, notifications, history labels, time formats; ALWAYS run t37 in Chinese before saying done (L-044, L-048, repeated).
- ALWAYS list every place a thing is shown or used (screens, reports, Excel files, notifications, messages, and for a new table the clean-up scripts in supabase/sample; search the code AND the database functions) before changing how it is shown, and write the whole list in the build notes ("has it / added / not needed, why"); NEVER add it only to the places you remember. For the pack weight, npm run lint (check-product-weight.mjs) and smoke.sql ("0041 guard") fail on a product named without it (L-051, repeated x4).
- ALWAYS prove "this step made N rows" in a test by counting the same rows before and after the step; NEVER count rows "of the last minutes" and NEVER type a fixed number for rows other tests also make. npm run lint (check-app-guards.mjs rule 10) fails on a browser test that counts by a time window (L-047, repeated x4).
- ALWAYS make a division safe in itself (nullif(x, 0)), NEVER with a CASE around it; ALWAYS run the database tests with bash supabase/tests/smoke.sh (both ways of planning; must end with "SMOKE OK (both ways)") and test "total 0" for every money calculation (L-053).
- NEVER run a browser test alone on a fresh test copy; ALWAYS run the whole set in number order with scripts/e2e/run-all.sh (later tests use what earlier ones made) (L-040, repeated x3).
- ALWAYS switch a button or form off while it saves, and keep an "are you sure?" box open (switched off) until its save has ended; ALWAYS click a save in browser tests with clickSave() (a real double tap). npm run lint (check-double-tap.mjs) fails on a save that stays on without a written reason (L-054; rule #67/#85, repeated).
- ALWAYS send a save from a screen with send() (it carries the save's own key) and define a saving action with keyedAction(); NEVER hand a Server Action on as a value to another action, and NEVER store a save's answer when it holds a one-time password or upload link (noKey with the reason). npm run lint (check-save-key.mjs) fails on a save without its key; the local test copy refuses one (L-055).
- NEVER load and write back a whole message file (or any file the project keeps); ALWAYS add text keys with scripts/add-message-keys.py and read git diff --stat (X-006, repeated x2).
- ALWAYS fix an error at its root cause, even if more than half of the code must be rewritten; NEVER use a bandage fix (workaround, extra retry, special case, longer timeout, hidden error); NEVER change the app's content (texts, data, rules, features, what users see) while fixing; ask Earvin first if a real fix would. [Earvin, 2026-12-10]

## Every app: start and finish (follow always)

Start: before the first code of any app, phase or release.
- ALWAYS read this file (Top Rules, "Before building", Cross-project lessons) first, and tell Earvin the 3–5 rules that apply before building.
- ALWAYS ask the pre-flight questions and confirm the platforms and the account (office or family) before creating anything (see "Before building").
- ALWAYS keep one chat per app and per release; NEVER do or report another app's work in an app's chat.
- ALWAYS check the Cross-project lessons X-010 to X-018 and name the guard this app has for each; where it has none, say so to Earvin and add it in this app's own chat before the work it protects.

Finish: after each phase, each release, and when an app is finished.
- ALWAYS do a lessons review before saying it is finished: go through the chat, commits, failed commands, fixes that took more than one try, and everything Earvin corrected or reported, and record every one as a lesson now (LESSONS-SPEC.md Section 2 lists what counts).
- ALWAYS mark repeats (REPEATED xN, add a guard, move to Top Rules), and mark any lesson that can happen in other apps "Cross-app" in the report, so a lessons chat copies it to every app's LESSONS.md as X-xxx.
- ALWAYS write "Lessons review done: date, N new lessons" in the build status file, and give Earvin the Section 6 table; if none, say "No new lessons this session."

## Starter Rules (Next.js + Supabase + Vercel)

- ALWAYS make database changes as migration files, never by editing in the Supabase dashboard only.
- ALWAYS add a new env variable in three places: .env.local, .env.example (name only, no value), and Vercel project settings.
- ALWAYS store dates and times as timestamptz (UTC) and show them in Asia/Manila time.
- ALWAYS add "use client" only to files that need browser features (clicks, state, window). Keep everything else on the server.
- ALWAYS check what a file does before changing it. NEVER change files outside the current task without asking.
- ALWAYS add new text to every app language file (no hard-coded English in screens).
- ALWAYS ask Earvin when the spec is unclear. NEVER guess a business rule.

## Rules from Earvin's other apps (imported 2026-11-27, trimmed)

From the pack "Earvin-App-Lessons-2026-11-28" (≈190 lessons from 15 apps). Kept only what fits Next.js + Supabase + Vercel + the Capacitor Android app. Left out: Expo/EAS/OTA, React Native, Windows laptop setup, Game Night and quiz content. Archive numbers (#) are in brackets.

### Before building
- ALWAYS search for an existing app, page or feature before making a new one. [#154]
- ALWAYS ask these in one message before the first code of a new app: where it must run (Android app, iPhone/iOS app, web browser on phone, web browser on computer: one, several or all); exact phone (photo of Settings → About phone); one or several devices; logo and exact app name; push notifications; paid APIs (cost per run). [pre-flight, #151, #156, #157]
- ALWAYS write the platform answer as a "Platforms" line at the top of the spec and the build status file, and state it again at the start of each phase and before any new feature ("works on: Android app + web"). NEVER assume a platform that is not on that line. [Earvin, 2026-12-07]
- ALWAYS confirm the account before creating or deploying anything: office apps (iCharge, Sunny Foods) use only the office account earvin@icharge.com.ph (Supabase org "earvin-Icharge's Org", Vercel team icharge1, GitHub earvin-Icharge); family apps use only Earvin's personal account. NEVER mix them; if the connected account does not match the app, stop and ask. [Earvin, 2026-12-08]
- ALWAYS map every numbered spec section to a build phase, and name any section no phase covers. [#152]
- ALWAYS search the app for a word before using it as a new screen or button name. [#189]

### Proving it works
- ALWAYS run it, show Earvin real screenshots and click the whole flow, last button included, before saying done or building an APK; code that "looks right" is not done. If it cannot be seen, say "unverified" and why. [#125, merged with the old starter rule]
- ALWAYS prove which part failed (browser, server, database, network) before changing anything. [#147]
- ALWAYS stop explaining when the same bug comes back twice; read the code, data and logs instead. [#136]
- ALWAYS query the real table before claiming something ran, saved or exists. [#71, #72]
- ALWAYS watch a new test fail on the old code before trusting it, and assert exact numbers away from limits. [#129–#134, #187]
- ALWAYS fix the test clock where the code actually reads the date, and check the test setting really arrives. [#182]

### Silent failures
- NEVER write a silent try/catch; show or log every error. Every await that blocks a screen gets a timeout and a fallback. [#120]
- ALWAYS finish the file upload and check the file exists before saving the row that points to it. [#117, #163]
- ALWAYS read back any file you create (export, backup, APK): size above 0 and it opens. [#83, #118]
- ALWAYS show a setup message naming the missing setting, never a blank screen, when an env variable is missing. [#121]
- NEVER use the browser's confirm() or alert() for real choices (they fail in the Android app); use an in-app dialog. [#119]

### Data
- ALWAYS make saves safe against double taps: disable the button while saving and use a unique key. [#67, #85]
- ALWAYS refresh the page data after a save, so changes show without logging out. [#86]
- ALWAYS give a new column a DEFAULT, fill old rows, and fix the insert path; test a row made after the migration. [#77, #78]
- ALWAYS update every check rule and every reader of a field in the same commit when its list of values changes; search for each field name. [#65, #89, #92]
- ALWAYS page past 1,000 rows when reading from Supabase (it stops at 1,000 by default). [#69]
- ALWAYS give bulk imports a result per row, so one bad row does not undo the rest. [#70]
- ALWAYS save the unit (₱, kg, pcs) with the value and use one formatter per unit. [#66, #90]
- ALWAYS check "overwrite or merge?" before re-running a script on live data. [#75]
- NEVER let a script or test act as a real user; use the marked test accounts. [#36, #73]
- ALWAYS use one shared Manila-date helper for "today" and "this week"; NEVER take the date from an ISO string. State whether the boundary day is in or out and test it. [#56, #57, #59]
- ALWAYS keep "0" and "nothing" apart: show "—" for no value and test both cases. [#79, #170]
- ALWAYS compare item counts before and after a change that filters or splits a list. [#39]

### Screens
- ALWAYS check on a phone-size screenshot that every page scrolls and bottom buttons are not hidden under the Android navigation bar; NEVER hardcode bottom heights. [#37]
- ALWAYS autosave long text fields as drafts, so typing survives leaving the page. [#40]
- NEVER call router.back() alone; give a fallback page for when there is no history. [#41]

### Android app
- ALWAYS raise the version on every APK and show the version and build date in the app. [#11, #19]
- ALWAYS sign with the same key (backed up off this computer); a new key forces an uninstall and data loss. [#12]
- ALWAYS read permissions and version from the built APK, not from the config. [#13]
- ALWAYS say for each change: "website only, the app updates by itself" or "needs a new APK". [#18]
- ALWAYS read the full build log from the first warning before retrying a failed build. [#5]
- NEVER hand-edit files a tool generates (android/ folder); change the config and re-run the sync. [#21]

### Working with Earvin
- ALWAYS give the exact link, exact menu path, and what success looks like. [#150]
- ALWAYS ask for a screenshot or photo (browser, phone model) when a bug happens only on his device. [#43, #151]
- ALWAYS say where a new password or key is saved in the same message, and tell him to store it in his password manager. [#155]
- ALWAYS keep the build status file current, so "continue" resumes cleanly. [#148, #159]

## All Lessons

### L-001 · 2026-11-25 · Phase 2 · [database]
- What happened: Order price function failed on its first run ("WITH ORDINALITY cannot be used with a column definition list").
- Root cause: Wrote Postgres syntax from memory without running the function once.
- Rule: ALWAYS run every new SQL function once in supabase/tests/smoke.sql before committing it.
- Check: ./supabase/tests/load.sh then the smoke script show no ERROR lines.

### L-010 · 2026-11-26 · Sign-up approval · [database]
- What happened: "Approve" on Sign-up requests failed ("linked to other records") on the test address.
- Root cause: The profile was saved inside the boss's open transaction, then the privacy consent was saved through a second connection (asSystem) that could not see the unsaved profile yet.
- Rule: NEVER save rows through asSystem that point to rows made earlier in the same runAction; do the whole job in one transaction (a security-definer SQL function when extra rights are needed).
- Check: smoke.sql runs the function; the browser test approves a request and the person then logs in.

### L-014 · 2026-11-27 · Boss login · [login]
- What happened: The boss's login succeeded at Supabase, but his phone went straight back to the login page (reported by Earvin with a video).
- Root cause: Password login ran in the phone's browser and depended on the page script and browser-saved cookies; his phone did not keep the login, and the page gave no message. I only ever tested on a desktop test browser.
- Rule: ALWAYS run password login on the server (Server Action), and ALWAYS show a clear message when a phone does not keep the login (proxy ?li=1 check).
- Check: Browser test logs in with the page script OFF, and "/staff?li=1" without a login shows the "did not keep the login" message.
- Confirmed 2026-11-27: the boss's computer opens links in Internet Explorer (no page script, no modern styling). Guard added: proxy shows a plain "use Chrome or Edge" page (4 languages, Open-in-Edge button) to Internet Explorer. Asking for a screenshot of his browser/phone: see the "Working with Earvin" rules.

### L-021 · 2026-12-07 · v0.5.0 click-through · [testing] · REPEATED x2
- What happened: The product test stopped for 30 s trying to scroll to a hidden form field; later, lint failed on the new test files (require()).
- Root cause: I pointed the test at an invisible element, and added a new file type without running lint on it first.
- Rule: ALWAYS scroll to and click visible elements only in browser tests, and ALWAYS run npm run lint right after adding a new kind of file.
- Check: scripts/e2e/t20_vat_driver.cjs part P passes; npm run lint passes with scripts/e2e in the repo.
- Repeat 2026-12-15 (pictures of the live login pages): a one-off picture script waited for the first "input or button", which is an invisible form field, and stopped twice. The pages were fine. Root cause: written from scratch outside the repo instead of with lib.cjs.
- Guard added 2026-12-15 (in the repo): scripts/e2e/t28_visitor_pages.cjs (uses openExact, waits only for ":visible" things, no login needed). Top Rule added.

### L-022 · 2026-12-07 · Scheduled jobs · [deploy]
- What happened: I offered to "switch on" 5-minute phone alerts, then found Vercel runs scheduled jobs only on the production deployment, and there is none (so the weekly backup job has never run either).
- Root cause: I treated a line in vercel.json as a running job and never checked for a production deployment or a real run.
- Rule: NEVER say a scheduled job is on until a READY production deployment exists and one run shows in its log.
- Check: Deployments filtered to "production" show READY; the job's route log shows a run at the expected time.

### L-024 · 2026-12-15 · Waiting for a deploy · [deploy] · REPEATED x5 (Top Rule "NEVER assume")
- What happened: A 30-try wait for "version 0.5.2" on the health page gave up after 7 minutes; the deploy had been ready all along.
- Root cause: I assumed the health page shows the app version and never looked at one answer first (it shows no version). The check and the wait were in one command, so the empty check did not stop the wait.
- Rule: ALWAYS wait for a deploy with scripts/wait-live.sh (it waits for the pushed commit, and stops at once if the page cannot show a commit); NEVER wait for a text you have not seen the page give once.
- Check: bash scripts/wait-live.sh <address> <commit> ends with "LIVE" or "NOT live"; Vercel's deployment list shows READY for the same commit.
- Guard added 2026-12-15: /api/health now answers the deployed commit; scripts/wait-live.sh (in the repo) refuses to wait when the answer has no commit.

### L-025 · 2026-12-15 · Android build · [setup]
- What happened: The Android build stopped at its first step: the signing password setting was not in GitHub (the build's own guard named it; nothing was signed).
- Root cause: Only Earvin can add that setting. It was asked once on 1 Dec inside a long message, and I started the build without first giving him the steps again.
- Rule: ALWAYS check the "waiting for Earvin" items before starting a job that needs one, and give him the numbered steps first.
- Check: The build's "Signing key" step is green before the build is called started.

### L-027 · 2026-12-15 · Go-live clean-up · [testing] · REPEATED x6 (Top Rule "NEVER assume") · REPEATED x5
- What happened: My clean-up test needed 3 tries: test rows missed a required column, and one comparison counted rows at the wrong moment. Two look-up queries also failed on a system column type. The clean-up itself was right; nothing reached the real database until the test passed.
- Root cause: I wrote test rows and look-up queries from memory instead of reading the table's columns first.
- Rule: ALWAYS read a table's required columns (information_schema) before writing rows for it, and ALWAYS cast system "char" columns to text before joining them into text.
- Check: The test's own data loads in one step, and the test stops with a clear message if it does not.
- Guard (already in place, it caught this): every script for the real database runs on a local copy first; remove_test_data_check.sh stops at "test logins did not load".
- Repeat 2, 2026-12-15 (t31 staff forms): the test wrote to "app.materials"; the table is app.packaging_materials. My column check for it came back EMPTY and I read that as "no required columns". Stricter rule: ALWAYS treat an empty answer from a table look-up as "table not found" and stop; copy table names from the screen's own save code. Guard (in the repo): t31 reads the table names from the app's save code paths it tests, and the test stops on any database error.
- Repeat 3, 2026-12-15 (restart Bong Aguilar's sign-up on the real system): a live step set signup_requests.user_id to empty (it must stay filled) and a check line named audit_log.row_id (it is record_id); both refused, nothing changed. Stricter rule: ALWAYS read the columns and "required" flags (information_schema) of every table a live step writes or reads, in a call of its own, before writing the step; ALWAYS send a live change alone, then read it back in a separate call (a wrong extra line undoes the whole change). Guard: every live change is one all-or-nothing block that checks the state it expects first.
- Repeat 4, 2026-12-17 (resigned agents, 0.9.7): a look-up on the real database named the table app.settings (it is app.app_settings); refused, nothing changed. I typed the name from the word in the code ("setting") instead of reading it. Stricter rule: ALWAYS run a look-up query on the local copy first, and send it to the real database only after it passes there. Guard added (in the repo): scripts/try-sql.sh (read-only; ends with "TRY-SQL OK" or "TRY-SQL FAILED"). Top Rule added.
- Repeat 5, 2026-12-17 (a screen-name change on the real system): two check lines for the change history were typed from memory (a time column named created_at, it is "at"; record_id compared as an id, it is text). Both stopped on the local copy, as the guard intends; nothing wrong was sent. Stricter rule: ALWAYS list a table's columns and types (information_schema) before writing any line that names them, also for a local try; ALWAYS try a change for the real database with try-sql.sh --change. Guard added (in the repo): the --change mode of scripts/try-sql.sh (runs the change on the local copy, then undoes it).
- Note 2026-12-17 (0.9.9): a look-up that also read Supabase's own migration list stopped on the local copy (that table exists only on the real system); nothing was sent. ALWAYS read Supabase's own tables (migration list, logs) with the Supabase tools, and keep them out of a query that must pass try-sql.sh (noted in the script's header). Same day: a log look-up named a column that does not exist (the message column is event_message); it was refused, nothing was changed. ALWAYS copy a log query from one that already ran.
- Note 2026-12-17 (0.11.0): a look-up on the local copy named a column of app.role_permissions from memory (role_id; it is role_key). It stopped on the local copy, as the guard intends; nothing was sent anywhere. The rule above already says it: list the columns first, also for a local try.
- Note 2026-12-18 (0.13.2): the first look-up of the product list named products.photo_url from memory (the screen's name for it; the column is photo_path). try-sql.sh stopped it on the local copy; nothing was sent. Same rule: list the columns first, even for a table I have read before.
- Note, same day: the after-release log look-up was typed ("select *") instead of copied from the one that ran at the last release; Supabase refused it, nothing changed. The rule above already says it: ALWAYS copy a log query from one that already ran.

### L-028 · 2026-12-15 · HR part · [database]
- What happened: An Admin with Master Control could not save any access change ("record new has no field user_id"). An old fault from the first build, found by the new HR tests.
- Root cause: One trigger function (guard_permissions) is shared by 5 tables and named a column that only one of them has; every test ran as Owner, who leaves the function at its first line.
- Rule: ALWAYS read columns through to_jsonb(new) in a trigger function shared by tables with different columns, and ALWAYS test it on every table it is attached to as a user who is not the Owner.
- Check: smoke.sql "Master Control for an Admin" saves on all 5 access tables; it fails with the old function.

### L-030 · 2026-12-15 · Local test set-up · [testing] · REPEATED x4
- What happened: The new local test start script said "UP" twice while a part was missing: first its accounts file was empty (psql does not fill in :'name' values for a -c query), then the stand-in login server had not started (wrong way to load the database package).
- Root cause: The script checked only its last step (the app answers), not each thing it made or started on the way.
- Rule: ALWAYS make a script check every file it creates and every program it starts before its next step, and stop with a clear message; NEVER let it report success from the last step alone.
- Check: scripts/e2e/local/start.sh stops with "the test accounts file was not made" or "the stand-in login server did not start".
- Guard added 2026-12-15 (in the repo): both checks are in start.sh; a first test login is run before any test is trusted.
- Repeat 3, 2026-12-15: started the local copy with the "keep the last build" switch on a normal build; it said "UP" but no test login worked (the test stopped at its first login, as designed). Guard added (in the repo): start.sh stops at once when the kept build was not made for the local test copy.
- Repeat 4, 2026-12-15 (t34, new notification test): its first version printed "t34: all passed" after it had stopped part-way. Guard added (in the repo): check-app-guards.mjs (npm run lint) fails on any scripts/e2e/t*.cjs that does not count a stop as a failure.
- Note 2026-12-17 (0.10.0): I started the local build before the test markers were written, stopped start.sh to add them (its build kept running) and started it again; the second build stopped with "Another next build process is already running". Nothing was harmed. ALWAYS finish the code and its test markers before starting the local build, and NEVER start start.sh while an earlier build runs. Guard added (in the repo): start.sh stops at once with a clear message when a build is still running.

### L-031 · 2026-12-15 · HR part · [deploy] · REPEATED x8 (Top Rule "NEVER assume")
- What happened: I set the signed-copy upload to "up to 8 MB" through the app server. Vercel refuses any request above 4.5 MB (proved on the test address: 3.5 MB got through, 5.5 MB answered "413 FUNCTION_PAYLOAD_TOO_LARGE"). Found before go-live, by testing.
- Root cause: I trusted the old "max 10 MB" line in the upload code and never sent one big file to the test address. The 9 older uploads (payment proof, delivery photo, packing photo, product photo, permit, settlement) have the same limit (gap G11).
- Rule: NEVER send a file through the app server; ALWAYS send it from the browser straight to file storage with a one-time upload link, then check size and type of the stored file on the server.
- Check: scripts/e2e/t25_hr.cjs uploads a 6 MB signed copy and reads it back complete.
- Guard added 2026-12-15 (in the repo): t25_hr.cjs fails when any save sends more than 1 MB through the app server. Cross-app.

### L-032 · 2026-12-15 · HR part · [env] · REPEATED x9 (Top Rule "NEVER assume")
- What happened: A file-storage self-test stopped at its first step ("connection refused"). Nothing was written anywhere.
- Root cause: I assumed the settings file on this computer points to the live system; it points to a local address, and this computer holds no key to the live file storage (as intended).
- Rule: ALWAYS run scripts/env-hosts.mjs (prints where each setting points, never a key) before a script that uses the settings file; NEVER plan a check that needs a live key from this computer.
- Check: node scripts/env-hosts.mjs lists the host of each address setting and "set / not set" for each key.
- Guard added 2026-12-15 (in the repo): scripts/env-hosts.mjs.
- Note 2026-12-18 (0.13.4): my first look-up stopped with "the local test database does not answer": the cloud machine had restarted and the local database was stopped. Nothing was sent anywhere; started it and ran the look-up again. ALWAYS start the local database (pg_ctl start, as in scripts/e2e/local/start.sh) at the start of a new session before try-sql.sh.
- Repeat 2026-12-18 (same day, next session; REPEATED x2): the first look-up stopped the same way; I had not started the database first. Nothing was sent anywhere. Guard added (in the repo): scripts/try-sql.sh now starts the stopped local database itself, then checks again (proven: stopped it, ran a look-up, "TRY-SQL OK"). Top Rule updated.

### L-033 · 2026-12-15 · HR part · [testing] · REPEATED (X-003 x8)
- What happened: The HR test said "HR can change its own record"; the app was right (every box was switched off, no Save button).
- Root cause: The test asked Playwright isDisabled() about the group box around the fields; it answers "false" for a group box even when every field inside is off.
- Rule: ALWAYS check "cannot be changed" with formLocked() (asks each box itself and looks for a Save button), and ALWAYS run the same check on an account that CAN change it, to prove the check is real.
- Check: t25_hr.cjs: own record locked for HR, the same record not locked for the boss.
- Guard added 2026-12-15 (in the repo): formLocked() in scripts/e2e/lib.cjs. Cross-app.
- Note 2026-12-17 (0.11.0): one line of the new check script product_photos_check.sh compared a list with itself, so it could never fail. Found on re-reading, before the script was trusted; replaced by a fingerprint of the shown photos taken before and after the migration. ALWAYS ask of each new check line "which wrong result would make this fail?" and break the thing once to see it fail.

### L-035 · 2026-12-15 · Boss apps + check-in · [other] · REPEATED x10 (Top Rule "NEVER assume")
- What happened: A demo step for Earvin said "Tick Create agent-portal login"; that box is already ticked when Add agent opens. No harm done, but the step was not written from the screen.
- Root cause: I looked up the button names in the text files, not the form itself (its starting state).
- Rule: ALWAYS open the screen (screenshot or its code) and write each box as it is when the screen opens, before sending steps to Earvin.
- Check: Every step names a box's starting state ("already ticked", "empty") where it matters.
- Guard added 2026-12-15 (in the repo): t27_boss_apps_checkin.cjs fails if that box stops being ticked by default, so the steps stay true.
- Note 2026-12-17 (0.9.9): the first draft of the What's new note called a button "Undo"; the screen says "Roll back". Fixed before any test ran. ALWAYS copy a button's name from messages/<language> into notes and steps, in each language.
- Note 2026-12-18 (0.12.0): the Tagalog What's new note named "Mark Packed" in English; the Tagalog screen says "Markahang Na-pack". Fixed before any test ran, by the rule above.

### L-036 · 2026-12-15 · Agent check-in · [ui] · REPEATED x11 (Top Rule "NEVER assume")
- What happened: Earvin's first real check-in did not save his accurate location (saved: "within 68 m", the same reading for check in and check out).
- Root cause: The app saved the device's first location answer. A phone answers first with a rough place from Wi-Fi or the mobile network; the exact GPS answer comes seconds later. My test browser gave one perfect answer, so no test could see it.
- Rule: ALWAYS keep listening and save the most exact location (an exact answer at once, otherwise the best after 12 seconds), NEVER the first answer; ALWAYS test a phone feature with a rough answer first and a better one later.
- Check: t27_boss_apps_checkin.cjs part F: rough answer first, exact later, the exact place is saved (4 checks; they fail on the old code).
- Guard added 2026-12-15 (in the repo): t27 part F. Not yet checked on a real phone (X-004). Cross-app.

### L-037 · 2026-12-15 · Add agent by hand · [testing]
- What happened: The first click-through of "Add agent with a login" found two old faults from the first build: a refused save empties the form (23 forms are built this way), and a new login can skip "set a new password" by typing another address.
- Root cause: Every browser test clicked only the save that works; none tried a refused save or tried to walk around a forced step.
- Rule: ALWAYS test each save once refused (the typed text must still be there) and each forced step once by typing the next address directly.
- Check: scripts/e2e/t29_add_agent_login.cjs prints both as KNOWN GAP (G12, G13) until fixed. The fix waits for Earvin's OK (it changes what users see). Cross-app.

### L-039 · 2026-12-15 · Agent sample data · [database] · REPEATED x13 (Top Rule "NEVER assume")
- What happened: The new sample-data script stopped on its local check ("Driver not found."): it used the boss as the driver.
- Root cause: I copied a line from the old sample script, which had only ever run with a test driver login, and did not read assign_delivery's rule (driver login must have the driver role; a hired driver goes by name).
- Rule: ALWAYS read the rules of every function a copied script calls, and run it on a local copy set up like the real system (same logins, same empty tables) before the real one.
- Check: bash supabase/tests/sample_agent_demo_check.sh ends with "AGENT SAMPLE CHECK OK" (guard in the repo; it sets up the real system's state: one Owner, his agent record, nothing else).

### L-040 · 2026-12-15 · Add agent by hand · [testing] · REPEATED x3
- What happened: t29 (add agent) stopped when run after t27 ("This already exists."). It had passed alone. It found an old fault: the referral code made from a name's first word was not unique ("Juan Cruz" after "Juan Santos" failed with an unclear message).
- Root cause: I ran t29 only on a copy where no other agent's name started with the same word, so neither the test nor the app was tried with a clash.
- Rule: ALWAYS run all browser tests one after another on one local copy before trusting any; ALWAYS make a generated code check for clashes (add -2, -3) and give a clear message when a typed one is taken.
- Check: t29 passes after t27 on the same copy and expects AG-TEST-2 there.
- Repeat 2026-12-15: ran t36 before t25 on one copy; t25 refused at its start (it needs a copy with no HR rows). ALWAYS run the tests in number order (t25, t26, …).
- Repeat 3, 2026-12-16 (Chinese word change): ran t37 and t38 alone on a fresh copy; t38 stopped ("a customer with a change history exists (made by t30)"). The app was right. Stricter rule: NEVER run a browser test alone on a fresh copy; run the whole set with scripts/e2e/run-all.sh. Guard added (in the repo): scripts/e2e/run-all.sh runs t25 and up in number order and lists every failed test. Top Rule added.
- Note 2026-12-17 (0.9.7): the same holds for the database tests. I ran smoke.sql a second time on a copy that had already run it, to watch a new test fail on the old rules; it stopped at its first line with an unclear "duplicate key". ALWAYS run ./supabase/tests/load.sh right before smoke.sql. Guard added (in the repo): smoke.sql starts with a check and says "This test database was already used".

### L-041 · 2026-12-15 · Staff forms check · [server]
- What happened: Settings > General could not be saved while "Free delivery over" was empty ("Something went wrong"). An old fault since v0.4.0, found by the new staff-forms click-through.
- Root cause: tx.json(null) sends no value at all (SQL NULL), not a stored "nothing" (JSON null), and the settings table refuses an empty value; no test ever saved that page with a box left empty.
- Rule: ALWAYS wrap a JSON value that can be empty in coalesce(x::jsonb, 'null'::jsonb) before saving it, and ALWAYS click each save once with its optional boxes empty.
- Check: scripts/e2e/t31_staff_forms.cjs "General settings saved" (fails on the old code: the screen said "Something went wrong").

### L-042 · 2026-12-15 · Staff forms check · [testing] · REPEATED x14 (Top Rule "NEVER assume") · REPEATED x5
- What happened: The new staff-forms test stopped 3 times on forms that were not on the screen yet: a fold, the "+ Record payment" button and the "+ Add staff" button. The app was right.
- Root cause: I assumed every "add" form is open when its page opens, instead of reading how the screen shows it.
- Rule: ALWAYS read the screen's code for how a form opens (fold, button, already open) before a test fills it, and open it the way a person would (data-open-* marker).
- Check: t31 opens each form from its own button or fold and passes on a fresh copy after t30.
- Repeat 2026-12-17 (t45, resigned agents): the new test changed the agent's language AFTER he had logged in and expected the next page in Chinese; the app takes the language at login (NEXT_LOCALE cookie), so the page stayed English. The app was right. Stricter rule: ALWAYS read how the app decides what a test relies on (language, login, time) before writing the check, not only how a form opens. Guard added (in the repo): loginInLanguage() in scripts/e2e/lib.cjs sets the language, logs in on a new screen, and stops the test if the page language is another one.
- Repeat 3, 2026-12-17 (t46, Inactive agents): the new test looked for the "New order" link on the phone screen to prove the agent app was open again; a phone's bottom bar shows only the first 4 links, the others are inside the ☰ sheet. The app was right. The same look-up in t45 ("no New order button") could not fail for that reason. Stricter rule: ALWAYS ask "can this person use this page?" by opening its address, NEVER by looking for its menu link. Guard added (in the repo): pageOpens() in scripts/e2e/lib.cjs; t45 and t46 use it, each once where the page opens and once where it does not. Cross-app.
- Repeat 4, 2026-12-17 (t48, free sauce packs): the new test's own database helper read the last line of the database tool's answer as the result; the last line is the tool's closing word, so the test stopped after the full run (all older tests had passed; the app was right). A second stop: a function that answers nothing gave one line less than the helper expected. Stricter rule: ALWAYS run a new test helper once by hand and look at its real answer (with a result, and with none) before a full run. Guard added (in the repo): localDb() in scripts/e2e/lib.cjs (sql, sqlAs, sqlTried), tried by hand on both cases; new tests use it and write no database helper of their own.
- Repeat 5, 2026-12-17 (t50, weight on orders): the new test opened the packing screen of a Confirmed order and waited for its items; that screen first shows only a "start packing" button, so the test stopped after the full run (all older tests had passed; the app was right). I had read only the lines around the product name, not the screen's code from its top. Stricter rule: ALWAYS read a screen's code from its first line to its last "return" before writing a check for it (every early return is another way the page opens), and look at one picture of the page in the state the test will meet. Guard added (in the repo): openPacking() in scripts/e2e/lib.cjs (starts packing when the start button is there, waits for the items, clear message otherwise); check-app-guards.mjs rule 9 (npm run lint) fails on a test that opens an order's packing screen by its address.
- Note 2026-12-18 (0.13.2, t58 product sizes): the new test's set-up compared the stock answer with the text "6"; the database answers "6.000", so the test stopped after the full run (all 57 older tests had passed; the app was right). The set-up also ran before the part that cleans up, so its two test products stayed on the copy. ALWAYS turn a number the database gives into a number (Number(...)) before comparing it, and ALWAYS put a test's set-up inside its try, so the clean-up runs when the set-up stops.
- Note, same day (live website check of 0.13.2): the new visitor check split the card's product codes at spaces; a real code ("wagyu  cubes") holds spaces, so 3 checks failed while the site was right. ALWAYS compare lists of codes whole, never split a code list at a sign a code may contain.

### L-043 · 2026-12-15 · Agent logins · [login]
- What happened: Agent Johanna could not log in all afternoon ("wrong email or password"), and the boss had no way to give her a new password. Reported by Earvin.
- Root cause: The one-time password (Sf- plus random signs like "_" and "-", l/1, O/0) was copied by hand and lost one character; the staff app could only email a reset, and email sending is not set up yet.
- Rule: ALWAYS make one-time passwords easy to read (no look-alikes, no symbols in the random part), and ALWAYS give the boss a "new temporary password" button wherever the app makes one.
- Check: scripts/e2e/t33_new_agent_password.cjs (new password in the easy form, the agent must set a new one). Cross-app.

### L-044 · 2026-12-15 · Notifications · [language] · REPEATED x2 (see L-048)
- What happened: Earvin's notifications were in English while his app was in Chinese (reported by Earvin). An old fault from the first build: 40 places in 24 database functions.
- Root cause: The database wrote each title in English and the bell showed it as is; "every text in every language file" was checked for screens only, never for text the database makes.
- Rule: NEVER write words a person will read inside the database; ALWAYS save a text key and its values (data.tk, data.v) and build the words from messages/<language> in the app.
- Check: smoke.sql "notify texts OK", scripts/check-notify-texts.mjs (in lint) and t34 (failed on the old code). Cross-app.
- Fault found 2026-12-17 (0.10.3, by reading the code): since 0.9.0 the "Packed quantity changed" notification showed the ordered and the packed quantity as dates ("4 → 3" read "Apr 1, 2001 → Mar 1, 2001"). Root cause: the text builder treated every value NAMED from / to as a date; the salary texts use those names for dates, the packing text for quantities, and no test read that notification's body. Rule: ALWAYS decide how to show a value by what it is (a date looks like 2026-12-17), NEVER by its name alone; ALWAYS read each new notification text once with real values in a test. Guard added (in the repo): t51 reads the body and expects "4 → 3". Cross-app.

### L-046 · 2026-12-15 · Sample data removal · [database]
- What happened: The sample-data removal for the real system would have refused to run (an agent had added 4 real customers that afternoon), and its first live run left 3 sample "Low stock" alerts behind.
- Root cause: Its local check was set up as the real system looked when the script was written: no real customers yet, and the stock job (which runs every few minutes on the real system) never ran.
- Rule: ALWAYS read the real counts just before a live clean-up, and ALWAYS set up its local check the way the real system is that day (jobs that ran, real rows added since).
- Check: sample_agent_demo_check.sh runs the stock job and keeps a real agent's pending customer whole (failed on the old script).

### L-047 · 2026-12-15 · Salary approval · [testing] · REPEATED x17 (Top Rule "NEVER assume") · REPEATED x4
- What happened: The new salary-approval database test failed twice on its own counts (it expected 1 boss alert; the test data has 2 Owners, and 2 approvals were made). The app was right.
- Root cause: I wrote fixed numbers from memory instead of counting them from the test data.
- Rule: ALWAYS compute an expected count from the test data itself (e.g. the number of active Owners), NEVER type a fixed number for rows other blocks also make.
- Check: smoke.sql "salary approval OK" compares with the Owner count.
- Repeat 2026-12-15 (full run): t27 expected exactly 8 logins; t26 had added one before it. Fixed: t27 compares with the count read just before its save.
- Repeat 2026-12-17 (0.10.3): the new database test asked for the sales report as the office login and stopped ("Not allowed."); reports are for the boss. The app was right. I had not read the report function's permission line before calling it in the test. ALWAYS read the permission line of every function a test calls and run that call as a login that has the right. Guard (already in place, it caught this): the block stops at its own line with the database's refusal, and nothing is committed until smoke.sql passes.
- Repeat 2026-12-17 (0.10.0, free sauce packs): the new database test used the first test customer as an approved customer; an earlier block removes that customer's personal data and suspends it, so the test stopped at its own set-up. The app was right. Stricter rule: ALWAYS start a database test block with a check of the state its set-up relies on (customer approved, agent linked), read from the loaded test copy, not from the top of the file. Guard added (in the repo): the 0039 block in smoke.sql starts with that check and stops with a clear message.
- Repeat 4, 2026-12-17 (0.11.0, t52 product photos): the new test proved "each photo change is in the change history" by counting the product's history lines of the last 10 minutes and asking for 3 or more; the test before it had changed the same product, so the count was 18 and the check could not fail. The same fault as in t51 earlier the same day (L-051 note). Seen in the first full run's output; the app was right. Stricter rule: ALWAYS count the same rows before and after the step and ask for the exact number; NEVER count by a time window. Guard added (in the repo): check-app-guards.mjs rule 10 (npm run lint) fails on a browser test that counts rows by "now() - interval". Top Rule added.
- Repeat 5, 2026-12-18 (0.13.0, pack meat): the new database test failed 3 times on its own set-up and counts: it packed with labels the test copy had none of, stocked 60 bags for 62 packs, and expected "exactly 2 new alerts" while counting every expiry alert (other blocks and its own same-day batch make them too). The app was right each time; nothing was committed. Stricter rule: ALWAYS stock in, inside the test block, everything the block takes out, and count only the rows the block itself names (here: alerts naming its own raw item), before and after.

### L-048 · 2026-12-15 · Language · [language] · REPEATED (L-044 x2)
- What happened: With Chinese chosen, much was still English (reported by Earvin): 84 browser tab titles, 266 refused-save messages from the database, field names and "System" in the change history, "← Back", the "Language" label, times ("2:05 PM"), storage places.
- Root cause: The language check looked only at words typed into screens; tab titles, database messages, history labels and time formats were never opened in Chinese and read, so nothing found them.
- Rule: NEVER put words a person reads anywhere but messages/<language> (tab titles, error messages, labels for screen readers, time formats included); ALWAYS run t37 (opens every page in Chinese and lists English left) before saying a screen is done.
- Check: t37 ends with "No English left"; npm run lint runs check-error-texts.mjs and check-app-guards.mjs rule 5 (both fail on the old code). Cross-app.
- Test fault, same day (repeat of the Top Rule "NEVER assume"): t38 expected Chinese times with 上午/下午; Simplified Chinese writes 18:05 (only Traditional Chinese writes 下午6:05). I wrote the expectation without looking at one real answer. Fixed after checking each language's real answer. Its tab-title check also left out the allowed word "HR" (t37 allows it); fixed.
- Test fault, same day: on the full run t37 flagged "MAT" from the test code T31-MAT (data), because it split data words and screen words differently. Fixed: both are split the same ways.
- Test fault 2026-12-17 (0.11.0): the first full run failed at t37 on the word "WebP" (a kind of photo file, named in the new photo help text); t37's list of words that stay the same in every language had it only in capitals. The app was right. Fixed: "WebP" added to the list. ALWAYS search t37's list (KEEP) for a new name or unit before putting it on a screen.

### L-049 · 2026-12-16 · Remove Admin role · [database] · REPEATED x18 (Top Rule "NEVER assume")
- What happened: The first local load of migration 0033 stopped ("Built-in roles cannot be deleted"); nothing reached the real database.
- Root cause: I wrote the role removal without reading the triggers on app.roles (guard_role_delete refuses built-in roles).
- Rule: ALWAYS list the triggers of every table a migration changes (grep "on app.<table>" in supabase/migrations) and read each before writing the change.
- Check: ./supabase/tests/load.sh loads 0033 and smoke.sql ends with "roles cleanup OK".
- Guard (already in place, it caught this): every migration loads on a fresh local copy (load.sh) and passes smoke.sql before it is applied live.

### L-051 · 2026-12-16 · Review of 0.9.2 · [database] · REPEATED x19 (Top Rule "NEVER assume") · REPEATED x4
- What happened: Since 0.9.2 the boss could not save his language or finish "set a new password" inside the agent app and the order app (no message; found by the code review Earvin asked for, before anyone reported it).
- Root cause: Migration 0033 made a rule hold for "everyone who is not the Owner" and asked app.my_role(); I did not read that my_role() answers "agent" / "customer" for the boss inside those apps (0029). No test changed his own account there, and a silent catch hid the refused save.
- Rule: ALWAYS read the latest definition of every helper a database rule calls, and ALWAYS test a rule about Owners as the boss inside each of the three apps; NEVER catch an error without logging it.
- Check: smoke.sql "agent app / order app: the Owner saves his own language" and t27 "his language choice is saved" (both fail with 0033 alone).
- Guard added 2026-12-16 (in the repo): those two tests; migration 0034.
- Repeat 2026-12-17 (0.9.8, Inactive agents): the 0.9.7 notes said "the database gives a stopped agent no rows". True for the tables, but six older statement functions and the product list asked the helper app.agent_me() / my_agent_id() and did not refuse a stopped agent themselves; only the pages did. I had tested 3 callers, not listed all of them. Found by me before any report; fixed in migration 0037. Stricter rule: ALWAYS list every function that calls a helper when the helper's answer changes (search the loaded database, pg_proc), and test each one. Guard added (in the repo): smoke.sql fails when a function asks app.agent_me() and does not refuse a stopped agent; the 0037 block calls every read of the agent pages as Active, Inactive and Active again.
- Repeat 3, 2026-12-17 (0.10.3, pack weight; reported by Earvin: "Show the weight wherever it should be seen, check the app properly and don't miss it any more"): 0.10.1 and 0.10.2 put the weight on the places I thought of (product lists, then order lines), never from a list of every place that names a product. 17 places were still without it: home page, 4 stock pages, product title, sauce packs, 3 reports and their Excel file, Trash, delete requests, commission rules, employee limits, 3 notifications, an order message, the cart message. Same root cause as before: the places were remembered, not listed. Stricter rule: ALWAYS list every place a thing is shown (code AND database functions) before changing how it is shown, and put the whole list in the build notes. Guard added (in the repo): scripts/check-product-weight.mjs (npm run lint; a query or file that reads a product without its weight fails unless its reason is written) and the "0041 guard" in smoke.sql (a database function that gives out a product name without pack_weight_g fails). The lint guard at once found one more list my reading had missed (Stock: changes waiting for approval). Top Rule added. Cross-app.
- Note, same day (0.10.3, first full run): two test faults, the app was right. (1) I made the shop tile join the pack size and weight with a no-break space and did not list who reads that text: the older test t49 looked for an ordinary space and failed. The same root cause again (a reader not listed). ALWAYS search scripts/e2e and supabase/tests for every test that reads a text before changing how it is written, and make tests compare screen text with spaces made equal. (2) The new test t51 proved "the refused order was not saved" by counting orders of the last minute; other tests had made orders in that minute. ALWAYS prove "nothing was saved" by counting the same rows before and after the click (L-047). Guard (in the repo): t49 and t51 now do both; run-all.sh caught both before anything was committed.
- Repeat 4, 2026-12-18 (0.12.0, custom packaging): my list of places that use packaging named the screens and the database functions but not the two clean-up scripts in supabase/sample; both stopped (the new copied-packaging rows point to order lines). Caught by remove_test_data_check.sh and sample_agent_demo_check.sh in the Done Check, before anything went live; fixed. Stricter rule: a list of places for a NEW TABLE also searches supabase/sample and supabase/tests for every script that deletes from the tables it points to. Guard (already in place, it caught this): both checks are in the Done Check of every database change.
- Note 2026-12-18 (0.13.0, pack meat): when the product's packaging recipe got two parts, the readers of "standard packaging" were listed (order packaging, customer page, smoke.sql 0045 block, t55); the 0045 test block still stopped once because I changed the meaning before updating it (caught by smoke.sh, nothing went live). Found by reading, before any test: the recipe editor offered a material that is already in the other part, and saving it would have moved it silently (one line per product and material); now each part offers only materials not in the other.
- Note 2026-12-16 (0.9.6): ALWAYS read a function's latest version from the loaded local database (pg_get_functiondef), not by searching the migration files: a search for the lower-case words missed the newer version written in capitals (0031). Caught before any code was written.

### L-052 · 2026-12-16 · Notification bell · [server]
- What happened: On a freshly opened page the bell's live connection never started, since the first build: notifications showed up to 30 seconds late and the database logged "invalid column for filter user_id" 67 times a day. Found only by reading the database log.
- Root cause: The page joined the live connection before the person's login was loaded into it, so it joined as an anonymous visitor, which the database refuses. The 30-second check hid it, and nobody read the error logs after a release.
- Rule: ALWAYS load the login into the live connection before joining (liveClient), let a live message only trigger the normal read (texts stay in the reader's language), and ALWAYS read the database and server error logs after each release.
- Check: scripts/e2e/t43_live_bell.cjs (fails on the old code: "it carried no login: anonymous"); the real database log shows no new "invalid column for filter" after the release. Cross-app.

### L-053 · 2026-12-17 · Order price · [database]
- What happened: An order whose paid lines add up to ₱0 (for example only a product priced ₱0) could stop with "division by zero", shown as "Something went wrong". An old fault from the first build; found when t51 stopped once in a full run and passed when run again.
- Root cause: A CASE was meant to protect a division inside a window sum, but the database works out the sum before it looks at the CASE. It passed on a connection's first runs (planned with the real values) and failed after about five (kept plan); every test ran the first way, and none priced an order of ₱0.
- Rule: ALWAYS make a division safe in itself (nullif(x, 0)), NEVER with a CASE around it; ALWAYS run the database tests both ways (bash supabase/tests/smoke.sh) and test "total 0" for every money calculation; NEVER accept "it passed on the second run": find why the first one stopped.
- Check: smoke.sql "order of zero OK" (fails on the old function with "division by zero"); smoke.sh ends with "SMOKE OK (both ways)".
- Guard added 2026-12-17 (in the repo): supabase/tests/smoke.sh; migration 0043. Top Rule added. Cross-app.

### L-054 · 2026-12-17 · Double taps · [ui] · REPEATED (rule #67/#85)
- What happened: Earvin asked to verify that every save is safe against a double tap. The first check of every save found old faults from the first build: on a phone, a double tap on OK in an "are you sure?" box saved once, but the second tap hit the bottom menu under the box and opened another page (a new temporary password, shown only once, was lost); six buttons stayed on while they worked (Undo, send reset link, send the code again, voucher Apply, address Make default and Remove); and "Place order" came back on before the order's page opened.
- Root cause: The rule was only a line in the imported list (#67/#85). Each button was switched off from memory, no test ever tapped twice, and a box that closes at the tap that starts its save was never seen as a double-tap risk.
- Rule: ALWAYS switch a button or form off while it saves, and NEVER close a box at the tap that starts its save (keep it open, switched off, until the save has ended); ALWAYS click a save in browser tests with clickSave() (a real double tap).
- Check: npm run lint (scripts/check-double-tap.mjs: 166 places that save, each switched off or with its reason written); t32, t33 and t53 (t32 and t33 fail on the old code).
- Guard added 2026-12-17 (in the repo): scripts/check-double-tap.mjs (in lint); doubleTap() and the double-tapping clickSave() in scripts/e2e/lib.cjs; t53_double_tap.cjs; a one-save-at-a-time lock in useAction. Top Rule added. Cross-app.
- Test faults, same day (the app was right each time; the new helper needed four tries): (1) it counted every request, so a save made of two steps (ask for an upload link, then save) was reported as "saved twice" (t25, 2 FAIL in the first full run); it now counts how often the SAME save was sent. (2) Its last wait never ended when a form empties itself after saving (the button stays off for another reason); the wait now ends by itself. (3) It counted a second save too late, so a button that stayed on looked safe ("sent 1 time" while 3 were sent); it now counts where the browser sends the request, and t53 proves on every run that it sees a double save. (4) Its first hand trial stopped on a button that was off for another reason (no stock); it now says so. ALWAYS ask of a new check both "which wrong result makes this fail?" and "which right result would make it fail?", and keep one check in the test that proves the checker itself (L-033). (5) The new lint guard skipped any button that follows a line of comment (it took the comment's last word for code), so 3 places with a written reason were not in its list while it said "OK"; seen when its list showed 5 reasons and I had written 8. It now reads comments apart from code (166 places, not 163), and is proven on that kind of place too. ALWAYS compare a new guard's own list with the things you know must be in it before trusting its "OK". (6) The helper's picture of the box "while it saves" was taken before the grey, switched-off look had faded in, so the buttons looked on; it now waits until the fading has ended. ALWAYS look at a new picture yourself before writing what it shows.

### L-055 · 2026-12-18 · Unique key per save · [server] · REPEATED x32 (Top Rule "NEVER assume")
- What happened: My first design sent every save through one shared entry that then called the real save. The first full run failed: a price look-up that arrived just after the page had changed found no save ("Failed to find Server Action", a page error in t48). Caught before anything was committed.
- Root cause: I had checked that a save can be handed on as a value, not how the framework finds a save: it knows each save only on the pages that use it, and passes on only a save that is called directly.
- Rule: ALWAYS call a Server Action itself from the screen (send() adds the key as one extra value, keyedAction() takes it off); NEVER hand an action on as a value to another action; ALWAYS make one real call from another page before wrapping how the framework works.
- Check: npm run lint (check-save-key.mjs) fails on an action handed on as a value; the full run (t48, t54) passes; the server log has no "Failed to find Server Action".
- Guard added 2026-12-18 (in the repo): scripts/check-save-key.mjs (in lint; proven by breaking it six ways), strict mode on the local test copy (a save without its key is refused), t54_same_save_twice.cjs, smoke.sql "save keys OK". Top Rule added. Cross-app.
- Fault 2, same day (the same root cause, found by t54): after a lost answer a second tap on "Record payment" saved twice. The form has an empty photo box, and a browser gives an empty file a new "last changed" time at every try, so the screen took the second try for another save and made a new key. I had assumed two tries of the same form send the same content. ALWAYS build "the same save" only from what the person entered, and test it on a form with an empty file box. Guard (in the repo): t54 part A6 (the payment form). Cross-app.
- Tool faults, same day (the app was right; each caught by a check before the next step): (1) my rewrite script put an import line inside a function in 3 files; the type check stopped it. ALWAYS run the type check right after a script changed many files, before anything else. (2) After the rewrite the double-tap guard said "OK" for 155 places; it had been 166. It looked for the save's name, which now stands behind send(). Seen by comparing its count with the known one (the L-054 rule); it now knows send(), and its list is the same 166 places. ALWAYS compare every guard's count before and after a change that rewrites what the guard reads. (3) The new guard first flagged text keys named like a save ("placeOrder"); it now reads text apart from code.

### L-056 · 2026-12-18 · Custom packaging · [testing] · REPEATED x33 (Top Rule "NEVER assume")
- What happened: The new packaging database test failed twice before it passed: it counted the boss's notifications while logged in as the office (each person reads only their own), and two decisions made in one step got the same time, so "the newest decision" could not be told apart. Nothing was committed; the app's rules were right in the first case, the second was a real fault in my new function.
- Root cause: I assumed a person can count another person's rows, and that now() gives a new time for each line (it gives the time the step began).
- Rule: ALWAYS count each person's rows in that person's own session in a test; ALWAYS write the moment of a decision with clock_timestamp() when "the newest one" decides what is in use.
- Check: smoke.sql "custom packaging OK" (the boss and the office each count their own; "back to the usual packaging" after two decisions in one step).
- Old faults found while reading Mark Packed (first build): a packed quantity of 0 on a product with packaging stopped with an error (a stock movement of 0 is refused), and the packing checklist and the stock taken could differ for a short pack. Both fixed in 0045 (Mark Packed takes the ticked list; smoke.sql fails on the old function: "stock: 3 large bags for 3 packed").

### L-057 · 2026-12-18 · Pack meat · [database]
- What happened: My first version of two refusals in pack_meat put the numbers a person needs ("only 3.2 kg is left", which packaging is short) in the error's DETAIL part; the app shows only the message, so the person would have read the refusal without its numbers. Found on re-reading, before any test ran.
- Root cause: I wrote the refusal from habit, without reading how the app shows a database refusal (dbErrorMessage reads the message only, and the translation is found by the message's own text).
- Rule: ALWAYS put the values a person must read into the refusal message itself (format parameters, %), with its text in errors/server.json; NEVER put them in DETAIL or HINT.
- Check: smoke.sql 0046 block compares the exact refusal texts ("Only 10.840 kg is left in this raw batch.", "Not enough packaging in stock: T46-BAG."); check-error-texts.mjs finds each text in 3 languages.

### L-058 · 2026-12-18 · Pack meat · [ui]
- What happened: The first full run failed one check of the new test t56: the list of recent packings showed the packaging as codes ("T56-BAG 4"), not as names. On the same run's phone picture of the Stock page, the kg on hand of raw meat was pushed off the screen by the Storage column. The data was right in both.
- Root cause: I wrote the list from the database's view (codes) and judged the table by the 360 px width check alone (the table scrolls sideways, so the check passes).
- Rule: ALWAYS show materials and items by name in the reader's language with their amount and unit; ALWAYS look at the 360 px picture of each new table and see its main number on screen without scrolling sideways.
- Check: t56 "Recent packing lists the run with its packaging by name" (failed on the first version); the Stock page puts Storage under the name on phones (t56 picture t56_p3_stock_360.png).

### L-059 · 2026-12-18 · Ready packs · [spec]
- What happened: 0.13.0 stopped "Stock in" from taking packs ("packs come only from Pack meat"); Earvin had to point out that meat packed by hand before the app (and packs bought ready-packed) must still come in. Fixed in 0.13.1 (Ready packs at Stock in).
- Root cause: I took away an old way of doing something and only asked about the new flow, never about what already exists or comes in another way.
- Rule: ALWAYS ask Earvin, before taking away any existing way of entering something, how the stock, data or cases that do not fit the new flow are entered (old stock, bought-in, one-offs).
- Check: the build notes of a change that removes an input name the question asked and its answer.
- Test fault, same day (the app was right): the new smoke.sql 0047 block read the product's id inside the logged-in part before any login was set, so it saw no products ("Product not found."). ALWAYS read set-up ids under reset role and pass them on with set_config (as the block now does).
- Picture fault, same day (the app was right; seen when I looked at the picture, the L-054 note 6 again): t57's phone picture of Stock in was taken while the choice buttons were still fading to their new colour. ALWAYS wait until no fading runs (document.getAnimations()) before a picture right after a click; t57 does now.

### L-060 · 2026-12-18 · Product sizes · [spec]
- What happened: 0.13.2 combined the sizes on the shop screens only; Earvin checked the staff app Products page on his computer and said "not reflecting". He meant that page all along ("the products page" in his earlier messages).
- Root cause: My question "which screens?" offered only shop screens, with my own choice marked "Recommended", and never named the page he works in; I did not look up which page his earlier words meant.
- Rule: ALWAYS name the page Earvin is looking at (by its menu name and address) in a question about screens, and include the pages he named in earlier messages; NEVER mark as "Recommended" a choice that leaves out the page he named.
- Check: the build notes of a screen change list the page Earvin named and whether it changed (0.13.3: staff Products page added, t58 part E).
- Note, same day: the first version of the size switch put '\s+' inside the app's database text; in that kind of text a backslash is dropped, so the rule would have matched the letter "s". Found on re-reading, before any test; now '[[:space:]]+' (tried with try-sql.sh on a name with extra spaces). ALWAYS write database patterns without a backslash in the app's code.

## Lessons from Office Hub (imported 2026-11-27)

Same stack (Next.js + Supabase + Vercel + Capacitor), so these mistakes can happen here too. IDs keep the Office Hub number (OH-xxx). Office Hub L-012 was merged into OH-010 and is not copied.

### OH-001 · 2026-11-25 · Go-live · [server]
- What happened: Reminders and app emails were never sent after go-live.
- Root cause: The sign-in gate redirected the database's /api/cron calls to the login page.
- Rule: ALWAYS add every route called without a user (cron, webhooks, health check, /.well-known, downloads) to the public paths in src/proxy.ts.
- Check: Call the route without cookies; it must answer itself (JSON/403), not show the login page.

### OH-002 · 2026-11-25 · Phone UI · [ui]
- What happened: On phones most pages could not be reached; the top bar grew huge on short pages; the ☰ sheet sat under the bottom bar.
- Root cause: No full menu on phones; wrapping flex rows stretch to min-h-screen; an overlay inside the sticky header was trapped in its layer.
- Rule: ALWAYS give phones a ☰ menu to every page, use content-start on wrapping layouts, and portal full-screen overlays to document.body.
- Check: At 320 and 360 px, screenshot short pages and tap every ☰ item.

### OH-004 · 2026-11-26 · Android app · [deploy]
- What happened: Office Hub app 1.0 opened Firefox; app 2.0 could drop sign-in cookies.
- Root cause: 1.0 handed the page to a browser (Trusted Web Activity); 2.0 used Capacitor server.url, whose local relay loses Set-Cookie on redirects.
- Rule: NEVER use a browser hand-off, Capacitor server.url or allowNavigation for the live site; load it directly in the WebView (Office Hub mobile/README.md shows how). Sunny's APKs still use server.url (mobile/apk/make.mjs): check with Earvin before go-live.
- Check: Log in inside the built APK, close and reopen it: still logged in.
- Sunny, 2026-12-01: Capacitor 8 relays pages (the cookie-losing path) only on phones whose Android System WebView lacks "document start scripts"; up-to-date phones load the site directly. allowNavigation removed (mobile/apk/make.mjs). Earvin runs the Check above on his phone with the 1.0.x apps.

### OH-005 · 2026-11-26 · Android app · [deploy]
- What happened: Phones kept reinstalling the old app.
- Root cause: Every release had the same file name; phones keep app.apk, app(1).apk… and the oldest was opened.
- Rule: ALWAYS put the version in the APK file name (e.g. SunnyFoods-Staff-0.1.N.apk) and show the version on the download page.
- Check: Download link, file name and versionName all match.

### OH-006 · 2026-11-26 · Android app · [login]
- What happened: Fingerprint set-up in the app always said "Cancelled".
- Root cause: Browser passkeys are unreliable inside an Android WebView, and every error was shown as "Cancelled".
- Rule: ALWAYS use the phone's own fingerprint prompt in the app (not browser passkeys), and NEVER show one message for every kind of failure.
- Check: Set up, wrong fingerprint refused, right one unlocks, on a real phone.

### OH-008 · 2026-11-25 · Database · [database]
- What happened: Several SQL functions failed when first applied.
- Root cause: Set-returning functions inside CASE; `text[] || 'x'` read as an array; a security_invoker view could not read hidden columns.
- Rule: ALWAYS use `union all … where` instead of CASE around set-returning functions, array_append for one item, and a definer security_barrier view with an explicit access filter for masked data.
- Check: Apply the migration, then call each function as a test user (smoke.sql).

### OH-009 · 2026-11-25 · Security · [security]
- What happened: The server trusted a photo path sent by the phone.
- Root cause: The server did not check the file really existed in storage.
- Rule: NEVER trust a file path from the browser; check it in storage.objects (owner and folder) on the server.
- Check: Try a fake path as a test user; it must be refused.

### OH-010 · 2026-11-26 · Settings screens · [ui]
- What happened: Times showed "08:00 AN" (cut off), a dropdown ran past its card, long names were cut in phone dropdowns; a text-fit scan alone missed some.
- Root cause: Time boxes too narrow for 16 px phone text; field rows with no wrap; long option text in a native dropdown on a 360 px screen.
- Rule: ALWAYS give time boxes at least 9.5rem, let field rows wrap, and NEVER put long text in a phone dropdown (use wrapping choice buttons).
- Check: Look at 360 px screenshots of every changed page, including open Edit sections.
- Note 2026-12-17 (Sunny 0.10.2): a product name with its weight ("Rib Eye Steak · 1 kg", added in 0.10.1) could break between the number and its unit on a 360 px phone; seen on the 0.10.2 order-page picture, before any report. The 0.10.1 check had pictured only the weight boxes, not a list where the name wraps. ALWAYS join a number and its unit with a no-break space, and picture one long name at 360 px. Guard (in the repo): withWeight() in src/lib/format.ts does it for every list; t50 fails when the space is an ordinary one. Cross-app.

### OH-011 · 2026-11-26 · Settings screens · [ui]
- What happened: An empty gap appeared under every settings card title.
- Root cause: Hidden inputs were wrapped in <span>s inside a flex column with gap, so each empty span added a gap.
- Rule: ALWAYS put hidden inputs directly in the form (or a Fragment), NEVER inside an element in a gap layout.
- Check: Screenshot the form and look for blank space under the title.

### OH-013 · 2026-11-26 · Calendar · [ui]
- What happened: On phones a new calendar grid was invisible (zero height).
- Root cause: flex-[3_1_0] (basis 0) meant for the side-by-side computer layout also applied in the stacked phone column.
- Rule: ALWAYS put flex sizes for side-by-side layouts behind the same breakpoint as the row (e.g. min-[1100px]:flex-[3_1_0]).
- Check: Screenshot the page at 360 px and confirm every section has height.

### OH-014 · 2026-11-26 · Sign-in links · [login]
- What happened: One-time sign-in links said "expired or already used" in Chrome.
- Root cause: The link signed in on a plain visit (GET); Chrome and chat apps load links in advance, which used up the link first.
- Rule: NEVER use up a one-time token on a GET; show a page with a Continue button and sign in on the POST.
- Check: Open the link twice with a plain request, then tap Continue: it must still sign in.

## Cross-project lessons (Office Hub + Sunny Foods + Sunny Foods Recipes, reviewed 2026-12-01 and 2026-12-17)

Patterns found by reading the office apps' lessons, commits and build chats together. The same text is in every office app's LESSONS.md. IDs: X-xxx.

### X-001 · 2026-12-01 · Both apps · [deploy]
- What happened: Both live sites answer "402 Payment required – DEPLOYMENT_DISABLED" (Office Hub since about 30 Nov). It was found by chance while testing Office Hub 1.0.6.
- Root cause: Both apps share one Vercel team (icharge1), so one account block stops both, and nothing watches the live sites. The block's exact cause is not known yet; the move to Vercel Pro was due 1 Dec (Sunny 02-BUILD-STATUS.md).
- Rule: ALWAYS confirm the paid plans, billing and usage limits (Vercel, Supabase) before go-live, and ALWAYS give every live app an outside uptime check that alerts Earvin.
- Check: Each live address answers 200; turning a test address off makes the alert fire.
- Cause confirmed 2026-12-07: Vercel account block, cleared when Vercel Pro and Supabase Pro were paid.
- Sunny Foods, 2026-12-07: done for the test address. /api/health plus .github/workflows/uptime.yml (every 15 minutes); switch it to the live address at go-live.

### X-002 · 2026-12-01 · Both apps · [testing]
- What happened: "Guards" were reported as added (openExact, clickTo in the browser test helper), but they are not in either repo. Only check-text-fits.mjs and check-json-params.mjs are saved.
- Root cause: The browser test helper was kept in the chat's scratch folder, which is lost when the chat or cloud machine ends.
- Rule: ALWAYS save every test helper and guard in the repo (e.g. scripts/e2e/) and run it from there; a guard that is not in git does not exist.
- Check: git grep finds the guard's name in the repo before the lesson says "Guard added".
- Sunny, 2026-12-07: the helper is now in the repo (scripts/e2e/lib.cjs: openExact, clickTo, clickSave, TEST-login guard). Secrets stay outside git (SF_E2E_DIR).

### X-003 · 2026-12-01 · Both apps · [testing] · REPEATED x8
- What happened: Browser tests judged the wrong thing 7 times (Sunny L-012, L-013 ×2, OH-007 repeat; Office L-007, L-015, L-018).
- Root cause: Each app wrote its own test code from scratch: English button text, fixed pauses, "network idle", no address check, real accounts.
- Rule: ALWAYS build the shared browser test helper in Phase 1 (open exact address, click-and-wait for address, wait for the app's own element, no English text, TEST- accounts only, save results as it goes) and copy it to every new app.
- Check: The helper stops the test when the address or account is wrong.
- Repeat 8, 2026-12-15 (Sunny L-033): a "cannot be changed" check asked the wrong element. Guard: formLocked() in scripts/e2e/lib.cjs.

### X-004 · 2026-12-01 · Both apps · [login] · REPEATED x5
- What happened: Login broke on real devices 5 times (Office L-004 app cookies, L-006 fingerprint, L-014 chat-preview links; Sunny L-014 boss's phone and Internet Explorer; OH-004 risk in Sunny's APKs).
- Root cause: Login was tested only in a desktop test browser.
- Rule: ALWAYS test login in Phase 1, and again before go-live, on: a real Android phone browser, the Android app (close and reopen), a link opened from chat/email, and the boss's own device and browser.
- Check: The login checklist in the build status file is ticked for each of the four.

### X-005 · 2026-12-01 · Both apps · [testing]
- What happened: Test accounts were missing or wrong: no test Leader, so a real account was used (Office L-018); test logins made in the wrong order (Sunny L-007); test rows broke table rules (Office L-017).
- Root cause: Test accounts and test data were added late, one role at a time.
- Rule: ALWAYS seed a TEST- account for every role (boss/Leader included) in Phase 1, and run database tests in a transaction that is rolled back.
- Check: The seed script lists one TEST- login per role in the spec.

### X-006 · 2026-12-01 · Both apps · [other]
- What happened: Scripts rewrote whole files: a migration builder read its own output (Office L-016); adding 2 texts rewrote 4 message files (Sunny L-016).
- Root cause: Scripts loaded and wrote files back whole instead of changing only the new lines.
- Rule: NEVER let a script rewrite a whole file the project keeps; change only the needed lines and read git diff before saving or applying.
- Check: git diff --stat shows only the intended lines.
- Repeat 2026-12-18 (Sunny 0.13.0): adding 50 texts, my script loaded messages/en/inventory.json and wrote it back whole (131 lines changed instead of added). Seen in git diff --stat before anything else ran; undone with git checkout. Stricter rule: NEVER load and write back a whole message file; ALWAYS add text keys with scripts/add-message-keys.py (refuses a key that is there, checks every old and new value). Guard added (in the repo): scripts/add-message-keys.py. Top Rule added. REPEATED x2.
- Repeat 2026-12-18 (Sunny 0.13.2 and 0.13.3): a script added the What's new notes by inserting lines into each changelog.md (no re-formatting). git diff --stat showed only the new lines, as the rule's check asks; nothing was harmed. To keep the rule plain: ALWAYS add a What's new note or a notes section with the Edit tool (exact lines), and read git diff --stat after any script that writes a kept file.

### X-007 · 2026-12-01 · Both apps · [server]
- What happened: Saves failed with no error until the first full click-through (Sunny L-017, days after the screens were built); cron calls were blocked by the login gate after go-live (Office L-001).
- Root cause: Database tests and screens were checked separately; no one clicked every save end to end when each phase finished.
- Rule: ALWAYS end each phase with a browser click-through of every save on its screens and read the saved row back, before starting the next phase.
- Check: The build status file lists each phase's click-through as done, with date.

### X-008 · 2026-12-01 · Both apps · [other]
- What happened: The Office Hub build chat has run since 25 Nov; each new message re-reads about 286,000 tokens of history, making every step slower and costlier.
- Root cause: One chat was used for every release instead of one chat per task.
- Rule: ALWAYS start a new chat for each release or feature (named with the folder number), and keep the build status file current so the new chat resumes cleanly.
- Check: A new chat can say what is next by reading only the build status file and LESSONS.md.

### X-009 · 2026-12-08 · All apps · [other] · REPEATED
- What happened: Earvin had to say again "I am not a programmer, everything should be step by step". The Game Night chats asked for the same OK 2–3 times and gave one-sentence tablet checks full of code words (old archive #150 repeated).
- Root cause: Replies were written like notes for a developer, and past answers were not looked up before asking.
- Rule: ALWAYS look for the answer first (this chat, the build status file, LESSONS.md, memory) and ask each question once; ALWAYS write every action for Earvin as numbered steps with the exact link or menu path and what success looks like; NEVER use code words in messages to him.
- Check: Before sending, every message that asks him to act has numbered steps, a link or path, and a "you should see" line. Guard: Top Rule.
- Repeat 2026-12-18 (Sunny 0.12.0): the same three follow-up questions about custom packaging were asked twice (the first answers were in the chat). ALWAYS search the chat for the answer before asking a question again.

### X-010 · 2026-12-17 · All apps · [testing] · REPEATED x14 (Office Hub L-017 x9, Sunny L-027 x5)
- What happened: Look-ups, test rows and screen tests failed again and again on a table, column, setting or page hook typed from memory (Office Hub L-017, L-048; Sunny L-027, L-038, L-047). Nothing wrong reached the live data, but each cost a try and test-window time.
- Root cause: "List the columns first" was a rule to remember, and it was skipped "to save a step".
- Rule: NEVER type a table, column, setting, button name or page hook from memory; ALWAYS list it first in a command of its own and read the answer, and let a guard refuse a query on a table not listed yet.
- Check: Office Hub `scripts/db-read.sh` (sends nothing until the columns were listed); Sunny `scripts/try-sql.sh` (must end "TRY-SQL OK"). Recipes: no such guard yet; copy one before its next database change.

### X-011 · 2026-12-17 · All apps · [testing] · REPEATED x17 (Office Hub L-052 x4, L-053 x4, L-041 x2; Sunny L-040 x3, L-047 x4; Recipes L-014, L-019)
- What happened: Tests failed on a working app because they leaned on another test, the time of day, real people's data, or another test signed in to the same account at the same moment.
- Root cause: Expected numbers were typed as fixed values, counted by time or by whole-table totals, and tests were run side by side to save time.
- Rule: ALWAYS work an expected number out inside the test and count the same rows before and after by id; ALWAYS run tests that share an account or data one after the other; NEVER count by "the last N minutes" or a whole-table total.
- Check: Office Hub `standing()` / `sinceThen()` and `scripts/e2e/one-at-a-time.mjs`; Sunny `scripts/e2e/run-all.sh` and lint rule 10 of `check-app-guards.mjs`; Recipes `scripts/check-tests.mjs`.

### X-012 · 2026-12-17 · All apps · [testing] · repeat of the imported rule "watch a new test fail on the old code" [#129–#134]
- What happened: Checks passed that could never fail: "five presses, one send" passed on the old version too (Office Hub L-044), a list was compared with itself (Sunny L-033 note), "3 or more" was already 18 (Sunny L-047), a check used a value left by an earlier check (Office Hub L-039).
- Root cause: New checks were trusted without one run against the old or broken code.
- Rule: ALWAYS run every new check once on the old version (or with the fault put back) and see that line FAIL; ALWAYS ask of each line "which wrong result makes this fail?".
- Check: Office Hub `bash scripts/e2e/old-version.sh start`. Sunny and Recipes: no script yet; break the thing once by hand and write the FAIL line in the build notes.

### X-013 · 2026-12-17 · All apps · [server] · imported rules with no guard came true
- What happened: Two rules imported on day one happened anyway: a case note was saved three times by fast taps (Office Hub L-056: none of 106 saving forms stopped a second press), and a refused save emptied the form (Sunny L-037: 23 forms).
- Root cause: An imported rule with no guard and no test is only a wish; nobody checked the existing forms against it.
- Rule: ALWAYS turn an imported rule into a guard or a test when an app starts to use it, and check every existing place, not only the new ones.
- Check: Office Hub `bash scripts/check-changes.sh` stops a saving form that is not a `SaveForm`; `save-once.mjs` presses five times. Sunny (verified 2026-12-17, 0.11.1, L-054): `scripts/check-double-tap.mjs` in `npm run lint` checks all 166 places that save; `clickSave()` in `scripts/e2e/lib.cjs` is a real double tap; t53. The unique key per save is built there since 2026-12-18 (0.11.2, L-055): `scripts/check-save-key.mjs` in `npm run lint` (122 saves, each sent with its key), t54, gap G15 closed. Recipes: not checked yet.

### X-014 · 2026-12-17 · All apps · [ui] · REPEATED x6 (Sunny L-051 x3, L-044, L-048; Office Hub L-055)
- What happened: A change reached only the places I remembered: the pack weight was still missing in 17 places after two releases (Sunny L-051); notifications and tab titles stayed English in Chinese (Sunny L-044, L-048); a form showed a choice the save then dropped (Office Hub L-055).
- Root cause: The places were remembered, not listed; texts made by the database and tab titles were never opened in the second language; forms were tried only with the default choice.
- Rule: ALWAYS search the code AND the database functions for every place a thing is shown before changing it, write that list in the build notes, and open each place in every app language; NEVER let the database write words a person reads; ALWAYS try a form once with a non-default choice and read the saved row.
- Check: Sunny `scripts/check-product-weight.mjs`, `check-notify-texts.mjs`, `check-error-texts.mjs`, t37; Office Hub `scripts/db-tests/task-business.sql`. Office Hub and Recipes: not checked yet whether texts made by the database follow the reader's language.

### X-015 · 2026-12-17 · All apps · [deploy] · REPEATED x8 (Office Hub L-027 x2, L-029, L-042; Sunny L-022, L-024, L-045, L-052)
- What happened: A database change went live 1.5 hours before its pages (Office Hub L-027, L-043); waits for the live site gave up while it was ready (Sunny L-024, Office Hub L-042); a scheduled job was called "on" with no live deployment (Sunny L-022); a live connection failed 67 times a day and nobody saw it (Sunny L-052).
- Root cause: Release steps were done when each was ready, not as one step; live checks were built on a guess about what the site answers; nobody read the error logs after a release.
- Rule: ALWAYS apply a database change and publish its pages back to back; ALWAYS check the live site through the Vercel connection or a wait that knows the pushed commit; ALWAYS read the database and server error logs after each release.
- Check: Office Hub `scripts/db-apply.sh`; Sunny `scripts/wait-live.sh`; each release's build notes say "error logs read after release: nothing new".

### X-016 · 2026-12-17 · All apps · [login] · REPEATED (see X-004; Office Hub L-022, L-023, L-049; Sunny L-036, L-043)
- What happened: Outside systems and real phones answered differently from the tests: Microsoft got the Secret ID instead of the secret's Value, then silently used the wrong one of two accounts (Office Hub L-023, L-049); a phone's first, rough location was saved (Sunny L-036); a one-time password copied by hand lost a character (Sunny L-043).
- Root cause: Each was tried with one perfect test answer and one account only.
- Rule: ALWAYS do one real try with the real outside system and read its log before saying it works; ALWAYS test the answers a real phone gives (rough first, exact later, none) and a device with two accounts; ALWAYS make passwords people copy easy to read (no look-alike letters, no symbols).
- Check: Office Hub `scripts/check-microsoft.sh`; Sunny t27 part F and t33.

### X-017 · 2026-12-17 · All apps · [security] · REPEATED x4 (Office Hub L-024, L-026, L-030, L-041)
- What happened: A real teammate used a lent test account for two weeks; a test account stayed on 61 minutes past the approved 10; a switch-on typed by hand did not let the test sign in; two tests used one account at once.
- Root cause: Test accounts on the live app had no end time and were switched by hand.
- Rule: NEVER lend a TEST- account to a real person; ALWAYS switch it with the app's own steps, switch it off at the approved time, and give one account to one test at a time.
- Check: Office Hub `scripts/test-account.sh`, `scripts/check-test-accounts.sh`, `scripts/e2e/one-at-a-time.mjs`. Sunny tests on a local copy. Recipes tests on the live site: copy these guards before its next live test.

### X-018 · 2026-12-17 · All apps · [database] · REPEATED x5 (Sunny L-053, L-041; Office Hub L-037; Recipes L-011, L-017)
- What happened: The "zero", "empty" and "refused" cases broke: an order of ₱0 stopped with "division by zero" (Sunny L-053); a settings page could not be saved with an optional box empty (Sunny L-041); refused or test rows used up real numbers (Office Hub L-037, Recipes L-011); a number reader crashed on whole numbers (Recipes L-017).
- Root cause: Saves and calculations were tested with normal values only.
- Rule: ALWAYS test every save and money calculation once with 0, empty, refused and the largest value; ALWAYS make a division safe in itself (nullif(x, 0)); ALWAYS finish every check before taking the next number.
- Check: Sunny `bash supabase/tests/smoke.sh` ("order of zero OK"); Office Hub "real numbers used up: issues=0 cases=0"; Recipes database test "ING-004".

## Archive

### OH-003 · 2026-11-26 · Phone UI · [ui]
- What happened: React error #418 (hydration) on a profile page.
- Root cause: Read navigator (browser-only) while rendering, so the server and the phone rendered different text.
- Rule: NEVER read window/navigator during render; read them in useEffect and keep the result in state.
- Check: Open the page and confirm no page errors in the browser console.
- Archived 2026-12-07: covered by Sunny L-015 (read browser-only values with useSyncExternalStore, never during render).

### OH-007 · 2026-11-26 · Testing · [testing] · REPEATED x2
- What happened: A browser test failed although the app was right.
- Root cause: [role="alert"] also matches Next.js's empty route announcer, and fixed pauses raced the server.
- Rule: ALWAYS wait for the RESULT itself (the new address after a click, the app's own message element p[role="alert"]), NEVER a fixed pause or "network idle".
- Check: Run the test twice; both runs must pass.
- Repeat (Sunny, 2026-12-01, download page test): clicked Settings > Android apps, waited for "network idle" and checked the address before the page switched; the app was fine (proved with a debug run: it navigates in ~1 s). Guard added: clickTo(page, link, "/path") in the browser test helper clicks and waits for that exact address, and stops the test if it never arrives.
- Archived 2026-12-07: covered by the Top Rule "wait for the result itself" and X-003; the clickTo guard is in scripts/e2e/lib.cjs.

### L-004 · 2026-11-26 · Phase 17 · [deploy]
- What happened: First Vercel build failed: Hobby plan allows only daily cron jobs.
- Root cause: Added a */5 cron without checking the Vercel plan limits.
- Rule: ALWAYS keep vercel.json crons to once a day or less while on Vercel Hobby.
- Check: Deployment state READY after push.
- Archived 2026-12-07: no longer applies. Vercel Pro was paid on 7 Dec, so crons more often than daily are allowed (the 5-minute push job is back in vercel.json). Still true: scheduled jobs run only on a production deployment (L-022).

### L-009 · 2026-11-26 · Process · [spec]
- What happened: I edited 01-SPEC.md for build notes (v2.2, v2.3) without being asked.
- Root cause: The LESSONS-SPEC rule (spec edits only when asked or to fix a wrong fact) did not exist yet.
- Rule: NEVER edit 01-SPEC.md unless Earvin asks or a fact in it is wrong; put build notes in 02-BUILD-STATUS.md.
- Check: git diff shows no 01-SPEC.md change unless asked.
- Archived 2026-11-27: merged into Top Rule 4 (same rule).

### L-012 · 2026-11-26 · Account screens test · [testing]
- What happened: My browser test could not find the "Save" button and stopped.
- Root cause: The test owner's language had been switched to Chinese; the test looked for English words.
- Rule: ALWAYS find buttons and fields in browser tests by form position, name or class, never by English text (users switch languages).
- Check: The test passes whatever language the test login uses.
- Archived 2026-12-15: covered by X-003 (the shared test helper finds elements without English text).

### L-020 · 2026-12-07 · Login check · [testing]
- What happened: My login test said the "employee" test login failed; the app was right (it showed "This account cannot use this app").
- Root cause: I guessed from the role's name that it is a staff role; app.roles says employee = "Employee buyer" = customer app.
- Rule: ALWAYS read a role's app (app.roles.area) before writing a test for it, NEVER guess it from the role name.
- Check: scripts/e2e/t21_logins.cjs passes for all 10 test logins.
- Archived 2026-12-15: covered by the Top Rule "NEVER assume" (look it up in the code or database first), which lists it.

### L-023 · 2026-12-07 · Waiting for a deploy · [other]
- What happened: A background "wait for the Vercel build" loop ran until it was stopped by its time limit and reported nothing.
- Root cause: The loop asked an address that refused the request every time, and it had no maximum number of tries.
- Rule: ALWAYS give a wait loop a maximum number of tries and make it print the last answer when it gives up.
- Check: The wait loop ends by itself with "live" or "NOT live after N tries".
- Archived 2026-12-15: covered by L-024 and its guard scripts/wait-live.sh (bounded wait that prints the last answer).

### L-007 · 2026-11-26 · Phase 17 · [database]
- What happened: Creating the test logins failed once (agent row pointed to a profile not yet created).
- Root cause: Inserted rows in the wrong order for the foreign keys.
- Rule: ALWAYS insert parent rows first (profiles before agents.profile_id), or set the link with an update afterwards.
- Check: The query returns all 9 test profiles.
- Archived 2026-12-15: covered by X-005 and the saved seed (scripts/e2e/local/seed.sql makes the test logins in the right order; start.sh stops with "test logins did not load").

### L-016 · 2026-12-01 · Translations · [language]
- What happened: Adding 2 Settings texts rewrote every line of the 4 settings.json files (caught in git diff before saving).
- Root cause: Loaded each file and wrote it back whole with json.dump, which changes the file's layout.
- Rule: NEVER rewrite a whole message file to add keys; insert only the new lines.
- Check: git diff --stat messages/ shows only the added lines.
- Archived 2026-12-15: covered by X-006 (never let a script rewrite a whole file; it lists this case).
### L-003 · 2026-11-25 · Phase 1 · [ui]
- What happened: First build failed: "Cannot apply unknown utility class btn".
- Root cause: Tailwind v4 needs @utility for custom classes used inside @apply (v3 habit).
- Rule: ALWAYS define shared CSS classes with @utility in globals.css (Tailwind v4).
- Check: npm run build passes.
- Archived 2026-12-15: caught automatically (npm run build fails on it).
### L-015 · 2026-12-01 · Download page · [ui]
- What happened: Lint failed ("Avoid calling setState() directly within an effect") in the new "Get the Android app" link.
- Root cause: Read a browser-only value (inside the Android app or not) with useEffect + setState.
- Rule: ALWAYS read browser-only values with useSyncExternalStore (server value = false), NEVER setState directly inside useEffect.
- Check: npm run lint passes.
- Archived 2026-12-15: caught automatically (npm run lint fails on it).
### L-006 · 2026-11-26 · Phase 17 · [other]
- What happened: The health-check route was never created, but I reported it as added.
- Root cause: A long `a && b && c; d` command stopped at a failed step (local DB down) and later steps ran anyway.
- Rule: NEVER chain unrelated steps with &&/; in one command; ALWAYS confirm a new file exists (git status) before saying it is done.
- Check: git status shows the file; the route answers on the test address.
- Archived 2026-12-15: covered by L-030 and its Top Rule (a script checks every file and program before its next step).
### L-008 · 2026-11-26 · D7 APK · [deploy]
- What happened: The APK build failed twice on GitHub and the error could not be read from this session.
- Root cause: Used an extra setup action (setup-android) that GitHub's runner did not need; no failure report was built in.
- Rule: ALWAYS give CI jobs a step that reports the failing step as an error note; ALWAYS use the runner's preinstalled Android SDK.
- Check: Check runs for the commit show success, and the Releases page lists 3 APKs.
- Archived 2026-12-15: done; the APK build has its failure-report step and uses the runner's Android SDK (.github/workflows).
### L-019 · 2026-12-03 · Driver details · [testing]
- What happened: The new smoke test stopped at its clean-up step ("Hard delete is blocked on deliveries").
- Root cause: Business tables block real deletes (Trash rule); the test used DELETE.
- Rule: ALWAYS clean up test rows on business tables with deleted_at = now(), NEVER DELETE.
- Check: The full smoke run ends with "flow fixes OK".
- Archived 2026-12-15: caught automatically (the database refuses DELETE on business tables with a clear message).
### L-018 · 2026-12-03 · Driver details · [database]
- What happened: A staff driver picked again got the car and plate but no mobile; the new database test caught it.
- Root cause: The mobile was filled only from the driver's profile (empty), not from their last delivery like the car.
- Rule: ALWAYS fill every remembered field from the same fallbacks (form → profile → last record), and test a profile with empty fields.
- Check: smoke.sql "staff driver: car and plate from last delivery" asserts name, mobile, car and plate.
- Archived 2026-12-15: caught automatically (smoke.sql "staff driver: car and plate from last delivery").
### L-002 · 2026-11-25 · Phase 5 · [database]
- What happened: Every order WITHOUT a voucher was refused (found by a builder, not by me).
- Root cause: `q -> 'voucher' is not null` is true for a JSON null; the smoke test only tried orders WITH a voucher.
- Rule: ALWAYS use jsonb_typeof(x) = 'object' to test JSON values, and ALWAYS test the "nothing entered" case too.
- Check: smoke.sql has a no-voucher order (regression line at the bottom).
- Archived 2026-12-15: caught automatically (smoke.sql no-voucher regression line).
### L-017 · 2026-12-01 · Packing + staff orders · [server]
- What happened: A changed packed quantity was never saved (no error, the boss was never told), and staff New order / Edit order used the same broken code. Found by the first full click-through of short packing.
- Root cause: `${JSON.stringify(x)}::jsonb` with the postgres.js driver sends a JSON *string*, so the database read nothing from it. The SQL tests passed real JSON, so they could not see it; these screens had never been clicked through.
- Rule: ALWAYS pass objects to the database with tx.json(x), NEVER JSON.stringify(x)::jsonb; ALWAYS click each save through in the browser and read the saved row back.
- Check: npm run lint runs scripts/check-json-params.mjs (fails on the old code); browser test short-packs an order and checks the new total.
- Archived 2026-12-15: caught automatically (npm run lint runs scripts/check-json-params.mjs).
### L-034 · 2026-12-15 · HR part · [other]
- What happened: Writing the build notes took 3 tries: the first script stopped half-way (it expected the app version inside the lock file; it is not kept there), the second had a quoting error and did not run.
- Root cause: One long edit script typed straight into the command line, with an unchecked guess about a file in its first step.
- Rule: ALWAYS save a multi-file edit script to a file and syntax-check it before running, and ALWAYS look at the text a step will replace before writing the step.
- Check: git diff --stat shows every intended file changed once; the script file passes a syntax check first.
- Archived 2026-12-15: covered by X-006 and L-027 (look at the text a step replaces; read git diff).
### L-011 · 2026-11-26 · Sample data · [database]
- What happened: The sample-data script stopped on its first local run ("Cannot complete").
- Root cause: I assumed a delivered + fully paid order stays "Delivered"; the app completes it by itself.
- Rule: ALWAYS read the status rules (set_order_status / mark_delivered) before scripting order steps, and run the script on the local test database first.
- Check: The script runs with "Sample data loaded." locally before it touches the live database.
- Archived 2026-12-15: covered by L-039 (read the rules of every function a script calls, run it on a local copy first) and the Top Rule "NEVER assume".
### L-013 · 2026-11-26 · Logo + photos check · [testing] · REPEATED x2
- What happened: A browser check said "PASS customer catalog", but it was looking at the login page.
- Root cause: The customer login page changed (password moved to ?password=1); my test helper still used the old page and the check did not confirm the address.
- Rule: ALWAYS open the page under test by its exact address with openExact() (never "click the first matching link"), and confirm something only that page has before judging it.
- Check: Catalog check requires the /portal address and at least 8 loaded product photos.
- Repeat 2026-11-27 (staff access test): clicked the first customer link, landed on the wrong page (the check caught it). Guard added: openExact() in the browser test helper stops the test if the address differs.
- Archived 2026-12-15: covered by the Top Rule "open the page under test by its exact address" and its guard openExact() in scripts/e2e/lib.cjs.
### L-005 · 2026-11-26 · Phase 17 · [env]
- What happened: App could not reach the database ("tenant/user not found").
- Root cause: Guessed the pooler address (aws-1) instead of checking it.
- Rule: NEVER guess connection addresses; for this project the pooler is aws-0-ap-southeast-1.pooler.supabase.com:6543.
- Check: Vercel build log shows "DB check: OK" (scripts/check-db.mjs).
- Archived 2026-12-16: caught automatically (scripts/check-db.mjs stops the Vercel build when the database cannot be reached).
### L-029 · 2026-12-15 · HR part · [testing] · REPEATED x7 (Top Rule "NEVER assume")
- What happened: The first run of the HR database tests stopped at their own set-up ("Only the Owner can give or remove the HR role"). The app rule was right.
- Root cause: I assumed "reset role" also logs the test user out; the test user of the block before was still set, so the set-up ran as office staff.
- Rule: ALWAYS clear the test user (request.jwt.claims = '') before set-up rows in a database test, and check auth.uid() is null first.
- Check: The HR block in smoke.sql starts with that check and stops with a clear message.
- Guard added 2026-12-15: assert auth.uid() is null at the top of the HR test block (in the repo).
- Archived 2026-12-16: caught automatically (the HR block in smoke.sql starts with the check that no test user is set).
### L-038 · 2026-12-15 · Agent adds customers · [testing] · REPEATED x12 (Top Rule "NEVER assume")
- What happened: The new database test stopped at its set-up ("Not allowed."): I let the office login add stock, but only the boss may.
- Root cause: I wrote the set-up from memory instead of reading the function's permission check (stock_in needs inventory level 2).
- Rule: ALWAYS read the permission line of every function a test calls, and copy the set-up from an existing test block that already passes.
- Check: smoke.sql ends with "agent customers OK" on a fresh local copy.
- Archived 2026-12-16: covered by L-039 (read the rules of every function a script calls) and the Top Rule "NEVER assume".
### L-026 · 2026-12-15 · Go-live clean-up · [database]
- What happened: The sample-data loader no longer ran ("Add the driver's name, mobile and plate number before sending out"); found when the clean-up test needed it.
- Root cause: The driver rule (migration 0025, 3 Dec) changed how an order is sent out; the loader also sends orders out, was not updated, and nothing ever ran it again.
- Rule: ALWAYS search supabase/sample and supabase/tests for every caller of a database function when its rules change, and run them.
- Check: supabase/tests/remove_test_data_check.sh runs the loader on a local copy and ends with "CLEAN-UP CHECK OK".
- Archived 2026-12-16: covered by L-039 (read the rules of every function a script calls, run it on a local copy set up like the real system) and its guard sample_agent_demo_check.sh.
### L-050 · 2026-12-16 · English word for role · [language]
- What happened: The full test run failed at t37 (Chinese check): my Chinese "What's new" note for 0.9.4 quoted the English tab name "Access levels". The app was right.
- Root cause: I quoted English screen words inside a Chinese text to explain an English-only change, and forgot that t37 also reads the What's new page.
- Rule: NEVER quote English screen words inside a Chinese text; describe them in Chinese (e.g. "英文界面也改名").
- Check: t37 ends with "No English left" (it caught this; guard already in place).
- Archived 2026-12-17: caught automatically (t37 reads every page and the What's new notes in Chinese and fails on an English word; scripts/e2e/run-all.sh runs it on every release).
### L-045 · 2026-12-15 · Deploy check · [testing]
- What happened: The check that v0.8.3 was live got Vercel's "Security Checkpoint" page twice; the deploy itself was READY.
- Root cause: The Vercel key file on this computer was lost, and the local test start-up (start.sh) quietly put the placeholder "local" in the same file, which the live checks then sent.
- Rule: NEVER let a local placeholder stand in for a live key; ALWAYS make the live checks refuse it with a clear message, and confirm a deploy in Vercel when the page cannot be opened.
- Check: wait-live.sh and scripts/e2e/lib.cjs stop with "holds the local placeholder" (guard in the repo).
- Archived 2026-12-17: caught automatically (wait-live.sh and scripts/e2e/lib.cjs stop with "holds the local placeholder" before a live check is sent).
