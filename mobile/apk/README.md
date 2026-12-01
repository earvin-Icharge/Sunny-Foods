# Android apps (APK)

Three apps, built automatically by GitHub (`.github/workflows/android-apk.yml`) whenever files in `mobile/apk/` change:

| App | Opens | Package | Icon band |
|---|---|---|---|
| Sunny Foods Staff | https://app.sunnyfoods.com.ph/staff | ph.com.sunnyfoods.staff | dark green "STAFF" |
| Sunny Foods Order | https://order.sunnyfoods.com.ph/portal | ph.com.sunnyfoods.order | red "ORDER" |
| Sunny Foods Agent | https://agent.sunnyfoods.com.ph/agent | ph.com.sunnyfoods.agent | brown "AGENT" |

**Download page** (in the app itself, no login needed): `/staff/download` (all 3 apps), `/portal/download` (Order app), `/agent/download` (Agent + Order apps). Linked from every login page and from Settings → Android apps. Permanent link to the newest file of one app: `/api/apps/latest/staff` (or `order`, `agent`).

## How it works
- Each app opens the live Sunny Foods address, so screen changes arrive instantly (no reinstall). Only changes in `mobile/apk/` (icons, permissions, name) need a new APK.
- No internet → a friendly offline screen with "Try again".
- Camera (payment proof, delivery photo) and location (map pin) work inside the app.
- Only the app's own address opens inside the app (no `allowNavigation`); photos, PDFs and other sites open in the phone's browser.
- Login cookies (Office Hub OH-004): Capacitor 8 only relays pages through its own code (which can drop login cookies on redirects) when the phone's Android System WebView is too old for "document start scripts". On an up-to-date phone the WebView loads the site itself. Check on a real phone: log in, close the app, reopen → still logged in.
- Version: `1.0.<build number>`, in the file name (e.g. `SunnyFoods-Staff-1.0.42.apk`) and on the download page. Inside the app, the download page shows the phone's version and says when a newer one is ready.

## Build steps (GitHub)
1. **Signing key** (`signing-key.sh`): opens the permanent key. On the very first run it makes the key, saves it encrypted as `mobile/apk/signing/sunnyfoods-release.p12.enc` and commits it.
2. **Build** (`build-one.sh`, 3 at once): Capacitor project from `make.mjs`, icons from `icons/`, signed with the permanent key, then read back from the APK file (version, permissions, size, signer) into the run summary.
3. **Publish** (`publish.mjs`): GitHub proves it is our own build with its signed run token (OIDC, no password); the app (`/api/apps/upload`, `/api/apps/publish`) hands out one-time upload links to the public storage bucket `apps`, checks the uploaded sizes and makes them the newest version (`android/latest.json`). Then it checks the download link a phone gets. The files are also posted on GitHub's Releases page while the repository is public.

## Signing key (do not lose)
- Android installs an update only if it is signed with the **same key** as the installed app. A lost or changed key means every phone must uninstall and reinstall.
- The key is encrypted with the GitHub secret **`ANDROID_KEY_PASSWORD`** (20+ characters). Only Earvin knows it; it is stored in his password manager ("Sunny Foods – Android signing key").
- Backup: keep the password AND a copy of `mobile/apk/signing/sunnyfoods-release.p12.enc` in the password manager. The encrypted file is useless without the password.
- To set it up again on a new repository: add the same secret, copy the `.enc` file into `mobile/apk/signing/`.

## Icons
`python3 mobile/apk/make-icons.py` makes all icons from `public/logo.png` (sun on white, coloured name band) — Android launcher icons per app, the website's home-screen icons and the favicon. Never edit the generated `android/` folder by hand.

## Install on a phone
1. Open the download page on the Android phone and tap Download.
2. Open the file; allow "Install unknown apps" for the browser when asked.
3. Open the app and log in.
Phones with an old test build (signed with a throw-away key) must remove it once before installing 1.0.x.

## Later
- **Google Play**: the customer app can be uploaded to Google Play (needs the Google Play account, D6), using the same key as upload key.
- **Phone push alerts** inside the apps need Firebase (Phase 18).
