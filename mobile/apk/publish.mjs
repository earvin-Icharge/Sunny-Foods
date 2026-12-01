// Puts the newly built APKs on the app's own download page (/download), so they no longer
// depend on GitHub (the code can be private). Runs on GitHub only (android-apk.yml).
// No password: the app server checks GitHub's signed run token (src/lib/github-oidc.ts),
// hands out one-time upload links, then checks the files and makes them the newest version.
// Usage: node mobile/apk/publish.mjs <folder with the 3 APKs>
// Needs: APP_BASE (e.g. https://app.sunnyfoods.com.ph), APP_VERSION, GITHUB_SHA and the
// job permission "id-token: write".
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const { APP_BASE, APP_VERSION, GITHUB_SHA, ACTIONS_ID_TOKEN_REQUEST_URL: TOKEN_URL, ACTIONS_ID_TOKEN_REQUEST_TOKEN: TOKEN_REQ } = process.env;
const fail = (title, msg) => { console.log(`::error title=${title}::${String(msg).replace(/\n/g, "%0A").slice(0, 3000)}`); process.exit(1); };
if (!dir || !APP_BASE || !APP_VERSION) fail("Publish setup", "Usage: APP_BASE=… APP_VERSION=… node mobile/apk/publish.mjs <dir>");
if (!TOKEN_URL || !TOKEN_REQ) fail("Publish setup", "The job needs 'permissions: id-token: write'.");

const KEY = { Staff: "staff", Order: "order", Agent: "agent" };
const files = fs.readdirSync(dir).filter((f) => f.endsWith(".apk")).map((name) => {
  const m = /^SunnyFoods-(Staff|Order|Agent)-(.+)\.apk$/.exec(name);
  if (!m || m[2] !== APP_VERSION) fail("Publish", `Unexpected file ${name} (version should be ${APP_VERSION})`);
  const buf = fs.readFileSync(path.join(dir, name));
  return { app: KEY[m[1]], name, size: buf.length, sha256: crypto.createHash("sha256").update(buf).digest("hex"), buf };
});
if (files.length !== 3) fail("Publish", `Expected 3 APKs in ${dir}, found ${files.length}`);

async function runToken() {
  const r = await fetch(`${TOKEN_URL}&audience=sunnyfoods-apps`, { headers: { Authorization: `bearer ${TOKEN_REQ}` } });
  if (!r.ok) fail("GitHub run token", `${r.status} ${await r.text()}`);
  return (await r.json()).value;
}

// The website deploys the same commit at the same time; wait for it if the route is not there yet.
async function call(route, body) {
  for (let attempt = 1; attempt <= 8; attempt++) {
    const r = await fetch(APP_BASE + route, {
      method: "POST",
      headers: { authorization: `Bearer ${await runToken()}`, "content-type": "application/json", "user-agent": "SunnyFoods-APK-build" },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    if (r.ok) return JSON.parse(text);
    if ((r.status === 404 || r.status >= 500) && attempt < 8) {
      console.log(`${route}: ${r.status}, trying again in 30 s (${attempt}/8)`);
      await new Promise((ok) => setTimeout(ok, 30_000));
      continue;
    }
    fail(`Publish ${route}`, `${r.status} ${text.slice(0, 500)}`);
  }
}

const { uploads } = await call("/api/apps/upload", { files: files.map(({ app, name, size }) => ({ app, name, size })) });
for (const u of uploads) {
  const f = files.find((x) => x.name === u.name);
  const r = await fetch(u.signedUrl, {
    method: "PUT",
    headers: { "content-type": "application/vnd.android.package-archive", "x-upsert": "true", "cache-control": "max-age=31536000" },
    body: f.buf,
  });
  if (!r.ok) fail(`Upload ${u.name}`, `${r.status} ${await r.text()}`);
  console.log(`Uploaded ${u.name} (${(f.size / 1048576).toFixed(1)} MB)`);
}

const done = await call("/api/apps/publish", { version: APP_VERSION, commit: GITHUB_SHA ?? "", files: files.map(({ app, name, size, sha256 }) => ({ app, name, size, sha256 })) });
console.log(`Download page now offers version ${done.latest.version}`);

// Read back what a phone gets: the permanent link must lead to this version's file, full size.
for (const f of files) {
  const r = await fetch(`${APP_BASE}/api/apps/latest/${f.app}`, { redirect: "manual", headers: { "user-agent": "SunnyFoods-APK-build" } });
  const loc = r.headers.get("location") ?? "";
  if (r.status !== 302 || !loc.endsWith(encodeURIComponent(f.name))) fail("Read-back", `${f.app}: ${r.status} -> ${loc}`);
  const head = await fetch(loc, { method: "HEAD" });
  const len = Number(head.headers.get("content-length"));
  if (!head.ok || len !== f.size) fail("Read-back", `${f.name}: ${head.status}, ${len} bytes (expected ${f.size})`);
  const line = `- ${f.name}: ${(f.size / 1048576).toFixed(1)} MB, sha256 ${f.sha256.slice(0, 16)}…, ${loc}`;
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + "\n");
}
