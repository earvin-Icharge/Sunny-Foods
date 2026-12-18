# 02 — Build status

Last updated: 2026-12-18 · build v0.13.4 · branch `build/v1`

**Platforms:** web browser (phone and computer) + 3 Android apps (Staff, Order, Agent; installed from the app's own download page). iPhone users: web browser. Store apps (Google Play / App Store) are Phase 18, not built.

**Android apps, 2026-12-15:** Earvin asked to build them. Build started; it stopped at "Signing key" with "Missing setting ANDROID_KEY_PASSWORD" (nothing signed, no key made). Waiting for: (1) Earvin adds that GitHub secret; (2) the DNS records, because the apps open app. / order. / agent.sunnyfoods.com.ph. Updates: the apps show the live website, so screen changes arrive by themselves; only icon, name, permission or address changes need a new APK.

**Go-live clean-up, done 2026-12-15 (asked by Earvin: "remove test data"):** all sample and test data and all test logins are removed from the real database. Left: 12 products (names, photos, VAT choice, packaging; prices and low-stock levels back to 0), categories, price tiers, settings, roles and access rules, 3 real Owner accounts, the list of allowed outside boss addresses. Order numbers start again at 00001. How: `supabase/sample/remove_sample_data.sql` (step 1) then `supabase/sample/remove_test_logins.sql` (step 2); both refuse to run without a real Owner or when a real person has made business rows. Proved first on local copies with `supabase/tests/remove_test_data_check.sh` (result equals a clean database; first real order gets ...-00001; fails when the script is broken on purpose). Between the two steps all 36 staff screens were opened on the empty app at 360 px (`scripts/e2e/t24_empty_app.cjs`): no errors, no SAMPLE strip. Read back after step 2: only the kept tables hold rows; 3 logins, 0 test logins. **Backup:** a full copy of every table from before the clean-up is in the database schema `backup_20261215` (not reachable from the app). Drop it once go-live is confirmed. **Browser tests now have no logins.** To test again, make test logins on a separate copy of the database, never on the live one. Still needed before real orders: real prices (Products screen), opening stock, VAT answers.

## Summary
| Item | Status |
|---|---|
| Phases 1–17 (all app features) | **Built**. Code checks pass, full production build passes (112 routes). |
| Android APKs (D7) | **1.0 ready to build (2026-12-01)**: permanent signing key, new sun icons (STAFF/ORDER/AGENT band), version in the file name. Downloaded from the app itself: `/staff/download` (all 3), `/portal/download`, `/agent/download` — linked on every login page and Settings → Android apps. GitHub builds them once the secret `ANDROID_KEY_PASSWORD` is added (mobile/apk/README.md). They open app./order./agent.sunnyfoods.com.ph, so they work once those addresses are connected (DNS). |
| Phase 18 (store app) | **Scaffold only** in `/mobile` — needs Apple/Google accounts (D6) and Firebase for phone push. |
| Database logic | Checked on a local test database (`supabase/tests/smoke.sql`). |
| Supabase project "Sunny Foods" (Singapore) | All 15 database files loaded; security check clean; Supabase Cron jobs running. |
| Vercel project `sunny-foods` | Live test address `sunny-foods-git-build-v1-icharge1.vercel.app` (Vercel login protected). Database + secret key connected. |
| Screens in a browser / real logins | Owner login checked in a real browser. Full acceptance checks (spec 13) next. |
| Test logins | **Removed 2026-12-15** (go-live clean-up, see the top of this file). |
| Sample data | **Removed 2026-12-15** (go-live clean-up, see the top of this file). The old loader `supabase/sample/sample_data.sql` is for local copies only. |
| Staff access (2026-11-27) | Office + Warehouse: inventory and packing work; can view orders, customers and deliveries; no vouchers, agents or money stats. Staff Home = orders to pack + stock alerts. The boss keeps the full overview (Admin role removed 2026-12-16). Migration 0020; changeable in Master Control. |
| Supported browsers | Chrome, Edge, Safari, Firefox (recent versions), on phone and computer. Internet Explorer gets a "please use Chrome or Edge" page with an Open-in-Edge button. |
| Languages | English, 简体中文, 繁體中文, Tagalog — all screens. |
| Sign-up & login (D1, changed 2026-11-26) | **Built**. Customers: Google, Facebook, mobile (SMS code), email (code), or old password login; business details once (`/portal/welcome`). Staff/agents: sign up with email + 6-digit code, locked until approved on **Sign-up requests** (`/staff/signup-requests`). Browser-tested on the test address (17/17): pending people blocked, boss approves, they log in. Google / Facebook / SMS / email codes need setup first — see G8. |

## Screens
| Area | Address | Screens |
|---|---|---|
| Staff | `app.sunnyfoods.com.ph` (`/staff`) | 53: home, orders, packing, deliveries, payments, customers, products, stock, prices, vouchers, agents & commissions, payouts, reports, Trash, delete requests, settings, users, Master Control, data requests, what's new |
| Customers | `order.sunnyfoods.com.ph` (`/portal`) | 14: sign-up, browse, shop, cart, checkout, my orders, receipt, my account, privacy |
| Agents | `agent.sunnyfoods.com.ph` (`/agent`) | 16: home tracker, my customers, orders, order for a customer, commissions, payouts, invite + QR, account |

## How the app is put together (plain words)
- **One app, three doors**: each subdomain only opens its own screens (the owner's "View as" preview is the only exception, read-only).
- **Database** (`supabase/migrations/`, run in number order): tables, security rules and every money calculation (prices, VAT, vouchers, commissions). Screens only show results.
- **Private data**: tables sit in a private database area (`app`) that the internet cannot reach. Only the app server reads it, as the logged-in person, so each person sees only what they are allowed to.
- **Screen text**: `messages/<language>/<section>.json`.

## Go-live plan (proposed 2026-11-27, target Mon 2026-12-07)
| # | Task | Owner | Due | Output |
|---|---|---|---|---|
| 1 | ~~Get email-sender records; one message for the website builder with all DNS records~~ **Done 2026-12-01** (see "DNS records" below) | Claude | Tue 1 Dec | Message ready to send |
| 2 | Send message; builder adds the records | Earvin → website builder | Wed 2 Dec | 3 addresses show "Valid" in Vercel |
| 3 | Paid plans: Vercel Pro (Hobby is non-commercial only) + Supabase Pro (daily backups, no pausing) | Earvin | Tue 1 Dec | Both on Pro |
| 4 | VAT answers (D4) | Earvin + accountant | Wed 2 Dec | 2 yes/no answers |
| 5 | Real price list, pack sizes, Yakiniku name | Boss | Wed 2 Dec | Price list (Excel or photo) |
| 6 | Privacy policy + terms check; record-keeping period | Earvin (lawyer, accountant) | Thu 3 Dec | OK or edits |
| 7 | Email sender + 6-digit email codes live; full acceptance test of every screen (spec 13) + fixes | Claude | Thu 3 Dec | Test report, all passed |
| 8 | Permanent APK signing key; app icons with the new logo; final APKs; downloads in the app | Claude | Thu 3 Dec | APKs that update without reinstalling. **2026-12-01:** icons ✓, download page ✓ (browser-tested 15/15), signing key + build wait for Earvin's GitHub secret |
| 9 | Switch to live: remove sample data + test logins, enter real prices, live on the real addresses, backups + alerts on | Claude (with Earvin's OK) | Fri 4 Dec | Clean live app |
| 10 | Opening stock count entered; real staff + agents sign up, boss approves | Boss + warehouse | Sat 5 Dec | Stock and accounts ready |
| 11 | Go live: first real orders | Boss + team | Mon 7 Dec | First orders in the app |

After go-live (not blocking): Google / Facebook / SMS login for customers (G8), store app (G5), phone push via Firebase.

### DNS records (for the website builder, Cloudflare zone of sunnyfoods.com.ph)
Every CNAME: Proxy status **DNS only** (grey cloud), TTL Auto. Do not change existing records.

| # | Type | Name | Content | Purpose |
|---|---|---|---|---|
| 1 | CNAME | app | a54a91ff610262a5.vercel-dns-017.com | Staff app (Vercel) |
| 2 | CNAME | order | a54a91ff610262a5.vercel-dns-017.com | Order app (Vercel) |
| 3 | CNAME | agent | a54a91ff610262a5.vercel-dns-017.com | Agent app (Vercel) |
| 4 | TXT | resend._domainkey | p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDv7PaBVacuMCkoML6SvS3b1sD6/ASXeNo4UfkskrmiX5Id3xG+YFCQz070Ib895RFsBukKU2BRMGck7H8kwiHHDrCQBcQbrkAUyL7aa+mQlim3PEUTnTxIZ+G5k1b6+tXwzvaXQnpYjGvGz32pl1YVtoxf9V7FLyoIi0m4vDlL8wIDAQAB | Email sender signature (Resend, Tokyo) |
| 5 | CNAME | rsend | rsend-apne1.forge.rmta.net | Email sending (Resend) |
| 6 | CNAME | send | send.forge.rmta.net | Email sending (Resend) |
| 7 | TXT | _dmarc | v=DMARC1; p=none; | Email trust — only if no _dmarc record exists |

Check after the builder is done: Vercel shows the 3 addresses as Valid; Resend shows the domain as Verified.

## Access locks (decided 2026-12-01; overview page: https://claude.ai/artifact/4PZ589V2yJtLgxGP7Uu2uV)
| Lock | Owner | Due | Output |
|---|---|---|---|
| Make GitHub private (downloads already moved into the app) | Earvin (1 click) | Thu 3 Dec | Code not public |
| 2-step login on GitHub, Vercel, Supabase, Resend | Earvin | Wed 2 Dec | Each asks for a phone code |
| Decide account owner (iCharge or Sunny Foods) + a backup owner | Earvin | Thu 3 Dec | 1 owner + 1 backup each |
| Ask the website developer who can change the DNS (in the DNS message, sent 2026-12-01) | Earvin | Thu 3 Dec | Written answer |
| ~~Remove test logins + sample data~~ **Done 2026-12-15** | Claude | Fri 4 Dec | Only real people log in |
| Protect Vercel test copies (real addresses stay open) | Claude | Mon 7 Dec | Test copies need a Vercel login |
| At go-live: set `APP_BASE` in `.github/workflows/android-apk.yml` to https://app.sunnyfoods.com.ph | Claude | Fri 4 Dec | New APKs publish to the live address |
| At go-live, and before putting a Vercel login on the test copies: set `LIVE_URL` and `TEST_URL` in `.github/workflows/uptime.yml` to https://app.sunnyfoods.com.ph (on `main` and `build/v1`) | Claude | Go-live | The uptime alert watches the live address; no false "HTTP 401" alarm |

## Process flow fixes (decided by Earvin with the boss, 2026-12-01 — migration 0022, v0.4.0)
| # | Rule now in the app | Where to change it | Checked |
|---|---|---|---|
| 1 | Short packing: bill, VAT, discount lines, commission and delivery receipt follow the PACKED quantity; boss and customer are told | — | Database test (exact numbers) + browser click-through on the test address |
| 2 | Order cut-off 12:00 noon (Manila). Before it: **same-day** delivery. From 12:00: earliest delivery = next day (boss, 2026-12-01; migration 0023). Customer and agent orders only; staff can still encode any date | Settings → General (cut-off time, days before delivery) | Database test (fixed clock) + browser |
| 3 | Warehouse (anyone who may pack) can hand over PICKUP orders; cash is recorded by the office | Master Control (packing right) | Database test + browser click-through (warehouse handed over a pickup, no cash field) |
| 4 | Reminder to the office when a new order is still not confirmed after 30 minutes (again every 12 hours) | Settings → General (minutes; 0 = off) | Database test; Supabase Cron runs every 10 minutes |
| 5 | "Pay first": bank transfer / GCash / Maya orders below an amount are packed only after payment is verified (Boss/Admin can override). **Amount = ₱5,000** (boss, 2026-12-01; migration 0023). Also blocks sending out and hand-over until paid, with no override (Earvin, 2026-12-01; migration 0024) | Settings → General ("Pay first below") | Database test + browser click-through (warehouse blocked, owner override) |
| 6 | New credit order from a customer with an overdue bill: flagged on the order + alert to the boss (not blocked) | — | Database test only — not yet clicked on screen |

Also fixed (found by the click-through, LESSONS L-017): staff **New order** and **Edit order** failed with "Customer not found", and changed packed quantities were silently dropped. All now pass in the browser.

Open questions / later:
| Item | Owner | Due | Output |
|---|---|---|---|
| Driver cash: who receives it, confirm in the app? (boss has no answer yet) | Boss | After go-live | Decision |
| Returns after delivery (replacement, refund or credit on next order — all OK) | Claude | After go-live | Return + refund record |
| Order emails to customers (confirmed, out for delivery, delivered) | Claude | Thu 3 Dec, with the email sender (step 7) | Emails sent |

## Boss requests, 2026-12-03 (migration 0025, v0.5.0)
| # | Now in the app | Where | Checked |
|---|---|---|---|
| 1 | VAT per product: the boss picks **With VAT (12%)** or **No VAT** right next to the price; the screen shows what the customer pays and the VAT in it. Product list shows "VAT" / "No VAT". New products start with their category's VAT choice. Whether typed prices include VAT is still the one switch in Settings → General (VAT question open) | Products → product | **Clicked through 2026-12-07** at 360 px on the test address (owner login): choice changes the preview, save read back from the database, then put back to With VAT (`scripts/e2e/t20_vat_driver.cjs` P, P2) |
| 2 | Driver and car on each delivery: office picks a staff driver (name, mobile, last car and plate filled in) or types a **hired driver** (Lalamove, Grab, hired truck). Saved: name, mobile, car, plate. **Cannot send out without name, mobile and plate.** Customer sees driver, tap-to-call mobile, car and plate once the order is sent out, also in the "sent out" message. Printed receipt shows the driver | Deliveries, order page, customer order page | Database tests (exact values, other customers see nothing). **Clicked through 2026-12-07** at 360 px (`t20_vat_driver.cjs` A, C0, S, C, R): send-out locked → hired driver saved (plate in capitals, row read back) → send-out works → customer sees nothing before, then name, tap-to-call mobile, car, plate + the "sent out" message → receipt and Deliveries list show the driver. Sample order SF-261126-00004 is now "Out for delivery" with a TEST driver |

## Boss rule, 2026-12-07 (migration 0026, v0.5.1): who may register with which email
| App | Who | Email allowed | Where it is checked |
|---|---|---|---|
| Staff app (`app.`) | Internal employees only | **@sunnyfoods.com.ph only** | Database (staff profiles + staff sign-up requests: new, email change, role change), staff sign-up screen, Settings → Users |
| Agent app (`agent.`) | Internal or external agents | Any email | — |
| Order app (`order.`) | Customers and employee buyers | Any email | — |

- The domain is named in one place per side: `app.staff_email_domain()` (database) and `NEXT_PUBLIC_ROOT_DOMAIN` (screens).
- Needs: every staff person (warehouse and drivers too) has a working @sunnyfoods.com.ph mailbox, because the sign-up code is emailed there.
- Checked 2026-12-07: database tests (exact message; look-alike domains, no email, role change; fail without the guards); browser at 360 px on the test address (`scripts/e2e/t22_staff_email.cjs`): staff sign-up and Settings → Users refuse an outside email and nothing is created (read back: 0 logins, 0 requests); agent sign-up has no such rule; all 10 test logins still pass.
- Small gap: the refusal on Settings → Users is in English only (like the other server messages); the hint under Email is in 4 languages.

### Addition, 2026-12-15 (migration 0027, v0.5.2): single outside addresses for the staff app
- Earvin asked for one boss with a sister-company mailbox to get boss (Owner) access. The 0026 rule stays; a short list (`app.staff_email_exceptions`) names single outside addresses that are also accepted. One row = one exact address; a whole outside domain cannot be listed.
- The list is data in the database, added by Claude on Earvin's request. No address is written in this repo. Bosses can read the list; nobody can change it from the app (no screen for it yet).
- One judge: the screens (staff sign-up, Settings → Users) now ask the database (`app.is_staff_email`) instead of repeating the rule in app code.
- Checked 2026-12-15: database tests (listed address accepted in any letter case; other addresses of the same domain refused; list refuses upper case and whole domains; off the list = refused again; office staff cannot read the list; test fails with the 0026 checker); cloud and local fingerprints match. Browser check: `scripts/e2e/t23_staff_listed_email.cjs`.
- Browser result 2026-12-15 (test address, 360 px, 7 of 7 pass): Settings → Users refuses an unlisted address of the outside domain; the listed test address gets an Owner account (row read back: Owner, must change password); that person logs in and is sent to "set a new password" first. The test account was then moved to Trash and its login blocked; the test address was taken off the list.
- 2 real addresses are on the list since 2026-12-15 (asked by Earvin; both for boss access). Its Owner account is made by Earvin in Settings → Users; **keep that account at go-live** when test logins are removed.
- Deploy waits: `/api/health` now also answers the deployed commit, and `scripts/wait-live.sh` waits for a deploy by its commit (lesson L-024).
- Lessons review done: 2026-12-15, 4 new lessons (L-024 and L-027 are repeats of the Top Rule "NEVER assume", guards in place; L-025 Android signing setting; L-026 sample loader not updated).
- Lessons review done: 2026-12-15 (HR part), 7 new lessons: L-028 shared trigger function, L-029 test user not cleared (repeat), L-030 start script said UP too early (repeat), L-031 uploads above 4.5 MB (repeat, cross-app), L-032 settings file points to a local address (repeat), L-033 test asked the wrong element (repeat of X-003, cross-app). L-034 notes script needed 3 tries. Guards for all repeats are in the repo. L-012 and L-023 archived as covered.

## HR part (asked by Earvin 2026-12-15; BUILT 2026-12-15, v0.6.0)

**Works on:** web browser (phone and computer) + the Android Staff app. Website only, the app updates by itself (no new APK).

**Asked:** "an HR portion same as iCharge": attendance, leaves, disciplinary records where HR can upload the signed copy, salary and government amounts of employees for easy monitoring. Only HR and the boss may open it. Built in the Sunny Foods build chat ("Just build it here", Earvin); the account is named "HR" for now.

**Decided by Earvin, 2026-12-15:**
| Question | Answer |
|---|---|
| Who may open the HR part | HR and the boss (Owner) only. Admin, office, warehouse and driver accounts: no. |
| Who enters attendance and leaves | HR enters everything. Employees see nothing in the app (no phone time-in, no selfie, no location check, no self-filed leave). |
| Which employees | All employees, including people with no login to the app. |
| Salary | Record only: HR types the amounts, the app keeps the history. No payroll computing, no payslips. |
| "Government subsidies" means | SSS, PhilHealth and Pag-IBIG contributions; withholding tax; government loans (SSS, Pag-IBIG); 13th month pay. |
| Where to build / name | In the build chat. The role and the account are called "HR" for the time being. |

**What was built:**
| # | Part | Where | What it does |
|---|---|---|---|
| 1 | Access | Role "HR" (Settings → Users) | The HR role opens the HR part only. Only the boss can give or remove the HR role or HR access; an Admin (also with Master Control) cannot, cannot preview ("View as") HR or the boss, and does not see HR lines in the history. |
| 2 | Employees | Staff app → HR | One record per employee, with or without an app login: name, position, status, date hired, last day, SSS / PhilHealth / Pag-IBIG / TIN numbers. |
| 3 | Attendance | HR → Attendance | One day at a time: time in, time out, note for every employee. Excel file per month. |
| 4 | Leaves | HR → Leaves | Type, dates, half day, reason. Service incentive leave: 5 days a year for Regular employees, not carried over (same as iCharge); the app refuses more and shows days used and left. Maternity, paternity, solo parent: no limit in the app. |
| 5 | Disciplinary records | HR → Disciplinary records | Incident report, notice to explain, verbal warning, written warning, decision. Signed copy (JPG, PNG or PDF, up to 10 MB) kept in private storage; opened only by HR and the boss, through a link that works for 60 seconds. |
| 6 | Salary | Employee page | Basic salary, per month or per day, allowances, start date; older amounts stay as history. A record only: nothing is computed, no payslip. |
| 7 | Government amounts | Employee page + HR → Salary & government | Per month: SSS, PhilHealth, Pag-IBIG (employee and company share), withholding tax; "Copy from last month". Government loans (amount, monthly payment, balance). 13th month pay per year. |
| 8 | Own record | Employee page | When the boss links an HR account to its own employee record, that person cannot change the record and cannot see its salary, government amounts or disciplinary records. |

**Files:** migration `0028_hr`; screens in `src/app/staff/(app)/hr/`; Excel route `src/app/api/hr/attendance`; texts `messages/*/hr.json` (4 languages).

**Checked (2026-12-15):**
- Database tests (`supabase/tests/smoke.sql`, HR block): every rule, and each rule broken on purpose is caught.
- Browser tests on a local test copy, never the live system (`scripts/e2e/local/start.sh`): `t25_hr.cjs` 85 checks (HR and boss do every save and each row is read back; admin, office, warehouse, driver, customer and not-logged-in are refused on every HR page, file and Excel; "View as" guard; 360 px screenshots looked at) and `t26_hr_account.cjs` (the boss makes the HR account; an Admin is not offered the HR role).
- Build, lint, type check, go-live clean-up check: pass.
- On the test address since 2026-12-15: migration 0028 is on the real database (same fingerprint as the tested copy, 260 parts), the screens are live (v0.6.0), and without a login the HR pages go to the login page and the signed copy and Excel answer "401". No HR account and no employee exist yet.
- NOT checked on the live system: no test logins exist there any more (removed 2026-12-15). First real check: Earvin makes the HR account and uploads one signed copy (steps given in the chat).

**Limits to know:**
- The own-record rule (row 8) works only after the boss links the HR account to that person's employee record.
- A removed HR line can be brought back only with "Undo" right after. It stays in the database (nothing is erased) but there is no "removed HR records" screen.
- The weekly backup file includes the HR tables. It can be reached only from the Supabase dashboard (account owners).
- A signed copy that is replaced stays in private storage (the old file is not erased).
- Attendance is typed by HR. Upload of a biometric or Excel file is not built (not asked yet).
- 01-SPEC.md has no HR section yet (the spec is edited only when Earvin asks).

## Boss in the agent and order apps + agent check-in with location (asked by Earvin 2026-12-15; BUILT 2026-12-15, v0.7.0, migration 0029)

**Works on:** web browser (phone and computer) + the Android Agent, Order and Staff apps. Website only, the apps update by themselves (no new APK; the Agent APK already asks for the location permission).

**Asked:** "agents app needs sign in feature with gps to track their location. boss login credentials should be able to access agent and customer app also."

**Earvin's answers (2026-12-15):** check in / check out button (not automatic, not per customer visit); the locations are seen by the boss and HR; the boss uses both apps for real (not look-only).

| # | What | How it works |
|---|---|---|
| 1 | Agent check in / check out | Agent app home page: one button. Each tap asks the phone for its location and saves time + place + how exact the phone said it was. One open check-in per agent per day; a second check-in is possible after checking out. Lines cannot be edited or removed by anyone. |
| 2 | Location refused or not found | Nothing is saved. The agent sees one of 4 clear messages (not allowed / not found / took too long / phone cannot do it). |
| 3 | Who sees the locations | The agent sees his own lines. The boss and HR see all: staff app → HR → Agent check-ins (one day for all agents, or tap a name for that agent's last 31 days; "Map" opens the place in Google Maps). Admin, office, warehouse, driver: refused (page, list, table and history lines). |
| 4 | Boss login in the agent app | The boss logs in at the agent app with the boss login. He chooses his own agent record once in the staff app: Agents → Add agent → tick "This agent is me", or on an agent record without a login → "Use my boss login for this agent". In the agent app he is that agent: own customers, orders, commission, check-in. |
| 5 | Boss login in the order app | Same idea: staff app → Customers → open the customer record → "Use my boss login for this customer". In the order app he orders as that customer. These are real orders. |
| 6 | Before a record is chosen | The agent / order app shows a page with the steps and a button to the staff app (not a blank or "locked" page). |
| 7 | Everyone else | Still kept to their own app (office at the agent login, customer at the agent login, agent at the order login: refused as before). The boss's read-only "View as" preview still works. |

**How it is built (plain words):** the server tells the database which app a request is for. Only for an Owner, and only inside the agent or order app, the database then answers "who am I" as his agent / customer record. It can only lower what he sees there; in the staff app nothing changes. One rule in the database, used by every access rule, so no screen had to be rewritten.

**Rules chosen by Claude (tell me if wrong):** a check-out closes today's check-in only (a check-in left open stays marked "No check-out"; it is not closed the next day). An agent record that has its own login cannot become the boss's record, and the boss's record cannot get a separate login. An employee account cannot be the boss's customer record.

**Checked 2026-12-15:** database tests (smoke.sql, new block for 0029; two rules broken on purpose were caught), browser test `scripts/e2e/t27_boss_apps_checkin.cjs` on the local copy: 56 checks pass (boss in both apps with real orders, check in/out read back from the database, location refused, HR and boss see the list, 4 staff roles and agents refused, View as saves nothing). HR tests still pass (t25: 85, t26: 7). 360 px screenshots looked at. Build, lint, types pass.

**Not checked (cannot be checked from here):** the location prompt on a real phone and inside the Android Agent app (no APK yet, lesson X-004); the first real check-in on the live system. Agent notifications do not reach the boss for his own agent record (they go to an agent's own login).

**Limits to know:** the app saves a location only when the agent taps the button; it cannot follow a phone in the background. On the test address (no subdomains) the agent and order apps tell the server which app they are from by the page address; on the live addresses the subdomain does that.

**On the test address since 2026-12-15:** migration 0029 is on the real database and v0.7.0 is live (health page answers the pushed commit). Checked as a visitor with `scripts/e2e/t28_visitor_pages.cjs`: 12 checks pass (the three login pages open and fit 360 px; `/agent`, `/portal`, `/staff`, `/staff/agents`, `/staff/hr/agent-checkins` send a visitor to the right login page; no page errors). The real database has 0 check-ins and 0 boss links until Earvin makes the first one.

**Fix 2026-12-15, v0.7.1 (reported by Earvin: "the check in was not able to capture my accurate location"):**
- What the real database showed: his one check-in was saved as "within 68 m", the very same reading for check in and check out. That is a Wi-Fi / network place, not a GPS one.
- Cause: the app saved the device's first location answer. A phone gives a rough place first and the exact GPS place some seconds later.
- Fix (agent home page, Check in / Check out): the app now keeps listening. An exact answer (25 m or better) is saved at once; otherwise it listens for 12 seconds and saves the most exact answer it heard. The button shows "Getting your location…" meanwhile. No text, rule or screen was changed; nothing changed in the database.
- Checked on the local copy: `t27_boss_apps_checkin.cjs` 60 checks pass. The 4 new ones (rough answer first, exact later: the exact place is saved; nothing saved while looking; only a rough answer: saved after 12 s) fail on the old code. HR tests still pass (t25: 85, t26: 7). Build, lint, types pass.
- Still true: a computer has no GPS, so a check-in from a computer stays approximate (the list shows "within … m"). Not checked on a real phone yet.
- Open question to Earvin (asked 2026-12-15): show the agent how exact the saved place was, with his own Map link, and mark approximate places in the HR list? Not built without his OK (it changes what users see).

**Real database compared with the tested copy (2026-12-15):** tables and columns, table rules, indexes, access rules and triggers are identical. All 21 database functions of migration 0029 are identical. 16 older functions (order placing, dashboard, price quote and others, from the first build) show a different fingerprint only because the copy on the real database was stored without its explanation lines (comments) and with different line spacing; with comments and spacing taken out, all 16 are identical. No rule differs. Tip for the next comparison: fingerprint functions with comments and spacing removed.

- Lessons review done: 2026-12-15 (boss apps + check-in), 1 new lesson: L-035 (a step for Earvin written without looking at the form's starting state; repeat of the Top Rule "NEVER assume", guard in t27). 1 repeat: L-021 x2 (a one-off picture script waited for an invisible field; guard `scripts/e2e/t28_visitor_pages.cjs`, new Top Rule).
- Adding agents by hand (asked by Earvin 2026-12-15): steps given in the chat. Checked on the local copy with `scripts/e2e/t29_add_agent_login.cjs`: 20 checks pass (form as it opens; no email = message and nothing saved; agent saved with a login; the agent logs in, sets a password, sees his home page and checks in; kept out of the staff app; same email twice refused with nothing half-made). Two old faults found: gaps G12 and G13. Not checked on the real system (no test logins there).
- Lessons review done: 2026-12-15 (add agent by hand), 1 new lesson: L-037. L-016 moved to Archive (50 active lessons).
- Lessons review done: 2026-12-15 (check-in location fix), 1 new lesson: L-036 (the first location answer was saved; repeat x11 of the Top Rule "NEVER assume", rule made stricter, guard: t27 part F). 1 repeat: L-030 x3 (kept build not made for the local copy; guard in start.sh). L-007 moved to Archive (50 active lessons).

## Agents add customers, live stock, forms keep typing (asked by Earvin 2026-12-15; BUILT 2026-12-15, v0.8.0, migration 0030)

**Platforms:** web browser (phone and computer) + the Android apps. Website only: the apps update by themselves (no new APK).

| Change | What it does |
|---|---|
| Agent adds customers | Agent app > My customers > "+ Add customer". Saved as **waiting for approval** and linked to that agent. The boss/office approves it in the staff app (payment terms, price list); then the agent can order for it. Earvin's answers: approval first; agent may later change **contact details only** (name, contact person, phone, email, address, as far as Master Control lets him see them). The agent is told when a customer is approved or not. |
| Agent ordering page | Shows **"Available now: N"** (stock minus what open orders hold) and the **regular price** on every product, and refreshes by itself every 30 seconds. The agent/broker Stock switch was moved from "Badge only" to "Exact quantity" (migration 0030). Customers still see only the badge. |
| "Ranking this month" | Removed from the agent Home (and its switch from Master Control). |
| G12 fixed | A refused save keeps what was typed, on all 23 forms. Guard: `scripts/check-app-guards.mjs` in `npm run lint`. |
| G13 fixed | A new login must set a new password before any page or save works (typing another address goes back to "set a new password"). The 2 boss logins still marked "must set a new password" will be asked once. |
| Old fault fixed (L-041) | Settings > General could not be saved while "Free delivery over" was empty. |
| Referral codes | An automatic agent code that is taken gets -2, -3; a typed code that is taken gives a clear message. |

- **Sample data for the agent app** (Earvin: "On the real system, my agent only"): loader `supabase/sample/sample_agent_demo.sql` (5 SAMPLE customers on the boss's own agent record, 4 approved + 1 waiting; 6 orders in every stage; 13 SAMPLE stock batches; sample prices only where the price was 0). The yellow SAMPLE DATA strip shows while it is loaded. **Must be removed before real work**: `supabase/sample/remove_sample_agent_demo.sql` (refuses if any real customer, order or batch exists). Both checked by `supabase/tests/sample_agent_demo_check.sh`. **Loaded on the real system 2026-12-15** (after v0.8.0 was live): 5 customers (4 approved, 1 waiting), 6 agent orders (new, confirmed, packing, out for delivery, 2 completed), 13 batches, 12 sample prices; read back the same day. The boss's own agent record has commission rate 0, so sample commission shows ₱0.
- Checks 2026-12-15: smoke.sql ("flow fixes OK", "agent customers OK"); sample check "AGENT SAMPLE CHECK OK"; browser tests on one local copy in order: t27 60, t25 85, t26 7, t29 24, t30 26, t31 14 (all PASS); build, lint, type check pass. Not checked: a real phone.
- Lessons review done: 2026-12-15 (v0.8.0), 6 new lessons: L-038 office stock-in assumed (repeat x12), L-039 boss used as driver in the sample script (repeat x13, guard), L-040 tests run alone / referral code clash, L-027 repeat (wrong table name), L-041 empty settings box could not be saved, L-042 test assumed forms are open (repeat x14). L-003, L-015, L-006, L-008, L-019 moved to Archive (50 active lessons).

## Agent logins, 2026-12-15 (v0.8.1–v0.8.2)

- Bong Aguilar: his own sign-up was never finished (the email code was never sent: email sending not set up, limit reached) and blocked adding him by hand ("already registered"). At Earvin's request the unfinished sign-up and its never-used login were removed (history kept); Earvin adds him by hand.
- Johanna Aquino: her one-time password was copied with one character missing. New: staff app > Agents > the agent > **New temporary password** (boss only, asks first, shown once, agent must set a new one). Temporary passwords for agents and staff are now "Sf-" + 10 easy-to-read letters/digits (lesson L-043). Browser test t33.
- G14 fixed in v0.8.1 (the app's own yes/no box). Lessons review: L-027 repeat 3, L-043 new; L-018 archived (50 active).

## Notifications in each language + HR left menu, 2026-12-15 (v0.8.3, migration 0031)
- Platforms: staff, agent and order apps on the web and in the Android app (website only, the app updates by itself).
- Asked by Earvin: "notification title is not in mandarin" (L-044) and "improve hr interface … choices on top can be relocated to left side".
- 0031: every notification also saves a text key and values; the bell and phone alerts build the words from messages/*/notify.json in the reader's language. The 39 notifications already on the real system were filled in (none left without a key).
- Applied to the real database 2026-12-15 after the fingerprint check (supabase/checks/function_fingerprints.sql: the real database keeps functions without comment lines, so comments are left out of the fingerprint). All 25 changed functions match the tested copy.
- Checks: smoke.sql "notify texts OK"; lint runs check-notify-texts.mjs; t34 (bell in Chinese, failed on the old code), t35 (HR left menu); all browser tests t25–t35 pass.
- Sample data removed from the real system 2026-12-15 (Earvin: "remove sample data"). Kept: the 4 real customers agent Pedro Armel Aguilar added that afternoon (all waiting for approval). Left: 0 orders, batches, stock, commissions, payments. The removal script now keeps real customers and also clears the sample "Low stock" alerts (L-046; guard sample_agent_demo_check.sh).
- Live checks refuse the local placeholder key (L-045). The Vercel test-address key on this computer is lost, so deploys are confirmed in Vercel's deployment list.
- Lessons review done: 2026-12-15 (v0.8.3), 3 new lessons: L-044 notifications in English (Cross-app), L-045 placeholder key, L-046 sample removal set-up; 1 repeat: L-030 x4 (guard in check-app-guards.mjs). L-002, L-017, L-034 moved to Archive (50 active lessons).
- Next: HR salary approval (HR sends, boss approves or sends back, locked, HR marks released; monthly and weekly per-day).

## HR salary approval + language fixes, 2026-12-15 (v0.9.0, migration 0032)
- Platforms: staff app on the web and in the Android app; language fixes in all three apps (website only, the app updates by itself).
- Asked by Earvin: "Once HR finish computing salary should notification to boss for confirmation before release of salary" (answers: HR sends the period, the app does not compute take-home pay; Approve or send back; locked + mark released; weekly for per-day staff; HR types the days) and "i choose mandarin but it is still in english. need to improve language."
- 0032: app.hr_pay_runs + app.hr_pay_lines (RLS on, read rules only; every change goes through security-definer functions). Monthly list = staff with a monthly salary + that month's government amounts; weekly list (Monday–Sunday) = per-day staff, rate × days typed by HR. Send → boss alert; boss Approve / Send back (note required) / Reopen; HR marks released with the pay date. Locked while sent or approved. Screens: Staff app → HR → Salary list.
- 0032 applied to the real database 2026-12-15 (only new tables and functions; the 7 older functions it uses had the same fingerprint as the tested copy). Read back: 2 tables with row security, 2 read rules, 12 functions, internal ones closed to users, 0 lists.
- Language: tab titles (84 pages, messages/*/titles.json), refused-save messages from the database translated by their English text (messages/<language>/errors/server.json, 266 texts; lint check check-error-texts.mjs), change-history labels (messages/*/fields.json; a data block such as the price calculation now shows "(details changed)" instead of cut-off computer text), "Back", the "Language" label, clock times, storage places, agent on/off choices. The "What's new" notes stay in English (question for Earvin). Kept as they are on purpose: brand, payment, government and company names, COD, SKU, SIL, NTE, Excel, "Data Privacy Act", the BIR receipt line.
- Checks: smoke.sql "salary approval OK"; t36 (salary flow, boss phone at 360 px); t37 (every page in Chinese, 136 English phrases before, none after); lint rule 5 in check-app-guards.mjs (fixed English titles, labels, "← Back").
- Lessons review done: 2026-12-15 (v0.9.0), 2 new lessons: L-047 fixed counts in the salary test (repeat x16 of "NEVER assume"; also t27), L-048 English left when Chinese is chosen (repeat of L-044, Top Rule, guards t37 + lint). 1 repeat: L-040 (tests run out of order). L-011 and L-013 moved to Archive (50 active lessons).

## "What's new" in every language, 2026-12-15 (v0.9.1)
- Platforms: staff app on the web and in the Android app (website only, the app updates by itself).
- Asked by Earvin: "yes, translate the What's new page too".
- English notes stay in /CHANGELOG.md (also read by /api/version for [critical]); translations in messages/<language>/changelog.md (zh-Hans written, zh-Hant from it with OpenCC s2twp and the app's own words, e.g. 總控台, 最新更新; tl written). The page shows the person's language.
- Guard: scripts/check-changelog-texts.mjs in npm run lint fails when a version in CHANGELOG.md is missing in a language, has a different number of points, or a point is the English text (proved: an added untranslated 0.9.1 failed it). So every new version needs its 3 translations.
- Checks: full run t25–t38 on one fresh copy, all passed; t37 now also checks this page (the English-only exception is gone); t38 checks the Chinese notes are shown and the English ones are not.
- Lessons review done: 2026-12-15 (v0.9.1), no new lessons.

## Roles clean-up + agent Products page, 2026-12-16 (v0.9.2, migration 0033)
- Platforms: all three apps on the web and in the Android apps (website only, the app updates by itself).
- Asked by Earvin: "1. Remove Admin role. 2. Agent needs to see product and stocks (this is important to notify their customer of the availability of the product) 3. Remove Sales but retain Office role, just change the title. 4. Let me see a preview of how HR payroll approval works."
- 0033: Admin role removed (nobody had it on the real system; marked deleted with its access rows, restorable from Trash as a normal role). "Office / sales staff" renamed "Office staff" (access unchanged). The safety rules that named Admin now hold for everyone who is not the Owner: a person given Master Control personally cannot change Owner accounts, make an Owner, or change their own role or access (before, only the Admin role was stopped). Applied to the real database 2026-12-16 after the function fingerprints matched the tested copy; read back: Admin deleted, 0 Admin access rows, office = "Office staff" with its 13 access rows, both guard functions identical to the tested copy.
- Built-in role names now show in each language (messages/*/roles.json; src/lib/role-label.ts). A name the boss typed himself stays as typed. Guard: check-app-guards.mjs rule 6 (a screen that shows a role name without roleLabeler fails lint).
- Agent app → Products (new menu item, a bottom tab on phones): every product the agent may see, the stock available now (stock minus reserved, read again every 30 seconds) and the regular price; looking only, with a "New order" button in each product. What shows follows Master Control → Agent page, as on the ordering page.
- Test logins: the local "admin" test login is now "master" (Office role + Master Control given personally; scripts/e2e/local/seed.sql). The accounts file names each login by its email tag.
- Checks: smoke.sql "roles cleanup OK" + 3 new Master Control checks (fail on the old code); remove_test_data_check.sh and sample_agent_demo_check.sh OK; full browser run t25–t40 on one fresh copy, all passed; t37: no English left in Chinese; t40 (new: agent Products, live stock, no cart, customer blocked).
- Salary approval preview: scripts/e2e/t41_pay_preview.cjs makes 15 pictures of the whole flow on a local copy (HR list, send, boss bell on the phone, send back with note, approve, released, weekly per-day list).
- Lessons review done: 2026-12-16 (v0.9.2), 1 new lesson: L-049 role removal stopped by a trigger I had not read (repeat x18 of "NEVER assume"; caught on the local copy). L-026 moved to Archive (50 active lessons).

## Chinese word for role, 2026-12-16 (v0.9.3)
- Platforms: all three apps, Chinese only (website only, the app updates by itself).
- Asked by Earvin: "角色换成权限 - access not role anymore." Answer to "which languages?": Chinese only (English and Tagalog keep "Role").
- 角色 → 权限 / 權限 in every Chinese text (screens, field names in the change history, refused-save messages, What's new notes). Master Control already had a tab called 权限 (the access-level grid); it is now 权限级别 / 權限級別 so the two tabs differ. Hand-worded where a plain swap repeated 权限: Settings card texts, "personal access" help, "same as default".
- Guard: check-app-guards.mjs rule 7 fails when 角色 is in any Chinese message file (proved on the old trash.json).
- Test order guard: scripts/e2e/run-all.sh runs t25 and up in number order (lesson L-040, repeated x3).
- Lessons review done: 2026-12-16 (v0.9.3), 0 new lessons, 1 repeat: L-040 (test run alone on a fresh copy), now a Top Rule with the run-all.sh guard.

## English word for role, 2026-12-16 (v0.9.4)
- Platforms: all three apps, English only (website only, the app updates by itself).
- Asked by Earvin: "in english should be access but still role is showing". English now says "Access" wherever it said "Role": Users list and user page, Sign-up requests, Agents, Master Control (tabs "Access levels" = the grid, "Access" = the list; "View by access"), change-history field names, Trash, Reports message, Settings cards. Tagalog unchanged (still the English loan word "role"; not asked).
- Refused-save messages: the database writes them in English with "role"; messages/en/errors/server.json now re-words those 19 messages, and errorText() reads it for English too (it skipped English before). No database change.
- Guards: check-app-guards.mjs rule 8 (no "role" in messages/en or CHANGELOG.md) and check-error-texts.mjs (every message that says "role" needs its English wording); both proved to fail on the old text. Browser test: scripts/e2e/t42_english_access.cjs.
- Tests: full run-all.sh t25–t42 passed (after one fix: my Chinese 0.9.4 note quoted English tab names; t37 caught it), smoke.sql passed, lint/tsc/build OK.
- Lessons review done: 2026-12-16 (v0.9.4), 1 new lesson: L-050 (English words quoted in a Chinese note). L-005 archived (caught automatically).

## Bug check of 0.9.2–0.9.4 + notification bell, 2026-12-16 (v0.9.5)
- Platforms: all three apps (website only, the app updates by itself). One database change: migration 0034.
- Asked by Earvin: "Check the recent changes if there are any bugs", then "fix the notification bell". Checked: my own read of the changes, a second independent review of the same changes, the real app's error list, the real database's log and its security check.
- Fixed, from the review:
  - 0.9.2 fault: inside the agent app and the order app the boss could not save his own account (language choice, "set a new password"), because the rule "only the Owner can change Owner accounts" asked who he is in that app (an agent / a customer). Migration 0034: the rule asks for his real access. The staff app was never affected.
  - Master Control → View by access: the "nobody has this access yet" message did not go through the wording table (English said "role", Chinese stayed English). Fixed.
  - Changing a person's access now refuses an access that is switched off or removed (a hand-made request could pick the removed Admin; it only locked that person out).
  - The language save no longer hides a refused save (it is logged).
- Fixed, older fault (since the first build): the bell and the staff orders list joined the live connection before the person's login was loaded, so the join was anonymous and the database refused it ("invalid column for filter user_id", 67 times in 24 h). Now the login is loaded first (liveClient in src/lib/supabase/client.ts); a live message only triggers the normal read, so the text stays in the reader's language.
- Not changed, waiting for Earvin's answer: (1) a person given Master Control can still change the levels of the access they hold themselves (only their personal access and Owner access are locked); (2) resigned / read-only agents also see the new Products page with live stock.
- Not from these versions, noted: 8 agent-login tries hung for 5 minutes on 15 Dec 14:53 (Manila) on an older build; not seen since. Supabase's security check: no finding about these changes (older notes: 6 functions without a fixed search path, leaked-password check off, backup tables without rules by design).
- Tests: smoke.sql (new Owner checks fail on 0033 alone), both clean-up checks, full run-all.sh t25–t43; new t43_live_bell.cjs fails on the old bell ("it carried no login: anonymous"); t27 checks the boss's language save in the agent app.
- Still to prove on the real system: the bell at once on a real phone (needs one person logged in; steps given to Earvin), and the new-order sound.
- Lessons review done: 2026-12-16, 2 new lessons (L-051, L-052); L-029 and L-038 archived (50 active).

## Discussed prices: agent enters, boss approves, 2026-12-16 (v0.9.6)
- Platforms: agent app + staff app (Android app + web). Website only, the app updates by itself. One database change: migration 0035.
- Asked by Earvin: "For sales or agents that create customers. They can add the discussed price for each product in the price line first then for approval of boss account." His answers: only the boss approves; for new and existing customers; the boss approves, changes or rejects each price; agents only (the staff app keeps its own screens).
- Found first: the app already had a special price per customer and product (Customers → a customer → Special prices, boss only). An approved discussed price is saved there, so orders, invoices and the ordering pages need no change.
- Agent app: Add customer has one box per product (regular price shown) for the discussed price, optional. My customers → "Discussed prices" does the same for a customer he already has, and shows "waiting", "approved" or "not approved" per product. An emptied box takes a waiting price back. Agents whose prices are hidden in Master Control do not get the boxes.
- Staff app: the customer page shows "Discussed prices — waiting for approval": regular price, what the customer pays now, the agent's price, a box with the price to approve, Approve / Reject per product, and Approve all. Only people with Customers level 5 (the boss) can decide; other staff see the list and "only the boss". A new customer with discussed prices can be approved or rejected only by the boss, after each price is decided. Home (to-do list) and the Customers list (banner, badge, filter) show what waits.
- Nothing changes for orders until a price is approved. The boss is told on each send; the agent is told on each decision.
- Also changed: the Suspend / Reactivate save now only moves a customer between Approved and Suspended (a hand-made request could have approved a new sign-up around the approval rules).
- Database: table customer_price_requests (read rule for staff; written only by functions), agent_propose_prices, agent_price_requests, agent_price_waiting, decide_price_requests; approve_customer gets the "waits for the boss" block.
- Tests: smoke.sql "discussed prices OK"; t44_discussed_prices.cjs (agent, office, boss, Chinese, 360 px); full run-all.sh t25–t44.
- Put live 2026-12-17: migration 0035 applied to the real database and read back (table with its read rule, 5 functions, 0 rows); commit 80f9609 is READY on Vercel; no new errors in the Vercel and database logs after the release.
- Not yet checked on a real phone by a real agent and the boss (steps given to Earvin).
- Lessons review done: 2026-12-16 (0.9.6), 0 new lessons; one note added to L-051 (read a function's latest version from the database).

## Resigned agents: the agent app is closed, 2026-12-17 (v0.9.7)
- Platforms: agent app + staff app (Android app + web). Website only, the app updates by itself. One database change: migration 0036.
- Asked by Earvin (his answer to my open question about resigned agents and the Products page): "Resigned agents will no longer see any page as the account is stop."
- Before: after the last working day a resigned agent kept the agent app read-only (statements and payouts) for 60 days, then it was locked. Now: the agent app is closed as soon as the last working day is over. He can log in, but every address shows "Agent portal closed" with a Sign out button, and the database gives him no rows.
- Not changed: on the last working day itself the pages still open (as before, without ordering or adding customers). An agent set to Inactive (not resigned) keeps the read-only pages; Earvin answered for resigned agents only.
- Database: app.agent_stopped() is the one place that says "stopped"; app.agent_me() gives a stopped agent back as locked and app.my_agent_id() gives nothing, so every existing rule refuses him at once. The nightly job writes the lock into the record the night after the last working day (was: 60 days later).
- Staff app: the "Mark resigned" box says what happens. Settings → General: the box "Resigned agent read-only days" is removed (nothing reads that setting any more; its row stays in the database, unused).
- Spec: the three lines about the 60 read-only days are changed in place (01-SPEC.md).
- Tests: smoke.sql "resigned agent stopped OK" (fails without 0036); t45_resigned_agent.cjs (boss marks resigned, last day still open, the day after all 10 agent addresses closed, Chinese, 360 px); full run-all.sh t25–t45.
- Also: a preview page of the discussed prices screens for Earvin (t44 now takes sharp pictures for it).
- Real system when released: 4 agents, all active, none resigned, so nobody loses a page today.
- Guards added: scripts/try-sql.sh (try a look-up query on the local copy before the real database, L-027 repeat 4); smoke.sql says "This test database was already used" (L-040 note).
- Put live 2026-12-17: migration 0036 applied to the real database and read back (the 4 functions are the same as on the tested copy; 4 agents, all active, none locked). Commit 4a9ce32 is READY on Vercel; no errors in the Vercel log and no new errors in the database log after the release.
- Test note: the full run passed t25–t44; t45 had one failed step (a fault in the new test: it changed the language after login). Fixed and re-run on the same copy, all 17 checks pass; t45 fails on the old rules. No second full run.
- Lessons review done: 2026-12-17 (0.9.7), 0 new lesson numbers; repeats recorded on L-027 (x4, now a Top Rule with the try-sql.sh guard) and L-042 (x2, guard loginInLanguage), and a note on L-040 (guard in smoke.sql). 50 active.

## Inactive agents: the agent app is closed, 2026-12-17 (v0.9.8)
- Platforms: agent app + staff app (Android app + web). Website only, the app updates by itself. One database change: migration 0037.
- Asked by Earvin (his answer to my question after 0.9.7): "Stop Inactive agents too".
- Before: an agent set to Inactive kept the agent app read-only (he saw his pages, he changed nothing). Now: the agent app is closed for him at once, the same closed page as for a resigned agent. Set back to Active, it opens again at once (nothing is written into his record; the nightly job locks resigned agents only).
- Database: app.agent_stopped() now also says "stopped" for Inactive; nothing else in the stop rule changed.
- Also closed at the database: six older statement functions (home, customers list, orders, commissions, payouts, ranking) and the agent product list did not refuse a stopped agent themselves; only the pages did. Each got the one missing check. As far as I can see they can only be reached through the app's pages (the app's database area is not opened to the public API in the code or docs; I cannot read that dashboard setting from here), so this is a second lock, not a known leak. The 0.9.7 note "the database gives him no rows" was true for tables only (lesson L-051 repeat).
- Agent app: the read-only banner and its code are removed (nothing can show it any more). An agent who resigned is unchanged: pages open up to and including the last working day.
- Staff app: the agent form says under Status what Inactive does.
- Spec: not changed (it does not describe what Inactive does to the agent app).
- Tests: smoke.sql "inactive agent stopped OK" (fails without 0037; calls every read of the agent pages as Active, Inactive, Active again; guard for every function that asks app.agent_me()); older "not active" tests now use an agent on the last working day; t46_inactive_agent.cjs (boss sets Inactive in the form, all 10 agent addresses closed, new login closed, Active opens again, 360 px).
- Test note: the full run (t25–t46 on a fresh copy) passed every older test; t46 had one failed step (a fault in the new test: it looked for the New order link, which a phone keeps inside the menu sheet). Fixed with pageOpens() in lib.cjs, t45 and t46 re-run on the same copy: all pass. t46 fails on the old rule. No second full run.
- Real system when released: 4 agents, all active, none Inactive, so nobody loses a page today.
- Put live 2026-12-17: migration 0037 applied to the real database and read back (the 10 functions are the same as on the tested copy; 4 agents, all active, none locked). On the real system the change was applied as one block that checks the old versions first, adds the one check to each function from the database's own text, and checks the result (tried on a local copy first: every function equal to the copy loaded from the migration file). Commit 4a68137 is READY on Vercel; no errors in the Vercel log and none in the database log after the release.
- Lessons review done: 2026-12-17 (0.9.8), 0 new lesson numbers; repeats recorded on L-051 (x2: list every caller of a helper; guard in smoke.sql) and L-042 (x3: open the address, do not look for the menu link; guard pageOpens). 50 active.

## Real-system data change, 2026-12-17 (no app change)
- Asked by Earvin: the screen name of one boss account was changed (the name shown in the app's menu and in the change history). Only the profile name changed; login address, password, access and every other record are as before. One all-or-nothing change that checked the old name first, tried on the local copy, then read back: 1 profile changed, the change history shows old and new name, still 4 active boss accounts.
- Lessons review done: 2026-12-17 (data change), 0 new lesson numbers; one repeat recorded on L-027 (x5; guard: try-sql.sh --change). 50 active.

## Master Control: no change to one's own access, 2026-12-17 (v0.9.9)
- Platforms: staff app (Android app + web). Website only, the app updates by itself. One database change: migration 0038.
- Asked by Earvin: "Yes, stop own-access changes" (his answer to my question: should a person with Master Control be stopped from changing their own access level?). The spec already asks for it (3a, safety rules: such a person can never raise their own access); the app did not fully do it.
- Before: a person given Master Control (not the Owner) was already stopped from changing their own personal access, their own access type, and anything of the Owner. They could still change the levels and the hidden-field switches of the access type they hold (an Office person could raise every Office level), and so raise their own access.
- Now, for everyone who is not the Owner: the levels and hidden-field switches of the access type they hold cannot be changed, and that access type cannot be switched off, removed or moved. Renaming it stays allowed (a name gives no access). Every other access type still saves. The Owner is not limited.
- What this means in practice: an Office person with Master Control can no longer change the Office column at all; only the Owner can.
- Also closed in the same rule: an access row could be moved away from (or onto) one's own access type, one's own account or the Owner by changing which type or person it belongs to; the row as it was before the change is now checked too. "Roll back" in the change history goes through the same rule.
- Screens: Master Control > Access levels and Hidden fields show the own column as text with a note; the change history has no Roll back button for changes to one's own access; in Settings > Users, one's own page shows the note in place of the personal access boxes. New texts in all 4 languages.
- Spec: not changed (it already says this).
- Tests: smoke.sql "own access OK" (16 ways to change the own access are refused on levels, switches and the access type, also through Roll back; the other 4 access tables and other access types still save; tried as an Office person and as a Warehouse person; fails on the old rule: the Office person raised an Office level). Two older tests used an Office person changing the Office access; they now use the Warehouse access. New browser test t47 (own column is text, boss has the choice boxes, database refuses the change tried directly, history, own page, note in Chinese). Full run t25–t47 on a fresh copy: 470 passed, 0 failed; t37 "No English left"; pictures looked at (360 px).
- Real system when released: 4 Owners and 1 HR login; nobody other than the Owners has Master Control, so nobody is stopped today.
- Put live 2026-12-17: migration 0038 applied to the real database as one block that checks the old rule first and the new one after, and read back in a separate call (the rule is the same as on the tested copy; the 6 functions around it are unchanged; the rule is attached to all 5 access tables). Website: commit c87662b, Vercel READY; no app errors and no database errors after the release.
- Not checked: a real person with Master Control on the real system (there is none); the screens were checked on the local copy with the test logins.
- Lessons review done: 2026-12-17 (0.9.9), 0 new lesson numbers; notes added on L-027 (a look-up of Supabase's own tables cannot be tried on the local copy) and L-035 (use the button's real name in the notes). 50 active.

## Free sauce packs on orders, 2026-12-17 (v0.10.0)
- Platforms: staff app, agent app and order app (Android app + web). Website only, the app updates by itself. One database change: migration 0039.
- Asked by Earvin: "During orders of customers there should also be options to give or not packs of sauce and counts how many sauce to give. These Packs of sauce should be counted from stocks also." His answers: the packs are free; they come from the 3 sauces that are also sold (same stock); only office staff and the boss give them; the number is typed each time (no automatic rule).
- Staff app, New order and Edit order: a new part "Free sauce packs" with two choices, "No sauce" and "Give sauce packs". With the second, each sauce shows its available stock and a number box.
- Staff app, order page: the same part under Items, with its own Save button, while the order is New or Confirmed. So staff can add sauce packs to an order that a customer or an agent placed.
- Who: office staff and the boss (order access level 3, as for editing an order). Warehouse, agents and customers cannot give sauce packs; the database refuses it too. Agents and customers see the packs on the order as FREE lines.
- Money: sauce packs are ₱0 lines. The order total, VAT, discount, the agent's commission and the bill after packing do not change.
- Stock: the packs are held (reserved) as soon as they are saved, they are on the packing list, and they leave stock when the order is packed, like every other line. A number above the available stock shows a warning and is not refused (same as normal order lines). Once packing starts the packs are fixed.
- Which products count as sauce: every product in a category marked "given free as sauce packs". The mark is set on the Sauces category; only the Owner can change it (Products > Categories, a tick box only the Owner sees).
- Not changed: no new notification for sauce packs alone; in the sales-by-product report the free packs count as units with ₱0 (same as free items from a voucher).
- Spec: not changed.
- Tests: smoke.sql "free sauce packs OK" (fails without migration 0039); new browser test t48 (order page, New order, Edit order, warehouse and customer refused, customer sees the packs, Owner-only tick box, packing and stock, Chinese); all database checks and the whole browser set pass on a fresh copy.
- Real system when released: the 3 sauces (Black Pepper Sauce, Mushroom Gravy, BBQ Seasoning) each have 0 in stock and there are no orders yet. Sauce stock must be stocked in before the available number means anything.
- Put live 2026-12-17: migration 0039 applied to the real database as one block that checks the old state first and the new one after, and read back in a separate call (the 8 changed or new functions are the same as on the tested copy; only the Sauces category is marked; the Owner-only rule is attached; no sauce line exists yet). Website: commit 6e3e031, Vercel READY; no app errors and no database errors after the release.
- Not checked: a real phone (checked at 360 px on the local copy with the test logins).
- Lessons review done: 2026-12-17 (0.10.0), 0 new lesson numbers; repeats and notes recorded on L-047 (test set-up used a customer an earlier test suspends; guard: set-up check in the test), L-030 (local build started before the code was finished; guard in start.sh) and L-042 (x4: new test helper not tried by hand; guard localDb). 50 active.

## Pack weight beside the price, 2026-12-17 (v0.10.1)
- Platforms: staff app, agent app and order app (Android app + web). Website only, the app updates by itself. No database change.
- Asked by Earvin: "Update the pictures on the products page. There are items that are same product just different in weight. Maybe we can show the weight of the product in the product page to correlate the price and the weight of the product." Also: a preview page of the free sauce packs screens (published as a private page; its pictures come from browser test t48).
- Weight: every product list where a product is chosen or priced now shows the pack weight ("500 g", "1 kg", "1.5 kg"; from 1,000 grams in kilos). Staff app: Products (beside the price), New order and Edit order cards, Stock list, Stock in and Adjust pickers, Prices (tier grid), a customer's special prices, discussed prices and employee limits, Vouchers, Commission rules. Agent app: discussed-price boxes. Order app and agent shop: already showed the weight; now "1 kg" instead of "1000 g". One shared formatter (packWeight / nameWithWeight in src/lib/format.ts). A product with no weight saved shows none.
- Not changed: order lines, the packing list, receipts and reports still show the product name and code only (the weight is not saved on an order line). Offered to Earvin as a next step.
- Pictures, real-system data change: "Wagyu-Style Cubes" exists twice (500 g with a picture, 1 kg without). The 1 kg product now uses the same picture. One all-or-nothing change that checked the state first, tried on a local copy, then read back: 1 product changed, nothing else. "Beef YAKINIKU SLAB" had no picture; Earvin chose the "Yakiniku sliced" picture for it (2026-12-17). Done the same way (tried on a local copy set up like the real system, sent alone, read back): 1 product changed, nothing else. Every active product (13) now has a picture.
- Seen in the real product list and told to Earvin (not changed): Beef YAKINIKU SLAB is saved as 3,000 g at ₱490 while Yakiniku sliced is 1,000 g at ₱510; Mushroom Gravy has no weight and price 0; two product codes are typed as names.
- Spec: not changed.
- Tests: new browser test t49 (weights on the Products page, New order form, stock list, Stock in picker, agent price boxes, customer's shop; none when no weight; 360 px); the whole browser set passes on a fresh copy; build, lint and types pass.
- Put live 2026-12-17: website commit 182732e, Vercel READY; no app errors and no database errors after the release. No database change (the picture change above is data only).
- Not checked: a real phone.
- Lessons review done: 2026-12-17 (0.10.1), no new lessons. 50 active.

## Pack weight on orders, packing lists and receipts, 2026-12-17 (v0.10.2)
- Platforms: staff app, agent app and order app (Android app + web). Website only, the app updates by itself. One database change (migration 0040).
- Asked by Earvin: "show the weight on orders, packing lists and receipts too" (the next step offered after 0.10.1).
- How it is stored: an order line already keeps its own copy of the product's name, code, unit and price. It now keeps the pack weight the same way (app.order_items.pack_weight_g, grams; empty = the product had none). One trigger fills it for every way a line is made (customer, agent and staff orders, an edited order, free sauce packs); no order function was changed. Changing a product's weight later does not change old orders; an edited order is written again, so it takes the weight of that day, like its prices.
- Where it shows, after the product name ("Rib Eye Steak · 1 kg"): staff order page, picking list, delivery receipt, packing list, packing screen, delivery list, the summary on New order / Edit order; order app: cart, order page, receipt; agent app: cart, order page. A product with no weight shows none.
- Look fix found on the 360 px picture: the number and its unit are joined by a no-break space, so a phone never splits "1 kg" over two lines (also for the 0.10.1 lists).
- (Done in 0.10.3, see the next section.) Not changed in 0.10.2: the sales report by product and the "packed quantity changed" notification still name the product by name and code only. The sauce panel (which sauces to give) lists names only; the saved sauce lines show their weight.
- Real system before the change: 0 order lines (no order has been made yet), so no old line needed filling; the fill step was tried on a local copy that holds old orders (7 of 10 lines filled, none wrong).
- Spec: not changed.
- Tests: database test block 0040 in smoke.sql (it fails on the old rules: no such column), the two other database checks OK; new browser test t50 (29 checks: order page, picking list, receipt, delivery list, New order summary, packing list, packing screen, customer's order page, receipt and cart, agent's order page; saved weight kept after the product's weight changes; 360 px).
- Full run on a fresh local copy, 2026-12-17: every browser test passed (558 checks, 0 failed), t37 "No English left on any screen" in Chinese; type check and lint pass (lint now has guard rule 9).
- Real system, 2026-12-17: migration 0040 applied (in Supabase's list as order_line_pack_weight). Before it, the two changed definitions were compared with the tested ones (equal); after it, read back: the new column and trigger are there, the view and the agent's order list equal the tested versions, the view keeps its access setting, 0 order lines.
- Put live 2026-12-17: website commit 4fc3a75, Vercel READY; no app errors and no database errors after the release.
- Mistake during the build (lesson L-042, repeat 5): the first version of t50 waited for the items on the packing screen of a Confirmed order; that screen first shows a start button. The app was right. Guard: openPacking() in scripts/e2e/lib.cjs and lint rule 9.
- Not checked: a real phone (checked at 360 px on the local copy with the test logins).
- Lessons review done: 2026-12-17 (0.10.2), 0 new lesson numbers; 1 repeat recorded on L-042 (x5, guard added, Top Rule count 27) and 1 note on OH-010 (number and unit on one line). 50 active.

## Pack weight wherever a product is named, 2026-12-17 (v0.10.3)
- Platforms: staff app, agent app and order app (Android app + web). Website only, the app updates by itself. One database change (migration 0041).
- Asked by Earvin: "Show the weight wherever it should be seen, check the app properly and don't miss it any more."
- What went wrong before: 0.10.1 and 0.10.2 added the weight to the places I thought of. This time every place that names a product was listed first (63 app files and 25 database functions that read products), then each one was marked.
- The whole list, after the product name ("Rib Eye Steak · 1 kg"):

| Where a product is named | App | Weight |
|---|---|---|
| Products list, product form | Staff | had it (0.10.1) |
| New order / Edit order: product cards, summary | Staff | had it (0.10.1, 0.10.2) |
| Stock list, Stock in, Adjust | Staff | had it (0.10.1) |
| Prices, a customer's special prices and discussed prices, Vouchers | Staff | had it (0.10.1) |
| Commission rules: the choice list | Staff | had it (0.10.1) |
| Order page, picking list, receipt, packing list, packing screen, delivery list | Staff | had it (0.10.2) |
| Shop tiles and product sheet, cart, order page, receipt | Order + Agent | had it (0.10.1, 0.10.2) |
| Agent's orders, discussed-price boxes | Agent | had it (0.10.1, 0.10.2) |
| Home page: Low stock, Batches expiring soon | Staff | added |
| Stock: changes waiting for approval, Batches, Movements, Stock count sheet | Staff | added |
| Product page: the title | Staff | added |
| Free sauce packs (New order, Edit order, order page) and their summary line | Staff | added |
| Message "cannot be ordered right now" | Staff | added |
| Reports: By product, Stock value, Spoilage / waste, and the Excel file of each | Staff | added |
| Trash, Delete requests | Staff | added |
| Commission rules: the saved rules (all agents, one agent) | Staff | added |
| An employee's monthly purchase limits: the saved limits | Staff | added |
| Notifications (bell and phone): low stock, batch about to expire, packed quantity changed | Staff | added |
| Message "added to cart" | Order + Agent | added |
| "Type the name to confirm" boxes (delete, empty from Trash) | Staff | not needed: the plain name is the text to type; the weight is in the title above |
| Change history of a record | Staff | not needed: it lists changed fields, and "Pack weight" is one of them |
| Commission working detail saved with each commission | none | not needed: no screen shows it |
| Packaging materials, recipes | Staff | not products: no pack weight |

- Database (migration 0041): six functions now give the weight in grams beside every product name: the home page data, the sauce list, the stock alerts, the packed-quantity notification, the reports and the order price (lines, warnings, errors). One small new function reads the weight of a product shown in Trash or Delete requests (staff only). The words "1 kg" are still made only in the app (one formatter).
- Report "By product": one row per pack weight sold (a product sold as 500 g and as 1 kg shows two rows).
- Old fault found and fixed while reading the notification code (lesson L-044): since 0.9.0 the "Packed quantity changed" notification showed the two quantities as dates ("4 → 3" read "Apr 1, 2001 → Mar 1, 2001"). It now shows the numbers.
- So it is not missed again (guards in the repo, both run before every release): npm run lint runs scripts/check-product-weight.mjs (a query or file that reads a product without its weight fails unless its reason is written there); smoke.sql "0041 guard" fails when a database function gives out a product name without the weight. The lint guard found one more list that my reading had missed (Stock: changes waiting for approval).
- Seen while reading, not changed (not asked): app.record_label can be called by any logged-in person and answers a record's name. The app's own pages call it for staff only. To look at before go-live.
- Spec: not changed.
- Checks, 2026-12-17: the new database test and the new browser test (t51, 38 checks) were watched to fail on the old code first. Then: build, lint (with the new guard) and type check pass; database tests pass on a fresh copy ("weight everywhere OK", clean-up check, agent sample check); the whole browser set (t25 to t51, run-all.sh) on a fresh copy: 613 checks pass, 0 fail, t37 "No English left"; phone-size pictures (360 px) of the home page, a report and the sauce packs looked at.
- First full run: 594 pass, 2 fail, both faults of the tests, the app was right (t49 read the shop tile with an ordinary space; t51 counted orders of the last minute). Fixed and run again in full. Lessons: L-051 note.
- Before the change on the real system: the 6 functions were compared with the tested old ones. 4 were the same to the letter; the home page data and the order price function were the same code with the comments cut out (proved: cutting the comments from the tested ones gives the real system's fingerprint).
- Put live 2026-12-17: migration 0041 on the real system (the 7 functions read back the same as the tested ones); website commit b080a61, Vercel READY; no app errors and no database errors after the release.
- Not checked: a real phone.
- Lessons review done: 2026-12-17 (0.10.3), 0 new lesson numbers; recorded: L-051 repeat 3 (weight shown only on the places I remembered; reported by Earvin; 2 guards, new Top Rule, Cross-app) with a note (a test that read a changed text was not listed), L-047 repeat (test ran a report as a login without the right), L-044 fault found (quantities shown as dates in one notification; guard t51). Top Rule "NEVER assume" count 30. 50 active.

## Several photos per product, choose one, 2026-12-17 (v0.11.0)

Works on: Android app + web. Website only, the apps update by themselves (no new APK).

Asked by Earvin (two cooked Yakiniku pictures sent): "Use these pictures instead but don't delete the old one just save it cause the boss might want to use the raw one instead. There should be options in the product page to choose pictures."

- Built: a product keeps every photo it has shown (new table `app.product_photos`, migration 0042). The photo that is shown stays in `products.photo_path`, so nothing that shows a photo had to change. The database itself saves a photo whenever a product starts to show it (trigger `products_keep_photo`); nobody writes the saved-photos table directly, and nothing is ever removed.
- Staff app, a product's page: new part "Product photos" above the form. Every saved photo is shown; one says "In use"; each other one has "Use this photo"; "+ Add a photo" saves a new photo and uses it at once. Each change is in the product's change history and has the 10-second Undo. The single photo box is gone from the edit form (it is still on the new-product form).
- Who: Owner and Office (products level 3) add and choose; Warehouse (level 1) sees the photos, no buttons; customers and agents see only the photo in use.
- A new photo goes from the browser straight to file storage with a one-time upload link (lesson L-031), into the product's own folder; the server then reads storage's own list (size, kind) and removes a file that breaks the rules (JPG, PNG or WebP, up to 10 MB). No camera-only box: a phone offers its gallery.
- Where the product photo is shown (all read `photo_path`, checked, none needed a change): staff product list, product page, materials page, order page, New order / Edit order product cards, packing screen; order app and agent app: shop tiles and the open product, checkout, order page, the public product list. Database: `portal_catalog`, views `v_products`, `v_order_items`.
- Not built (not asked): removing a saved photo; making a large photo smaller before it is saved; several photos for packaging materials or the packing reference photo.
- The two cooked pictures: this computer has no key to the real file storage and no login of a real person (as intended), so they could not be put in from here. Earvin adds each one on its product page with "+ Add a photo" (numbered steps given in the chat). The raw photo is already saved for both products by the migration.
- Old fault found and fixed in the same release (migration 0043): an order whose paid lines add up to ₱0 could stop with "division by zero" (shown as "Something went wrong"). Since the first build. A CASE was meant to protect a division inside a window sum; the database works out the sum first. It passed on a connection's first runs and failed after about five, so t51 stopped once in the first full run and passed when run again. Fix: the division itself is safe (`nullif`), 3 places in `app.quote_order`; nothing else in the function changed; every order that worked before gets the same answer (the new test compares both ways of planning).
- Checks: `npx tsc --noEmit`, `npm run lint` (all guards; new rule 10), `npm run build` (142 routes); `bash supabase/tests/smoke.sh` "SMOKE OK (both ways)" with the new blocks "product pictures OK" (fails with the trigger dropped) and "order of zero OK" (fails on the old function: division by zero); `product_photos_check.sh` "PRODUCT PICTURES CHECK OK" (set up like the real system: two products sharing one file, one in Trash, one without a photo); "CLEAN-UP CHECK OK"; "AGENT SAMPLE CHECK OK"; full browser run on a fresh local copy, t25–t52: 625 PASS, 0 FAIL, t37 "No English left on any screen in zh-Hans (0 phrases)". New test `t52_product_photos.cjs` (29 checks: add two photos, the earlier one stays, list and shop show the one in use, choose, Undo, 4 kinds of refused file, Office, Warehouse, Chinese, 360 px, "no save sent more than 1 MB through the app server": biggest 922 bytes with a 6 MB photo); it fails with the trigger dropped. 360 px picture of the new part looked at.
- First full run: 2 older tests failed. t37: the word "WebP" in the new help text was not in its list of words that stay the same in every language (test list fixed). t51: the ₱0 fault above (app fixed). One weak check of my own in t52 (history lines "of the last 10 minutes") replaced by a count before and after; lint rule 10 now refuses that pattern.
- Small change for the local test copy only: `next.config.ts` takes the photo address's protocol from the setting (https on the real system, http for the local stand-in storage), so a product with a photo does not stop a staff page there. On the real system the value is the same as before.
- Seen, not changed (outside this task): the HR signed-copy upload shows its "upload could not start" reason in English only.
- Not checked: a real phone; the first upload on the real file storage (the one-time upload link has never run there, also not for HR, which has no files yet): Earvin's first "+ Add a photo" is the first real try. A very large phone photo on the staff product list (the list makes small versions through Vercel) is not tried.
- Put live 2026-12-17: real system read first (14 products, all with a photo; price function fingerprint as tested on); migration `product_photos` applied alone and read back (14 saved photos, none shown without being saved; both Yakiniku products have the raw photo saved; trigger, access rule and function fingerprint as tested); migration `quote_zero_total` applied alone as one all-or-nothing block that checks the old fingerprint first and keeps the change only if the result has the tested fingerprint; read back equal. Website commit 5a284f2, Vercel READY; no app errors, database log clean; the real database log of the last 24 hours has no "division by zero" (the ₱0 fault had not hit anyone that day).
- Lessons review done: 2026-12-17 (0.11.0), 1 new lesson (L-053, division protected by a CASE; guard smoke.sh, Top Rule, Cross-app); recorded: L-047 repeat 4 (time-window count; lint rule 10, Top Rule), notes on L-027 (column typed from memory on the local copy), L-033 (a check line that could not fail), L-048 (t37 word list). L-050 archived (caught automatically by t37). Top Rule "NEVER assume" count 31. 50 active.

## Double taps: every save checked, 2026-12-17 (v0.11.1)

Works on: Android app + web. Website only, the apps update by themselves (no new APK). No database change.

Asked by Earvin: "many buttons switch off while saving, but nothing checks every form against a double tap. Not verified. - verify this"

**How it was checked (three ways)**
1. A list of every place in the screens that starts a save, made by a script from the code (not from memory): **166 places** (staff app 128, order app 21, login pages 8, agent app 2, shared parts 7: bell 3, "saved" message with Undo 1, delete request 1, language choice 1, "this is my own record" 1). 45 are forms, 121 are single buttons, boxes or links.
2. Real double taps in a browser, on the local test copy: every save the browser tests click is now two real taps a few milliseconds apart, with the first save held on its way to the server, so the second tap always arrives while the first is still being saved; a third tap follows if the button is still on. The test counts how often the same save was sent and counts the saved rows before and after.
3. The server side, read from the code and the database rules (not tested by sending the same save twice): what happens if the same save does arrive twice.

**Found (all old, since the first build; none reported by a user)**
| What | Where | What a double tap did |
|---|---|---|
| The "are you sure?" box closed at the first tap | all 11 boxes of the staff app (suspend, reject, archive, new temporary password, remove …) and the "quantity changed" box of the packing screen | It saved once, but on a phone the second tap hit the bottom menu under the box and opened another page. For "new temporary password" the password, shown only once, was lost. |
| Undo in the "saved" message stayed on | every staff page | The undo was sent up to 3 times (measured: 3 requests for one double tap plus a third tap). |
| "Send reset link" stayed on | login pages | The request for the email was sent again at each tap. |
| "Send the code again" stayed on | sign-up and login with a code | The request for a new code was sent again at each tap. |
| "Apply" and the voucher buttons stayed on | order app, checkout | Each tap was counted as one voucher try (the tries are counted and limited; the limit is 10). |
| "Make default" and "Remove" stayed on | order app, My account, addresses | The same change was sent twice (harmless, but not switched off). |
| "Place order" came back on before the order's page opened | order app, checkout | A second tap in that short moment could send the order again; the server refuses it (the cart is then empty), so no second order was made, but the person could see a refusal. |
All other places were already switched off while they save. The browser run on the old code: 66 double taps, 62 right, 4 failed (2 real = the box above, in t32 and t33; 2 were a counting fault of my new test helper, see L-054).

**Fixed in v0.11.1 (screens only)**
- The box (`ConfirmButton`) and the packing box stay open, with both buttons switched off, until the save has ended; Escape and a tap beside the box do nothing in that time.
- The six buttons above are switched off while they work. "Place order" stays off until the order's page has opened (it comes back on only when the order was refused).
- A lock in the shared save code (`useAction`): one save at a time per screen part, also if a button were left on by mistake later.
- Nothing else that users see was changed: no text, no rule, no data.

**Left as they are, with the reason written in the code (8 places)**
- Packing tick boxes (a second tap takes the tick off again; each tap sends what the box shows).
- Cart + and − (each tap is its own choice; the cart is set to the number shown, never added to).
- Bell: "mark all read" and opening a notification (a second tap finds them read).
- "Turn on alerts" (the phone keeps one alert address per device; the database keeps one line per address).
- The step after a 6-digit code on 3 login forms (it runs inside the code form's own Confirm button, which is off until it has ended).

**The server side: what if the same save still arrives twice (read, not tested)**
76 saves can add rows. Protected by a database rule (a second copy is refused or lands on the same row): cart line, agent check-in, attendance day, government amounts per month, pay run and its lines, special prices, discussed-price requests, tier prices, settings, access levels, blocked dates, monthly target, delivery per order, product, material and voucher codes, sign-up request, alert address. The order app's "place order" is refused a second time because the cart is then empty (two requests at the very same instant are not locked against each other).
**Not protected on the server (they rely on the screen being switched off; new gap G15):** staff "place order", record payment, stock in, stock adjustment, new stock count, commission adjustment, commission rule, customer transfer, payouts, addresses (staff and order app), payment proof, privacy / delete requests, disciplinary record, employee limit, category, team, new customer with an automatic code, employee buyer. No "unique key per save" exists for these. The project rule (#67/#85) asks for both halves: switch the button off AND a unique key. The first half is now complete and guarded; the second half is not built (it is a database and server change; waiting for Earvin's answer).

**Guards (in the repo)**
- `scripts/check-double-tap.mjs`, part of `npm run lint`: fails when a place that starts a save is not switched off while it saves, unless its reason is written beside it. Proven by breaking it three ways (a button without "off", a reason taken away from a button, a reason taken away from a code form): it failed each time.
- `scripts/e2e/lib.cjs`: `doubleTap()` and `clickSave()` (every save click in the browser tests is now a real double tap; the test fails when the same save is sent twice). Each double tap is written to a log.
- `scripts/e2e/t53_double_tap.cjs` (new): order app add to cart, voucher try, place order, new address; staff place order; Enter pressed twice in a form; Undo; "send reset link". Each: sent once, and exactly 1 new row (counted before and after). One check proves the helper itself: a link that is meant to stay on is seen as sent 3 times.
- `scripts/e2e/t32_confirm_boxes.cjs`: after a double tap on OK the person is still on the same page; a picture of the box while it saves.

**Checks**
- Old code (v0.11.0), full browser run with real double taps: 66 double taps, 633 pass, 4 fail (above).
- Fixed code, full run on a fresh copy: "RUN-ALL: every test passed", run three times on a fresh copy (the last two after small changes to the test helper's picture): each time 645 checks pass, 0 fail; t37 "No English left"; 75 double taps on 41 different buttons and forms, 74 of them "switched off while saving, the same save sent once", the 75th is t53's own proof (a link that is meant to stay on: sent 3 times).
- `npx tsc --noEmit`, `npm run lint` (all guards), `bash supabase/tests/smoke.sh` "SMOKE OK (both ways)", normal `npm run build` passes (its one warning, about the What's new page reading its file, is an old one).
- 360 px: the box while it saves (`t32_confirm_box_saving.png`): the box fits, both buttons are greyed out. The helper first took this picture before the grey look had faded in (the buttons looked on); it now waits until the fading has ended.
- Not checked: a real phone (a real finger; the Android app); the places no browser test taps (a full run makes 75 double taps on 41 different buttons and forms; the other 125 places are covered by the code guard only, which reads the code and does not tap); the server side (read, not tested).
- First tries that failed (the app was right each time): the new test helper needed four tries, and the new code guard skipped buttons that follow a line of comment (found when its list showed 5 written reasons and 8 had been written; fixed, 163 became 166). All in L-054.
- Put live 2026-12-17: pushed on top of the lessons commit another chat had added meanwhile (LESSONS.md only, X-010 to X-018); Vercel shows READY for commit 4ff7001; the test address answers. Error logs read after release: nothing new (server: no errors in the last hour; database log since 22:00 UTC: ordinary lines only, no error or warning).
- Cross-app lesson X-013 said for this app "no guard checks every form (unverified)": that line now names the guard (this app's copy only; the lessons chat copies it to the other apps).
- Lessons review done: 2026-12-17 (0.11.1), 1 new lesson (L-054: saves and double taps; repeat of the imported rule #67/#85; guards above; Top Rule; Cross-app). L-045 archived (caught automatically). 50 active lessons.

## One key per save, 2026-12-18 (v0.11.2, migration 0044; asked by Earvin: "Build unique key")

**Works on: Android app + web. Website only plus one database change; the apps update by themselves, no new APK.**

**What it does (plain words)**
- Every save now carries its own key. If the same save reaches the server twice (a weak connection that sends it again, a tap repeated after "no answer", two copies at the very same instant), the server saves it once and gives the first answer again. This closes gap G15 and completes the project rule #67/#85 (the first half, "switch the button off", was 0.11.1).
- The key is made by the screen for one save: the page it is on plus what was entered. When the answer arrives, the key is thrown away (the next save is a new one, also with the same content). When no answer arrives, the key is kept for 2 minutes, so tapping again sends the same key.
- The server works the real key out from four things: who is logged in, the screen's key, which save it is with what was sent, and the place of the save inside the request. So a key can never be used by another person, and the same key with other content is another save.
- The key and the save are stored in the same all-or-nothing step: a refused save leaves no key behind (the person can correct and save again). Keys older than 2 days are removed by the nightly job.

**One change people can see (comes with it; not asked, told to Earvin in the report)**
- Before: when a save in the staff app got no answer because the connection was lost, the screen changed to an English error page ("This page couldn't load", Reload / Back) and everything typed was gone. Found by the new test on 0.11.1.
- Now: the page stays, with what was typed, and shows the text the order app already used: "No internet connection. Please try again." (in all 4 languages). The person taps again; the kept key stops a second save.

**Every place a save is made (listed from the code, not remembered; full list: `node scripts/check-save-key.mjs --list`)**
| Where | Saves | Has the key |
|---|---|---|
| Staff app: agents and commissions 19, customers 13, HR 12, payroll 8, orders 9, products 9, users 9, Master Control 7, stock 6, settings 4, deliveries 3, packing 3, Trash 3, vouchers 3, prices 2, sign-up requests 2, payments 1 | 113 | added, except the 10 named below |
| Shared: bell, delete request, alert address, Undo, "this is my own record" | 5 | added |
| Agent app: check in / out, add customer, change customer, discussed prices | 4 | added |
| **Server Actions in all** | **122**, sent from 142 places on 52 screens | |
| Order app and agent order page (8 routes under /api/portal): place order, change / cancel order, payment proof, account, cart (add, clear), alert address, privacy request, address | 9 | added |
| Order app: price preview (quote) | 1 | not needed: it works out a price and saves nothing |

**Left out of the keys, each with its reason written in the code (11; the guard fails without the reason)**
- 6 saves whose answer holds a one-time password (new agent with a login, agent login, new temporary password, order-app user, employee buyer, staff user): an answer with a password must never be stored. A second copy is refused because the email is then taken; for "new temporary password" it only makes another password.
- 2 that only hand out a one-time upload link (HR signed copy, product photo): they save no row.
- 3 that only read or work out a price (staff price preview, customer choices, order-app price preview).

**9 actions that do not go through the shared save code (read one by one; each is safe against a second copy)**
- set a value: language, "password was changed"; open or close a view: View as (3); login and logout (3); team sign-up (a second copy lands on the same request).

**Database (migration 0044)**
- New table `app.save_keys` (key, who, when, first answer). Access rules in the same migration: a person can add, read and fill only their own keys; nobody logged in can delete one. The clean-up job is added to the nightly jobs.
- Nothing a person reads is written by the database (L-044).

**Guards (in the repo)**
- `scripts/check-save-key.mjs`, part of `npm run lint`: every saving action is defined with its key wrapper; every screen sends it with `send()`; a save left out needs its reason; the parts on the server and in the order app are in place. Proven by breaking it six ways (a save defined without the wrapper; a save called without `send()`; the key line taken out of the order app; a reason of two words; the strict check taken out; a save handed on as a value): it failed each time with the right message.
- The local test copy runs in strict mode: a save that arrives without its key is refused there. So every one of the browser tests' saves proves the key arrives. (Strict mode is for tests only and is not set on the real system: an old page still open in a browser at release time must keep saving.)
- `scripts/e2e/t54_same_save_twice.cjs` (new): sends the same save three times (two at the same instant, a third after) and counts the rows before and after; loses an answer on purpose and taps again; same key with other content.
- `supabase/tests/smoke.sql` "save keys OK": access rules, a second arrival, another person, a wrong key, the clean-up (keeps 47 hours, removes 49 hours). Broken on purpose twice (everyone may read; delete allowed): it failed each time.
- The double-tap guard of 0.11.1 still lists the same 166 places.

**Watched to fail on the old code (v0.11.1), t54: 12 FAILED**
- Staff: stock in 3 rows and 6 packs instead of 1 and 2; stock adjustment 3 rows; place order +3 orders; record payment 3 rows; lost answer: the English error page.
- Order app: place order answered 200, 200, 400 and made 2 orders; payment proof 3 rows; address 3 rows; address after a lost answer and a second tap 2 rows.
- Passed on the old code, as it must: "the check is real" (the same adjustment saved twice on purpose is 2 rows).

**Checks**
- Final code, full browser run on a fresh copy in strict mode (`scripts/e2e/run-all.sh`): "RUN-ALL: every test passed", 674 checks pass, 0 fail; t37 "No English left on any screen"; t48 passes (the test that found the fault of the first design); t54 "ALL PASS" (29 checks). The local server log has no "Failed to find Server Action" and no "A save arrived without its key"; 111 keys were stored in the run, each with its answer.
- t54 on the final code: each save sent three times is 1 row and all three answers are 200 (stock in, stock adjustment, staff order, payment, order-app order, payment proof, address); after a lost answer and a second tap 1 row (staff payment, order-app address); the same key and content again gives the first answer (the same address); the same key with other content is a save of its own.
- `npx tsc --noEmit`, `npm run lint` (all guards; double-tap 166 places; save-key 122 / 142 / 11), `bash supabase/tests/smoke.sh` "SMOKE OK (both ways)", `remove_test_data_check.sh` "CLEAN-UP CHECK OK", `sample_agent_demo_check.sh` "AGENT SAMPLE CHECK OK", normal `npm run build` passes (its one warning, about the What's new page reading its file, is an old one).
- 360 px: the staff payment form after a lost answer (`t54_lost_answer_staff.png`, looked at): the form is there with the typed reference, the red message "No internet connection. Please try again." sits above the bottom menu and fits in one line.
- Roles: the key belongs to the logged-in person (boss and customer in t54; every role's saves in the full run arrive with a key in strict mode); another person cannot read or use a key (smoke.sql).
- No secret in the changes (scanned); the tests-only switch `SF_REQUIRE_SAVE_KEY` is named in `.env.example` as "leave unset" and is not set on Vercel.

- Put live 2026-12-18, back to back (X-015): the real database was read first (no key table yet, the nightly job held the line to be extended exactly once, 41 migrations); migration 0044 applied alone and read back in a call of its own (access rules on, 3 rules, a logged-in person can add / read / fill and cannot delete, a visitor reads nothing, the nightly job holds the clean-up once, and its fingerprint is the same as on the local copy); then the pages were pushed (commit 1a88ea4). Vercel shows READY for that commit; the test address answers with it.
- Error logs read after release: nothing new (server: no errors in the last hour; database log since 00:00 UTC: ordinary lines only, no error or warning).
- Lessons review done: 2026-12-18 (0.11.2), 1 new lesson (L-055: how the framework finds a save, and what makes two tries "the same save"; repeat of the Top Rule "NEVER assume", now 32 times; guards above; Top Rule added; Cross-app). Cross-app line X-013 updated for this app.

**Not checked**
- The first real save on the real system (no test saves are made there; the key table was empty right after release). Earvin's next save is the first.
- A real phone on a weak connection (the tests cut the answer inside a test browser); the Android app.
- A page left open for more than 2 minutes after a lost answer: the key is then gone, and a later tap is a new save (as before 0.11.2).
- Two different people saving the same thing: that is two saves, as intended; the key does not join them.

**First tries that failed (all in L-055; nothing was committed)**
- First design: every save went through one shared entry. The full run found that a save arriving just after a page change was not found by the framework. Redesigned: each save is called directly and carries the key as one extra value.
- After a lost answer, a second tap on "Record payment" saved twice: the empty photo box made the two tries look different. Fixed in how "the same save" is worked out.
- Two tool faults (an import line in the wrong place, the double-tap guard losing 11 places): caught by the type check and by comparing the guard's count.

## Custom packaging per customer and per order, 2026-12-18 (v0.12.0, migration 0045; asked by Earvin: "the boss said sometimes we might need to customize the package according to customers request")

**Works on: Android app + web. Website only plus one database change; the apps update by themselves, no new APK.**

**Answers from Earvin (preview page https://claude.ai/artifact/BDBYQ8jnnDGQeakqJrzKRD)**
- Who may change packaging: the boss and the office. No extra cost for the customer. The boss approves an office change. No packaging materials brought by the customer. Another pack size stays another product.
- While an office change waits, the warehouse waits for the boss (no packing). The boss can Approve or Reject; his own changes need no approval. Both kinds of office change need approval (a customer's usual packaging, and one order).

**What it does (plain words)**
- Three levels, the first one found is used: a change for this order only → the customer's usual packaging → the product's standard packaging (its recipe, as before).
- A packaging is a list of materials, each "amount × material per N packs" (for example 1 box per 4 packs), plus an optional "How to pack" note (500 characters at most).
- Customer page: new card "Usual packaging": products with the customer's own packaging and changes that wait. Order page: new card "Packaging" per product (badge Standard / Customer's packaging / Changed), with Change packaging, Back to standard, Back to usual.
- The boss saves at once ("Packaging saved"). The office's save goes to the boss ("Sent to the boss for approval"); the boss gets a notification and a new line on the home page ("Packaging changes to approve"), which opens the new page /staff/packaging. A boss's own change closes a waiting one (its sender is told it was not approved).
- While a one-order change waits, the packing list shows "The packaging waits for the boss — do not pack yet" and Start packing is refused, also by the database.
- At Start packing, the packaging is copied to the order and does not change later. The packing screen shows the badge and the note. Mark Packed takes from stock exactly the copied materials, worked out from the packed quantity.

**Every place packaging is used (listed from the code and the database functions, not remembered)**
| Where | Packaging | Change |
|---|---|---|
| Database: build_packing_checks (Start packing makes the checklist) | reads it | changed: order → customer → standard; copies the list and the note |
| Database: mark_packed (stock out) | reads it | changed: takes the copied list, from the packed quantity |
| Database: set_order_status (Start packing) | — | changed: refused while a one-order change waits |
| Database: toggle_packing_check (ticks) | checklist | not needed: works on the copied checklist as before |
| Database: Trash list and Trash module (product packaging) | recipe | not needed: the standard recipe is unchanged |
| Staff: product page, recipe (standard packaging) | recipe | not needed: still the standard |
| Staff: packaging materials page, stock pages, movements | materials | not needed: material stock-out shows as before ("order out") |
| Staff: order page | — | added: Packaging card |
| Staff: customer page | — | added: Usual packaging card |
| Staff: home page | — | added: "Packaging changes to approve" (boss) |
| Staff: packing list, packing screen | — | added: "waits for the boss", badge and note |
| Staff: new page /staff/packaging | — | added: the boss's list of waiting changes |
| Notifications (bell and phone) | — | added: 6 texts (asked: one order / usual; approved; not approved), in 4 languages, with the pack weight |
| Delivery receipt, picking list | pick checks | not needed: they read the picked items, not materials |
| Order app, agent app | — | not needed: customers and agents do not see or change packaging (Earvin's answer 1) |
| Reports (stock value) and their Excel files, home page low stock, stock count, stock alert job | material stock | not needed: they read the stock of materials, which Mark Packed keeps as before; no report shows packaging per order |

**Database (migration 0045)**
- New table `app.packaging_changes` (one-order and usual changes, with who asked, who decided, waiting / approved / rejected): access rules in the same migration (staff with orders or customers read; nobody writes directly, only through the functions). Only one waiting change per customer and product, and per order and product.
- New table `app.order_packing_items` (what was copied at Start packing: where it came from and the note): staff with packing or orders read; nobody writes directly.
- `app.order_packing_checks` keeps the amount and "per N packs" of each material, so Mark Packed can work out a short pack.
- New functions: request_packaging, decide_packaging, item_packaging, packaging_waiting (staff only; boss = level 5, office change = level 4).
- No word a person reads is written by the database (texts by key, L-044). 10 new error texts in 4 languages.

**Old faults found and fixed (from the first build)**
- Mark Packed with a packed quantity of 0 for a product with packaging stopped with an error (a stock movement of 0 is refused). Now nothing is taken.
- The checklist and the stock-out could differ for a short pack (the checklist said one number, the stock took another worked out from the recipe). Both now come from the same copied list.
- Clean-up scripts (`supabase/sample/remove_sample_data.sql`, `remove_sample_agent_demo.sql`) now remove the two new tables' rows first. They were missing from my first list; their checks caught it before go-live (lesson L-051, repeat 4).

**Guards and tests (in the repo)**
- `supabase/tests/smoke.sql` "custom packaging OK": refused lists save nothing; an office change waits and a second tap leaves one waiting row; the office cannot approve; Start packing is refused while a change waits (for the warehouse too); customers and agents read nothing; the boss approves and rejects; the boss's own change applies at once and closes a waiting one; Start packing copies the list and later changes do not reach it; Mark Packed with 3 of 4 packed takes 3 large bags and 1 carton, nothing from the recipe; a packed line of 0 works; each person counts their own notifications.
- `scripts/e2e/t55_custom_packaging.cjs` (new, 39 checks): the whole flow in the browser as office, warehouse, boss and customer; pictures at 360 px; part in Chinese.
- `scripts/e2e/lib.cjs` openPacking() knows the new "waits for the boss" state (the lint rule 9 guard made the test use it).
- `scripts/e2e/t37_language_zh.cjs`: T37_SHOW=1 lists every page it read (used to prove the new boss page was read in Chinese).

**Watched to fail on the old code**
- smoke.sql with the old Mark Packed (0041) loaded over 0045: stopped at "stock: 3 large bags for 3 packed" (the old one took the recipe's medium bags).
- t55 needs the new screens (data-packaging markers) and cannot pass on 0.11.2.

**Checks, 2026-12-18**
- Full browser run on a fresh copy (`scripts/e2e/run-all.sh`, strict save-key mode): "RUN-ALL: every test passed", 713 checks pass, 0 fail; t37 "No English left on any screen in zh-Hans (0 phrases)"; t55 ALL PASS.
- t37 run again afterwards with one change left waiting, as the boss and the office, with the page list on: /staff/packaging, order pages and customer pages were read, no English on them. (It flagged 4 batch numbers made by later tests, T40-A-…, T54-3WLOSS…: test data, not screen text.)
- 360 px pictures looked at: order page with a waiting change, packing screen "waits for the boss", the boss's list with Approve / Reject, customer's usual packaging, packing screen with "Changed" and the note, usual packaging in Chinese. All fit; the test products have no pack weight set, so none is shown (the code adds it when there is one).
- `npx tsc --noEmit`, `npm run lint` (double-tap guard 170 places, was 166: 4 new buttons; save-key guard 124 actions, was 122: 2 new; error texts 287; notify texts 66 keys), `bash supabase/tests/smoke.sh` "SMOKE OK (both ways)", `remove_test_data_check.sh` "CLEAN-UP CHECK OK", `sample_agent_demo_check.sh` "AGENT SAMPLE CHECK OK", `npm run build` passes (its one warning is the old What's new one).
- Roles: boss (saves at once, approves, rejects), office (asks, cannot approve: no button, and the database refuses), warehouse (cannot change, waits), customer and agent (read nothing).
- No secret in the changes (scanned).

- Put live 2026-12-18, back to back (X-015): the real database was read first (no new tables yet, no order being packed, no packing rows; the three changed functions had the same fingerprint as the tested old ones); migration 0045 applied; then the pages were pushed (commit 454ffe6). Read back in a call of its own: access rules on for both new tables, read-only rules, a logged-in person may only read, the internal function cannot be called, and all 11 functions have the same fingerprint as on the tested copy. Vercel READY for that commit; the test address answers with it.
- Error logs read after release: nothing new (server: no errors in the last hour; database log since 00:00 UTC: ordinary lines only).
- Lessons review done: 2026-12-18 (0.12.0), 1 new lesson (L-056: counting another person's rows; two decisions with the same time; two old faults of Mark Packed) and 3 repeats noted (L-051 repeat 4: clean-up scripts missing from the list of places, Top Rule tightened; X-009: a question asked twice; L-035: a Tagalog button name). Not Cross-app except the X-009 note.

**Not checked**
- A real phone and the Android app (the pages are the website, so the apps show them by themselves).
- The first real packaging change on the real system (no test changes are made there).
- With a custom packaging, the product's own "How to pack" text is still shown below the customer's note on the packing screen (as before). Told to Earvin; not changed (not asked).

## Pack meat: raw meat in kg, packs made with their packaging, 2026-12-18 (v0.13.0, migration 0046; asked by Earvin: "capture how many meats are packed using certain packaging … monitor the use of packaging")

**Works on: Android app + web. Website only plus one database change; the apps update by themselves, no new APK.**

**Answers from Earvin (preview page https://claude.ai/artifact/5bCBGbSrDwR7V8CNDHLEpg)**
- Raw meat is stocked in by weight (kg). Vacuum bag, label and sticker are used when the meat is packed. The left-over goes back to raw stock. Sauces follow the same flow.
- "Meat and packing should always go hand in hand": the warehouse, the office and the boss pack; Sunny always does the packing itself (no stock in of finished packs); the warehouse types the expiry of the packs; only the boss types and knows the price of raw meat.
- The office gets Pack meat + Stock in + Adjust (inventory access 1 → 3; large adjustments still wait for the boss).

**What it does (plain words)**
- New stock kind "raw meat & sauce" in kg (new page Products → Raw meat & sauce). A product says which raw item it is "Cut from".
- Stock in takes raw meat/sauce (kg) and packaging only. Packs cannot be stocked in any more (the database refuses it too).
- New tab Stock → Pack meat: raw batch → weight taken → product (pack weight from the product) → packs → waste → back to raw stock (worked out) → the packaging of each pack with what is in stock (Save stays off while any is short) → new batch no. (made automatically when empty, e.g. P-ST-RIBEYE-261218-1), packing date, expiry (required, no default), place. One save does everything in one step and gets a run no. (PK-261218-1).
- The packaging recipe of a product has two parts: "When the meat is packed" (used by Pack meat; all existing recipes moved here) and "When an order is packed" (used at Mark Packed, e.g. carton, ice pack; empty until the boss fills it). A material is in one part only. Customer custom packaging (0.12.0) stays at order packing.
- Stock page: raw meat & sauce (kg), packed meat & sauces (packs and kg), packaging with "Used today". Batches page: raw batches; the boss sees and sets the price per kg. Movements: kind "Packed", the run no., packing waste. Stock counts include raw batches.
- Price of raw meat: a table of its own that only the boss can read (database rule), set at Stock in or on the Batches page; the reports show the value of raw stock and of packing waste to the boss only.
- Packing runs need no approval (a choice; can be changed if the boss wants).

**Every place stock, products' packaging or batches are used (listed from the code and the database functions, not remembered)**
| Where | Change |
|---|---|
| DB stock_in | changed: raw + packaging only; packs refused |
| DB pack_meat (new), raw_stock (new), set_raw_cost (new) | added |
| DB adjust_stock, create_stock_count, approve_stock_count | changed: raw items |
| DB packaging_for (Mark Packed's standard list) | changed: only the part "When an order is packed" |
| DB job_stock_alerts | changed: raw low stock (new text low_stock_raw), raw batches expiring |
| DB dashboard | changed: raw low stock and raw expiring |
| DB report (stock, spoilage) | changed: raw rows in kg, value for the boss only; unit column |
| DB trash_module, trash_list | changed: raw items under Products |
| DB v_batch_stock, stock_movements_immutable | changed: raw item, run no. kept |
| DB mark_packed, cancel_order_effects, decide_stock_movement, fefo_pick, material_stock, product_stock | not needed: they read product and material batches as before |
| Staff: stock-in, adjust, batches, movements, counts/[id], stock page, home page, reports page | changed (raw items, kg, price for the boss) |
| Staff: new pages /staff/inventory/pack, /staff/products/raw | added |
| Staff: product page (Cut from, two recipe parts), new product page | changed |
| Staff: customer page (custom packaging starts from the order part) | changed |
| Staff: packing screen, delivery receipt | not needed: they read order packing as before |
| Reports Excel | not needed: same rows as the screen (column names in English as before) |
| Order app, agent app | not needed: they see products and stock of packs as before |
| Clean-up scripts supabase/sample (remove_sample_data.sql) | changed: the two new tables first |
| Sample loaders (sample_data.sql, sample_agent_demo.sql) | changed: they write pack stock directly (they run as the database owner) |
| Tests: smoke.sql (0045 block: order part), t27, t30, t40, t48, t50, t51, t53, t54 (stock of packs through test_support.stock_packs, test copies only), t31, t54 (Stock in of packaging), t49 (picker check moved to Adjust), t24 (two new pages), t37 (run nos.), t55 (order part) | changed |

**Database (migration 0046)**
- New tables app.raw_items, app.pack_runs, app.raw_batch_costs: access rules in the same migration. Nobody writes stock rows directly any more (batches and stock movements only through the functions).
- No word a person reads is written by the database (L-044); 16 new refusal texts in 4 languages.

**Guards and tests (in the repo)**
- smoke.sql "pack meat OK": packs refused at Stock in and by direct insert; a run of 10 kg, 52 packs, 0.3 kg waste makes exactly 7 movements and takes 52 of each material; 11 refusals with their exact texts; the warehouse cannot set or read the price; office packs; driver and customer read nothing; stock and spoilage reports; alerts; stock count of a raw batch.
- scripts/e2e/t56_pack_meat.cjs (new): the whole flow in the browser as boss, warehouse, office and driver; pictures at 360 px; part in Chinese.
- scripts/add-message-keys.py (new guard, X-006 repeat).
- supabase/tests/test_support.sql (test copies only): stock of packs for older tests.

**Watched to fail**
- smoke.sql 0046 block on 0045: stops at its first line (no raw_items); the old stock_in takes packs.
- t56 failed on the first version of the Pack meat page ("Recent packing lists the run with its packaging": codes, not names), passed after the fix.

**Checks, 2026-12-18**
- Full browser run on a fresh copy (`scripts/e2e/run-all.sh`, strict save-key mode): "RUN-ALL: every test passed", 743 checks pass, 0 fail; t37 "No English left" (0 phrases); t56 ALL PASS.
- t37 run again after t56 with the page list on: Pack meat, Raw meat & sauce, Stock, Batches, Movements, Stock in, Adjust and Reports read in Chinese with packing data present; the only flags were 6 batch numbers typed by tests (T56-PACKS, T40-A-…): test data, not screen text.
- 360 px pictures looked at: Pack meat with a short bag (Save off), ready to save with the summary, Stock page (raw kg; storage moved under the name on phones so the kg on hand is on screen), Pack meat in Chinese.
- `npx tsc --noEmit`; `npm run lint` (double-tap guard 173 places, was 170; save-key guard 127 actions, was 124; error texts 303; notify texts 67 keys); `bash supabase/tests/smoke.sh` "SMOKE OK (both ways)"; `remove_test_data_check.sh` "CLEAN-UP CHECK OK"; `sample_agent_demo_check.sh` "AGENT SAMPLE CHECK OK"; `npm run build` passes (its one warning is the old What's new one).
- Roles: boss (stock in with price, sets price, packs), warehouse (packs, stocks in packaging, sees no price), office (packs, Stock in without the price box), driver (cannot open Pack meat), customer (reads no raw items or runs: smoke.sql).
- No secret in the changes (scanned).
- Before going live, the real database was read: 0 batches, 0 stock movements, office inventory access 1, 33 recipe lines; the 11 functions that 0046 replaces had the same fingerprint as on the tested copy loaded up to 0045.

**Put live 2026-12-18, back to back**
- Migration 0046 applied to the real database ("pack_meat"), then the pages pushed (commit 89802bb); `scripts/wait-live.sh` "LIVE (try 3): commit 89802bb"; Vercel deployment READY.
- Read back from the real database: all 14 new or changed functions have the same fingerprint as the tested copy; row security on for the 3 new tables (raw_items, raw_batch_costs, pack_runs) with their policies; logins can only read stock movements, pack runs and raw prices (writes go through the functions); office inventory access 3; the 33 recipe lines are in the "When the meat is packed" part.
- Error logs read after release: Vercel runtime errors (last hour) none; database log only normal lines (no ERROR).
- Website only plus a database change; the Android app updates by itself, no new APK.

**Not checked**
- On a real phone and in the Android app (X-004).
- The first real packing run on the real system (no raw meat stocked yet).
- Excel column names of the reports stay in English, as before.

Lessons review done: 2026-12-18 (0.13.0), 2 new lessons (L-057, L-058), 1 repeat with Top Rule and guard (X-006 x2: scripts/add-message-keys.py), 2 repeats/notes (L-047 repeat 5, L-051 note).

## Ready packs at Stock in, 2026-12-18 (v0.13.1, migration 0047; asked by Earvin: "there should also be choices to add directly packed meat because before these system was made, there were already manually packed meats. Not everything is from raw meats to packaging.")

**Answers (Earvin, 2026-12-18)**
- Who: boss, office and warehouse (the same as Stock in).
- Packaging: none taken (it was used before); packaging stock does not change.
- For good (also packs bought ready-packed), not only the old stock.
- No approval.

**What it does**
- Stock → Stock in has a third choice "🥩 Ready packs" (between raw meat and packaging). Item (every product, with its pack weight), batch no., location (from the product's storage), production and expiry dates, "Packs received" (whole packs), notes.
- One save makes one batch of packs and one "Stock in" movement; no packing run, no packaging.
- Packs made from raw meat still come only from Pack meat.
- Whole packs only (every product is counted in packs; Pack meat also takes whole packs). The database refuses half packs ("Enter whole packs (1 or more).").

**Places (Stock in and pack stock)**
| Place | State |
|---|---|
| app.stock_in (database) | changed (0047) |
| Stock in screen (StockForm, stock-in page) | changed: Ready packs choice, note, packs box, product list with weight |
| stockIn save (actions.ts) | not changed (passes the kind on); comment updated |
| Stock, Batches, Movements, Stock count, Reports, home page, stock alerts, Trash | not needed: they already read pack batches made by Stock in (before 0.13.0) and by Pack meat |
| Adjust | not needed (unchanged) |
| supabase/sample loaders and clean-up | not needed: both checks pass |
| smoke.sql | 0046 block: the "packs refused at Stock in" line removed; new 0047 block |
| t56 | one check changed ("Stock in opens on raw meat"); new t57 |
| Boss's guide (artifact) | Part F added |
| Old refusal text "Meat and sauce packs are made with Pack meat, not with Stock in." | no longer given; its translations stay (unused) |

**Watched to fail**
- smoke.sql 0047 block on 0046: stops with "Meat and sauce packs are made with Pack meat, not with Stock in."
- t57 with the 0046 Stock in on the local app copy: 9 FAIL ("exactly 4 packs came into stock", …); with 0047 again: ALL PASS.

**Checks, 2026-12-18**
- Full browser run on a fresh copy (`scripts/e2e/run-all.sh`): "RUN-ALL: every test passed", 760 checks pass, 0 fail; t37 "No English left" (0 phrases); t56 and t57 ALL PASS.
- 360 px pictures looked at: Stock in with Ready packs (English, t57_p1) and in Chinese (t57_p2).
- `npx tsc --noEmit`; `npm run lint` (error texts 304; What's new 34 versions; double-tap 173 places; save-key 127 actions); `bash supabase/tests/smoke.sh` "SMOKE OK (both ways)"; `remove_test_data_check.sh` "CLEAN-UP CHECK OK"; `sample_agent_demo_check.sh` "AGENT SAMPLE CHECK OK"; `npm run build` passes (its one warning is the old What's new one).
- Roles: warehouse and office stock in ready packs (smoke.sql and t57), the boss can (inventory level 2); driver and customer refused (smoke.sql), the driver cannot open Stock in (t57).
- No secret in the changes (scanned).
- Before going live, the real database was read: app.stock_in has the same fingerprint as the tested 0.13.0 version; all 14 products are counted in packs; 0 pack batches.

**Put live 2026-12-18, back to back**
- Migration 0047 applied to the real database ("ready_packs"), then the pages pushed (commit c129948); `scripts/wait-live.sh` "LIVE (try 1): commit c129948".
- Read back: app.stock_in has the tested fingerprint (28182ab5…), runs with the function's own rights, and logins can call it.
- Error logs read after release: Vercel runtime errors (last hour) none; database log only normal lines (no ERROR).
- Website only plus a database change; the Android app updates by itself, no new APK.

**Not checked**
- On a real phone and in the Android app (X-004).
- A first real stock in of ready packs on the real system.

Lessons review done: 2026-12-18 (0.13.1), 1 new lesson (L-059) with 2 test notes (smoke.sql set-up read before login; a picture taken while buttons faded).

## Sizes of one product on one shop card, 2026-12-18 (v0.13.2, no database change; asked by Earvin: "For duplicate product but difference weight only should be combined and choice of whether 500 grams or 1 kg should be in the same window since the picture is the same.")

**Answers (Earvin, 2026-12-18)**
- Same name = one product in several sizes (capitals and extra spaces aside); nothing to set up.
- All shop screens: customer shop, shop before login, agent New order and agent Products. Staff order forms, stock, packing and reports keep one line per size.
- The smallest size is chosen when the window opens; the card shows "From ₱…" (the lowest price) when the prices differ.

**What it does**
- One card per name: the smallest size's picture, "N sizes" on the picture, "Pack · 500 g / 1 kg", "From ₱300.00", the best stock badge of the sizes, the cart count of all sizes. Agent cards list the stock of each size.
- The window: "Choose a size" buttons (weight, price, "Out of stock"); the price, stock, regular price and Add to cart follow the chosen size.
- Each size stays its own product: price, stock, code, cart line, order line, packing, reports unchanged.
- Real products today: only Wagyu-Style Cubes (500 g, 1 kg) share a name. "Yakiniku sliced" and "Beef YAKINIKU SLAB" have different names, so they keep their own cards.

**Places**
| Place | State |
|---|---|
| CatalogView (customer shop, shop before login, agent New order, agent Products) | changed |
| Cart / checkout lines | not needed: one line per size, with its weight |
| Staff order forms, packing, stock, reports, receipts | not needed (Earvin's answer: one line per size) |
| Database | not needed (no change) |
| Texts | portal.json ×4: fromPrice, chooseSize, sizesCount |

**Watched to fail**
- t58 on the old shop screen: 6 FAIL ("one card for both sizes", …); on the new: ALL PASS (31 checks).

**Checks, 2026-12-18**
- Full browser run on a fresh copy: all 57 older tests passed (760 checks, 0 fail; t37 "No English left"). The new t58 stopped at its own set-up (test fault, L-042 note); fixed and run again on the same copy: ALL PASS.
- 360 px pictures looked at: the card (t58_p1) and the window with both sizes (t58_p2).
- `npx tsc --noEmit`; `npm run lint`; `npm run build` passes (its one warning is the old What's new one). No secret in the changes.
- Roles: customer, visitor and agent see one card (t58); staff screens unchanged.
- Platforms: web and the Android apps. Website only, the apps update by themselves (no new APK).
- Put live 2026-12-18: commit 25a221f on the test address (wait-live "LIVE"). Error logs read after release: Vercel no runtime errors; Postgres 761 LOG, no ERROR.
- Website check on the test address, 2026-12-18 (Earvin has no phone to check): `SF_E2E_VISITOR=1 SF_E2E_DIR=<folder> node scripts/e2e/live_shop_sizes.cjs` (visitor only: no login, no key, nothing saved) ALL PASS: Wagyu-Style Cubes is one card ("2 sizes", "Pack · 500 g / 1 kg"), the window opens on 500 g and switches to 1 kg, in English and Chinese, at 360 px and on a computer. Every real product shows "Out of stock" (no pack stock entered yet). Prices after login not checked from here (no live test login).
- New: visitor mode in scripts/e2e/lib.cjs (SF_E2E_VISITOR=1 sends no key and has no logins).
- Not checked: a real phone and the Android app.
- Lessons review done: 2026-12-18 (0.13.2), 0 new lessons, 4 notes (L-027 column typed from memory, caught by try-sql.sh; L-027 a log query typed instead of copied, refused, nothing changed; L-042 t58 set-up compared "6.000" as text; L-042 the live check split product codes at spaces).

## Sizes on the staff Products page, 2026-12-18 (v0.13.3, no database change; Earvin: "Something is wrong, not reflecting on my computer" — he meant the staff app Products page)

**What it does**
- Products list (staff app): products with the same name (as in 0.13.2) share one card: the smallest size's photo, name, category, "2 sizes", then one line per size (price, weight, stock, VAT, archived, code); a line opens that size. A product with one size keeps its old card.
- Product page: "Sizes" at the top (one button per size, the open one marked) switches between the sizes in the same window. Each size keeps its own price, stock, photos, recipe and history.
- Shared rule in src/lib/format.ts (productNameKey); the product page asks the database with the same rule ('[[:space:]]+', no backslash: L-060 note).

**Places**
| Place | State |
|---|---|
| Staff Products list (/staff/products) | changed |
| Product page (/staff/products/[id]) | changed: Sizes switch |
| Shop screens (0.13.2) | unchanged; now use the shared rule |
| Staff New order, packing, stock, reports | not changed (one line per size, Earvin's answer for 0.13.2) |

**Watched to fail**
- t58 part E on the old Products pages: stops at "Products page: one card for both sizes"; on the new: ALL PASS.

**Checks, 2026-12-18**
- Full browser run on a fresh copy: "RUN-ALL: every test passed", 799 checks pass, 0 fail; t37 "No English left" (0 phrases); t58 ALL PASS.
- 360 px pictures looked at: Products list card with two size lines (t58_p3), product page Sizes switch (t58_p4).
- `npx tsc --noEmit`; `npm run lint` (What's new 36 versions); `npm run build` passes (its one warning is the old What's new one). No secret in the changes.
- Roles: boss (owner) in t58; the page needs the same Products access as before.
- Platforms: web and the Android apps. Website only, the apps update by themselves (no new APK).
- Put live 2026-12-18: commit 276cb62 on the test address (wait-live "LIVE"). Error logs read after release: Vercel no runtime errors; Postgres 763 LOG, no ERROR. live_shop_sizes.cjs (visitor) ALL PASS again. The staff Products page needs a login, so it was not opened on the live site from here (no live test login); Earvin checks it on his computer.
- Earvin checked it on his computer, 2026-12-18: "Products page OK".
- Lessons review done: 2026-12-18 (0.13.3), 1 new lesson (L-060) with 1 note, 1 note on X-006.

## New temporary password for staff logins, 2026-12-18 (v0.13.4, no database change; Earvin: "Give me 2 account username and password for warehousing account. We run out of emails" → "Add the button")
- Why: staff logins must end in @sunnyfoods.com.ph, but the address needs no mailbox (a login is made with no email sent). Warehouse logins with a made-up address (warehouse1@ / warehouse2@sunnyfoods.com.ph) could not get "Send password reset"; agents already had "New temporary password" (L-043).
- What it does: Settings > Users & teams > a staff person's page has "New temporary password" (app's own question box). The new password (easy-to-read form) shows once; the old one stops working; the person must set a new password at the next login.
- Who: only an Owner (checked on the server and on the page); never on his own login or another Owner's login (they use "Send password reset"); never during View as; staff logins only. Stricter than the agent button on purpose: Master Control holds Settings access, and a new password would let its holder log in as HR or the boss.
- Places that make or reset a password (listed): Add staff account (has it, shown once), staff user page (added), agent page (has it), customer login creation (has it, unchanged).
- Watched to fail: t59 on the old page (see the run notes below).
- Checks: scripts/e2e/t59_new_staff_password.cjs (cancel changes nothing, password form, must set a new password, warehouse sent to "set a new password" also when typing another address, no button on the Owner's own login, none for Master Control, 360 px picture with the password hidden).
- Roles: Owner sees and uses it; Master Control does not; the warehouse person is forced to set a new password.
- Platforms: web and the Android apps. Website only, the apps update by themselves (no new APK).
- Watched to fail: t59 on the old user page stops at step 1 ("Owner sees New temporary password" not found); passes on the new one.
- Full run on a fresh copy: RUN-ALL every test passed (811 checks, t37 0 English, t59 ALL PASS). Build OK, tsc OK, lint OK (error texts 308, double-tap 174, save-key 128, What's new 37). Picture t59_new_staff_password.png looked at (360 px, password box under the buttons, nothing cut).
- Put live 2026-12-18: commit 4b499cd, Vercel READY on build/v1 (wait-live met Vercel's Security Checkpoint page, so the deploy was confirmed in Vercel, as L-045 says). Error logs read after release: Vercel no runtime errors; Postgres 766 LOG, no ERROR. Not opened on the live site from here (needs the boss's login).
- Lessons review done: 2026-12-18 (0.13.4), 0 new lessons, 1 note on L-032 (local database stopped after the machine restarted); the same happened again in the next session (REPEATED x2): guard added, scripts/try-sql.sh starts the local database itself.
- Earvin made the two warehouse logins, 2026-12-18 (made-up @sunnyfoods.com.ph addresses). Checked on the real database: 2 active warehouse logins (test logins left out), both must set a new password at first login.

## Known gaps (to do before go-live)
| # | Gap | Owner | When |
|---|---|---|---|
| G1 | Test every screen with real logins (acceptance checks, spec 13) | Claude | Next |
| G2 | D4 VAT answers (prices VAT-inclusive? discount before VAT?) — switches ready in Settings | Earvin + accountant | Before go-live |
| G3 | ~~Real logo~~ (website logo in use since 2026-11-26) and ~~product photos~~ (12 photos from sunnyfoods.com.ph; Yakiniku = Samgyup Cut photo, per Earvin). Still needed: real product prices, pack sizes, Yakiniku name. App icons (home screen / APK) still show the old sun — redo with the new logo. | Boss (prices, sizes, name); Claude (icons) | Before go-live |
| G4 | Email sender (custom SMTP) + DNS for `app.` / `order.` / `agent.` (D3) | Earvin, then Claude | Phase 10 / 17 |
| G5 | Store app: accounts (D6), Firebase for phone push, base-path for links | Earvin, then Claude | Phase 18 |
| G6 | Privacy policy & terms reviewed by a lawyer; record-keeping period from accountant | Earvin | Before go-live |
| G8 | Login setup: email sender (Resend + DNS records from the builder), email templates with the 6-digit code, Google login key, Facebook app, SMS (Semaphore account + key in Vercel, Supabase SMS hook), Supabase redirect URLs. Google/Facebook inside the APKs need the new APK build. | Earvin (accounts), Claude (steps + checks) | Before go-live |
| G9 | ~~Two older screens failed when saving (new agent with login; employee buyer)~~ **Fixed 2026-11-26** (migration 0019, browser-tested) | Claude | Done |
| G10 | ~~Remove sample data and test logins~~ **Done 2026-12-15**. Still open: enter real prices (G3) | Boss / Earvin | Before first real order |
| G11 | Photos and files above 4.5 MB fail on Vercel (proved 2026-12-15 on the test address; the screens say "max 10 MB"). Affects the 9 older uploads: customer payment proof, payment proof entered by staff, delivery photo, packing photo, product and material photos, permit at sign-up, agent settlement and payout files. The HR signed copy already uses the fix (file goes straight to storage, lesson L-031). Move the 9 older uploads to the same way. | Claude, after Earvin's OK | Before the first real order |
| G7 | ~~Supabase Pro + Vercel Pro~~ **paid 2026-12-07** (Supabase org shows Pro; test address answers again; v0.5.0 deployed; all 10 test logins pass, `scripts/e2e/t21_logins.cjs`). Still to do: spend alerts, Point-in-Time Recovery. **Outside uptime check: on since 2026-12-07** (lesson X-001): GitHub opens `/api/health` every 15 minutes and opens the issue "Sunny Foods is DOWN" for Earvin (`.github/workflows/uptime.yml`, `scripts/uptime-check.sh`, same files on `main` because GitHub runs scheduled checks from `main` only). It watches the test address until go-live. The 5-minute push job is back in `vercel.json` (2026-12-07). **Vercel runs scheduled jobs only on the production deployment, and there is none yet** (branch `main` holds only notes; its 3 builds failed). So the 5-minute push job and the weekly backup job start at go-live, when the app is deployed as production; check one run of each then. Until then phone alerts still go out after each action in the app | Earvin, then Claude | Go-live |
| G12 | ~~A refused save empties the form~~ **Fixed 2026-12-15 (v0.8.0)**: all 23 forms keep what was typed; guard in `npm run lint`. | Claude | Done |
| G13 | ~~A new login can skip "set a new password"~~ **Fixed 2026-12-15 (v0.8.0)**: no page or save works until the new password is set. | Claude | Done |
| G14 | ~~7 staff buttons used the browser's own yes/no box~~ **Fixed 2026-12-15 (v0.8.1)**: the app's own box (ConfirmButton); guard in `npm run lint`; browser test t32. | Claude | Done |
| G15 | ~~The same save arriving twice is not refused by the server~~ **Fixed 2026-12-18 (v0.11.2)**: every save carries its own key and is saved once (migration 0044; guard in `npm run lint`; browser test t54). | Claude | Done |

## Checking the database on this computer
```bash
./supabase/tests/load.sh
```
Loads every migration into a local test database and stops at the first error.

## Test logins
See `docs/SETUP.md` → "Create one test account per role".
