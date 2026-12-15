// LOCAL TEST ONLY. A small stand-in for the two Supabase services the app talks to over the network:
// logins (/auth/v1) and file storage (/storage/v1). With it, the whole app runs on this machine against
// the LOCAL test database, so browser tests never touch the live database (lessons X-005, #36, #73).
// Started by scripts/e2e/local/start.sh. Never deployed, never imported by the app.
//
//   Logins : every row in the local table auth.users can log in with ONE password, made new on each start
//            (env FAKE_PASSWORD, kept outside git). Tokens are HS256, so the app checks them by asking
//            GET /auth/v1/user here (that is how supabase-js treats HS256 tokens).
//   Storage: files are kept in a folder (env FAKE_FILES) and listed in the local table storage.objects (as the real
//            storage does); signed links and one-time upload links work for this server only.
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const pg = require("postgres");
const postgres = pg.default || pg; // postgres v4 exports the function as "default" when required

const PORT = Number(process.env.FAKE_PORT || 54400);
const PASSWORD = process.env.FAKE_PASSWORD;
const FILES = process.env.FAKE_FILES;
const DB = process.env.DATABASE_URL || "";
if (!PASSWORD || !FILES) throw new Error("FAKE_PASSWORD and FAKE_FILES are required");
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(DB)) throw new Error("Refusing to start: DATABASE_URL is not the local test database.");
const sql = postgres(DB, { prepare: false, max: 2 });
const SECRET = crypto.randomBytes(32);
fs.mkdirSync(FILES, { recursive: true });

const b64 = (x) => Buffer.from(x).toString("base64url");
function sign(payload) {
  const head = b64(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = b64(JSON.stringify(payload));
  return `${head}.${body}.${crypto.createHmac("sha256", SECRET).update(`${head}.${body}`).digest("base64url")}`;
}
function verify(token) {
  const [h, p, s] = String(token || "").split(".");
  if (!h || !p || !s) return null;
  const want = crypto.createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url");
  if (want.length !== s.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(s))) return null;
  const payload = JSON.parse(Buffer.from(p, "base64url").toString());
  return payload.exp > Date.now() / 1000 ? payload : null;
}
const userJson = (u) => ({
  id: u.id, aud: "authenticated", role: "authenticated", email: u.email, phone: "", email_confirmed_at: u.created_at,
  app_metadata: { provider: "email", providers: ["email"] }, user_metadata: u.raw_user_meta_data || {}, identities: [],
  created_at: u.created_at, updated_at: u.created_at,
});
function session(u) {
  const now = Math.floor(Date.now() / 1000);
  const access_token = sign({ sub: u.id, email: u.email, role: "authenticated", aud: "authenticated", iat: now, exp: now + 3600,
    user_metadata: u.raw_user_meta_data || {}, session_id: crypto.randomUUID() });
  return { access_token, token_type: "bearer", expires_in: 3600, expires_at: now + 3600, refresh_token: sign({ sub: u.id, r: 1, exp: now + 86400 }), user: userJson(u) };
}
const findUser = async (where) => (await sql`select id, email, raw_user_meta_data, created_at, banned_until from auth.users where ${where}`)[0];

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}
// the browser calls this server from another address (the app's), so every answer says that is allowed, like the real one
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS", "access-control-allow-headers": "*", "access-control-max-age": "3600" };
const send = (res, status, body, headers = {}) => {
  const data = body === null ? "" : typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { "content-type": "application/json", ...CORS, ...headers });
  res.end(data);
};
const filePath = (bucket, key) => {
  const p = path.join(FILES, bucket, key);
  if (!p.startsWith(path.join(FILES, bucket) + path.sep)) throw new Error("bad path");
  return p;
};

async function auth(req, res, url, body) {
  const route = url.pathname.replace("/auth/v1", "");
  const bearer = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const json = body.length ? JSON.parse(body.toString() || "{}") : {};
  if (route === "/token" && url.searchParams.get("grant_type") === "password") {
    const u = await findUser(sql`lower(email) = ${String(json.email || "").toLowerCase()}`);
    const banned = u?.banned_until && new Date(u.banned_until) > new Date();
    if (!u || banned || json.password !== PASSWORD) return send(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    return send(res, 200, session(u));
  }
  if (route === "/token" && url.searchParams.get("grant_type") === "refresh_token") {
    const t = verify(json.refresh_token);
    const u = t && (await findUser(sql`id = ${t.sub}`));
    return u ? send(res, 200, session(u)) : send(res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token" });
  }
  if (route === "/user") {
    const t = verify(bearer);
    const u = t && (await findUser(sql`id = ${t.sub}`));
    if (!u) return send(res, 401, { code: 401, error_code: "bad_jwt", msg: "invalid JWT" });
    return send(res, 200, userJson(u)); // GET = who am I; PUT = new password (the one test password stays)
  }
  if (route === "/logout") return send(res, 204, null);
  if (route === "/admin/users" && req.method === "POST") {
    const [u] = await sql`insert into auth.users (email, raw_user_meta_data) values (${String(json.email).toLowerCase()}, ${sql.json(json.user_metadata || {})})
      returning id, email, raw_user_meta_data, created_at`;
    return send(res, 200, userJson(u));
  }
  const m = route.match(/^\/admin\/users\/([0-9a-f-]{36})$/);
  if (m && req.method === "PUT") {
    if (json.ban_duration) await sql`update auth.users set banned_until = ${json.ban_duration === "none" ? null : new Date(Date.now() + 1e12)} where id = ${m[1]}`;
    const u = await findUser(sql`id = ${m[1]}`);
    return u ? send(res, 200, userJson(u)) : send(res, 404, { msg: "User not found" });
  }
  if (m && req.method === "DELETE") { await sql`delete from auth.users where id = ${m[1]}`; return send(res, 200, {}); }
  return send(res, 404, { msg: `fake-supabase: auth route not built: ${req.method} ${route}` });
}

/** Keeps one file and lists it in storage.objects with its size and type, like the real storage. */
async function store(bucket, key, req, body) {
  let data = body, type = req.headers["content-type"] || "application/octet-stream";
  if (type.startsWith("multipart/form-data")) { // supabase-js sends File/Blob uploads as a form
    const form = await new Response(body, { headers: { "content-type": type } }).formData();
    const file = [...form.values()].find((v) => typeof v !== "string");
    data = Buffer.from(await file.arrayBuffer());
    type = file.type || "application/octet-stream";
  }
  const p = filePath(bucket, key);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, data);
  fs.writeFileSync(p + ".type", type);
  await sql`insert into storage.objects (bucket_id, name, metadata) values (${bucket}, ${key}, ${sql.json({ size: data.length, mimetype: type })})
    on conflict (bucket_id, name) do update set metadata = excluded.metadata`;
  return { Key: `${bucket}/${key}`, Id: crypto.randomUUID() };
}

async function storage(req, res, url, body) {
  const route = decodeURIComponent(url.pathname.replace("/storage/v1", ""));
  // one-time upload link: the server asks for it (POST), the browser sends the file to it (PUT)
  let m = route.match(/^\/object\/upload\/sign\/([^/]+)\/(.+)$/);
  if (m && req.method === "POST") {
    const token = sign({ up: `${m[1]}/${m[2]}`, exp: Math.floor(Date.now() / 1000) + 7200 });
    return send(res, 200, { url: `/object/upload/sign/${m[1]}/${encodeURI(m[2])}?token=${token}`, token });
  }
  if (m && req.method === "PUT") {
    const t = verify(url.searchParams.get("token"));
    if (!t || t.up !== `${m[1]}/${m[2]}`) return send(res, 400, { statusCode: "400", error: "InvalidJWT", message: "upload link expired or wrong" });
    if (fs.existsSync(filePath(m[1], m[2]))) return send(res, 400, { statusCode: "409", error: "Duplicate", message: "The resource already exists" });
    return send(res, 200, await store(m[1], m[2], req, body));
  }
  m = route.match(/^\/object\/sign\/([^/]+)\/(.+)$/);
  if (m && req.method === "POST") {
    if (!fs.existsSync(filePath(m[1], m[2]))) return send(res, 400, { statusCode: "404", error: "not_found", message: "Object not found" });
    const { expiresIn = 60 } = JSON.parse(body.toString() || "{}");
    const token = sign({ k: `${m[1]}/${m[2]}`, exp: Math.floor(Date.now() / 1000) + Number(expiresIn) });
    return send(res, 200, { signedURL: `/object/sign/${m[1]}/${encodeURI(m[2])}?token=${token}` });
  }
  if (m && req.method === "GET") {
    const t = verify(url.searchParams.get("token"));
    if (!t || t.k !== `${m[1]}/${m[2]}`) return send(res, 400, { statusCode: "400", error: "InvalidJWT", message: "signature expired or wrong" });
    const p = filePath(m[1], m[2]);
    const type = fs.existsSync(p + ".type") ? fs.readFileSync(p + ".type", "utf8") : "application/octet-stream";
    return send(res, 200, fs.readFileSync(p), { "content-type": type });
  }
  m = route.match(/^\/object\/(?!sign\/|public\/)([^/]+)\/(.+)$/);
  if (m && (req.method === "POST" || req.method === "PUT")) return send(res, 200, await store(m[1], m[2], req, body));
  m = route.match(/^\/object\/([^/]+)$/);
  if (m && req.method === "DELETE") { // remove files: DELETE /object/<bucket> with body { prefixes: [...] }
    const { prefixes = [] } = JSON.parse(body.toString() || "{}");
    for (const key of prefixes) { fs.rmSync(filePath(m[1], key), { force: true }); await sql`delete from storage.objects where bucket_id = ${m[1]} and name = ${key}`; }
    return send(res, 200, prefixes.map((name) => ({ name, bucket_id: m[1] })));
  }
  m = route.match(/^\/object\/public\/([^/]+)\/(.+)$/);
  if (m && req.method === "GET") {
    const p = filePath(m[1], m[2]);
    return fs.existsSync(p) ? send(res, 200, fs.readFileSync(p), { "content-type": fs.readFileSync(p + ".type", "utf8") }) : send(res, 404, { message: "not found" });
  }
  return send(res, 404, { message: `fake-supabase: storage route not built: ${req.method} ${route}` });
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (req.method === "OPTIONS") return send(res, 200, null);
    const body = await readBody(req);
    if (url.pathname === "/health") return send(res, 200, { ok: true, fake: true });
    if (url.pathname.startsWith("/auth/v1/")) return await auth(req, res, url, body);
    if (url.pathname.startsWith("/storage/v1/")) return await storage(req, res, url, body);
    console.log(`fake-supabase: not built: ${req.method} ${url.pathname}`);
    send(res, 404, { message: "fake-supabase: not built" });
  } catch (e) {
    console.log(`fake-supabase error on ${req.method} ${req.url}: ${e.message}`);
    send(res, 500, { message: String(e.message) });
  }
}).listen(PORT, "127.0.0.1", () => console.log(`fake-supabase listening on http://127.0.0.1:${PORT}`));
