/* Chandramouli Vidyasaghar — Wildlife Photography
   Cloudflare Worker: public content API, admin API (protected by Cloudflare Access),
   photo storage in the D1 database served from /media/*. Everything else is served as static files. */

const COLLECTIONS = ["big-cats", "elephants", "birds", "landscapes", "black-collection", "award-winning"];
const PRINT_STATUS = ["pending", "published", "hidden"];
const GENERIC_STATUS = ["draft", "published", "hidden"];
const SETTING_KEYS = ["sound_default", "particles", "sound_key"];
const MAX_IMAGE = 4 * 1024 * 1024;   // the dashboard shrinks photos to about 1 MB before upload
const MAX_SOUND = 5 * 1024 * 1024;
const CHUNK = 256 * 1024;            // photos are stored in the database in pieces of this size
const IMAGE_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const SOUND_TYPES = { "audio/mpeg": "mp3", "audio/ogg": "ogg", "audio/mp4": "m4a", "audio/aac": "aac" };

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
const fail = (status, error) => json({ error }, status, { "cache-control": "no-store" });
const clip = (v, n) => (v == null ? null : String(v).trim().slice(0, n));

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    try {
      if (path.startsWith("/media/")) return media(request, env, ctx, decodeURIComponent(path.slice(7)));
      if (path === "/api/login") return login(request, env, url);
      if (path === "/api/logout") return logout(request, url);
      if (path === "/admin" || path.startsWith("/admin/")) {
        const who = await authenticate(request, env);
        if (!who.ok) {
          // With a password set up, the sign-in page is the only /admin page a signed-out visitor can see.
          if (passwordConfigured(env) && ["/admin", "/admin/", "/admin/index.html", "/admin/login.html"].includes(path)) {
            const page = await env.ASSETS.fetch(new Request(new URL("/admin/login.html", url)));
            const out = new Response(page.body, { status: 200, headers: page.headers });
            out.headers.set("cache-control", "no-store");
            out.headers.set("x-robots-tag", "noindex, nofollow");
            return out;
          }
          return new Response("Not authorised", { status: who.status, headers: { "cache-control": "no-store" } });
        }
        const res = await env.ASSETS.fetch(request);
        const out = new Response(res.body, res);
        out.headers.set("cache-control", "no-store");
        out.headers.set("x-robots-tag", "noindex, nofollow");
        return out;
      }
      if (path.startsWith("/api/admin/")) return admin(request, env, url);
      if (path.startsWith("/api/")) return publicApi(request, env, url);
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error(err && err.stack ? err.stack : err);
      return fail(500, "Something went wrong on the server.");
    }
  },
};

/* ------------------------------------------------------------------ */
/* Cloudflare Access login check (fails closed)                        */
/* ------------------------------------------------------------------ */
let certCache = { at: 0, keys: null };

const b64urlToBytes = (s) => {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

async function getCerts(team) {
  if (certCache.keys && Date.now() - certCache.at < 3600_000) return certCache.keys;
  const res = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("Could not load Access certs");
  const data = await res.json();
  certCache = { at: Date.now(), keys: data.keys || [] };
  return certCache.keys;
}

async function checkAccess(request, env) {
  const team = (env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/$/, "");
  const aud = env.ACCESS_AUD;
  if (!team || !aud || !env.ADMIN_EMAIL) return { ok: false, status: 503 };

  let token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) {
    const m = (request.headers.get("Cookie") || "").match(/(?:^|;\s*)CF_Authorization=([^;]+)/);
    token = m && m[1];
  }
  if (!token) return { ok: false, status: 401 };

  try {
    const [h, p, s] = token.split(".");
    const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
    const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
    if (header.alg !== "RS256") return { ok: false, status: 401 };

    let keys = await getCerts(team);
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      certCache.at = 0; // key rotation: refetch once
      keys = await getCerts(team);
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) return { ok: false, status: 401 };

    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(s), new TextEncoder().encode(`${h}.${p}`));
    if (!valid) return { ok: false, status: 401 };

    const now = Math.floor(Date.now() / 1000);
    const audOk = Array.isArray(payload.aud) ? payload.aud.includes(aud) : payload.aud === aud;
    if (!audOk || payload.iss !== `https://${team}` || !payload.exp || payload.exp < now) return { ok: false, status: 401 };
    const email = String(payload.email || "").toLowerCase();
    if (email !== env.ADMIN_EMAIL.toLowerCase()) return { ok: false, status: 403 };
    return { ok: true, email };
  } catch (e) {
    return { ok: false, status: 401 };
  }
}

async function authenticate(request, env) {
  const url = new URL(request.url);
  // Local development only: never active on a real hostname.
  if (env.DEV_BYPASS === "1" && (url.hostname === "localhost" || url.hostname === "127.0.0.1")) {
    return { ok: true, email: env.ADMIN_EMAIL, mode: "dev" };
  }
  const team = (env.ACCESS_TEAM_DOMAIN || "").trim();
  const aud = (env.ACCESS_AUD || "").trim();
  const accessOn = !!(team && aud && env.ADMIN_EMAIL);
  const passwordOn = passwordConfigured(env);
  if (!accessOn && !passwordOn) return { ok: false, status: 503 };

  if (accessOn) {
    const r = await checkAccess(request, env);
    if (r.ok) return { ...r, mode: "access" };
    if (!passwordOn) return r;
  }
  if (passwordOn && (await checkSession(request, env))) return { ok: true, email: env.ADMIN_EMAIL, mode: "password" };
  return { ok: false, status: 401 };
}

/* ------------------------------------------------------------------ */
/* Password sign-in (optional alternative to Cloudflare Access)        */
/* The password is a secret named ADMIN_PASSWORD that only you set in  */
/* the Cloudflare dashboard. Sessions are signed cookies that last 30  */
/* days; changing the password signs every device out.                 */
/* ------------------------------------------------------------------ */
const SESSION_DAYS = 30;
const COOKIE = "cv_admin";
const passwordConfigured = (env) => typeof env.ADMIN_PASSWORD === "string" && env.ADMIN_PASSWORD.length >= 10;

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function sessionKey(env) {
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("cv-admin-session|" + env.ADMIN_PASSWORD));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}
async function sign(env, text) {
  return hex(await crypto.subtle.sign("HMAC", await sessionKey(env), new TextEncoder().encode(text)));
}
function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function checkSession(request, env) {
  const m = (request.headers.get("Cookie") || "").match(new RegExp("(?:^|;\\s*)" + COOKIE + "=([0-9]+)\\.([0-9a-f]{64})"));
  if (!m) return false;
  if (parseInt(m[1], 10) < Math.floor(Date.now() / 1000)) return false;
  return sameBytes(await sign(env, "admin|" + m[1]), m[2]);
}

async function login(request, env, url) {
  if (request.method !== "POST") return fail(405, "Method not allowed");
  if (request.headers.get("x-requested-with") !== "admin") return fail(403, "Bad request origin");
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== url.host) return fail(403, "Bad request origin");
  if (!passwordConfigured(env)) return fail(503, "Password sign-in is not set up yet.");

  // Slow down guessing: 5 wrong tries per visitor, 40 in total, per 15 minutes.
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM login_attempts WHERE at < ?").bind(now - 900).run();
  const mine = await env.DB.prepare("SELECT COUNT(*) n FROM login_attempts WHERE ip=?").bind(ip).first();
  const all = await env.DB.prepare("SELECT COUNT(*) n FROM login_attempts").first();
  if (mine.n >= 5 || all.n >= 40) return fail(429, "Too many tries. Please wait 15 minutes and try again.");

  let body = {};
  try { body = await request.json(); } catch (e) {}
  const given = String(body.password || "");
  const a = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(given));
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(env.ADMIN_PASSWORD));
  const ok = sameBytes(hex(a), hex(b));
  if (!ok) {
    await env.DB.prepare("INSERT INTO login_attempts(ip,at) VALUES(?,?)").bind(ip, now).run();
    return fail(401, "That password is not right.");
  }
  const exp = String(now + SESSION_DAYS * 86400);
  const token = exp + "." + (await sign(env, "admin|" + exp));
  return json({ ok: true }, 200, {
    "cache-control": "no-store",
    "set-cookie": `${COOKIE}=${token}; Max-Age=${SESSION_DAYS * 86400}; Path=/; HttpOnly; Secure; SameSite=Strict`,
  });
}

function logout(request, url) {
  if (request.method !== "POST") return fail(405, "Method not allowed");
  if (request.headers.get("x-requested-with") !== "admin") return fail(403, "Bad request origin");
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== url.host) return fail(403, "Bad request origin");
  return json({ ok: true }, 200, {
    "cache-control": "no-store",
    "set-cookie": `${COOKIE}=; Max-Age=0; Path=/; HttpOnly; Secure; SameSite=Strict`,
  });
}

/* ------------------------------------------------------------------ */
/* Photos and sound stored in D1 (small pieces, base64), served here    */
/* ------------------------------------------------------------------ */
function toB64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64, out, offset) {
  const s = atob(b64);
  for (let i = 0; i < s.length; i++) out[offset + i] = s.charCodeAt(i);
  return s.length;
}

async function media(request, env, ctx, key) {
  if (!key || key.includes("..")) return new Response("Not found", { status: 404 });
  const hasRange = !!request.headers.get("range");
  const cache = caches.default;
  if (!hasRange && request.method === "GET") {
    const hit = await cache.match(request);
    if (hit) return hit;
  }
  const meta = await env.DB.prepare("SELECT content_type,size FROM media WHERE key=?").bind(key).first();
  if (!meta) return new Response("Not found", { status: 404 });
  const etag = `"${key}"`;
  const base = {
    "content-type": meta.content_type,
    etag,
    "cache-control": "public, max-age=86400", // a day: deleted photos disappear from caches within a day
    "accept-ranges": "bytes",
  };
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: base });

  const rows = await env.DB.prepare("SELECT data FROM media_chunks WHERE key=? ORDER BY idx").bind(key).all();
  const all = new Uint8Array(meta.size);
  let off = 0;
  for (const r of rows.results) off += fromB64(r.data, all, off);

  let status = 200, body = all, headers = { ...base };
  const m = (request.headers.get("range") || "").match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? parseInt(m[1], 10) : Math.max(0, meta.size - parseInt(m[2], 10));
    let end = m[1] && m[2] ? Math.min(parseInt(m[2], 10), meta.size - 1) : meta.size - 1;
    if (start >= meta.size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${meta.size}` } });
    body = all.subarray(start, end + 1);
    status = 206;
    headers["content-range"] = `bytes ${start}-${end}/${meta.size}`;
  }
  headers["content-length"] = String(body.length);
  const res = new Response(request.method === "HEAD" ? null : body, { status, headers });
  if (status === 200 && request.method === "GET") ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}

/* ------------------------------------------------------------------ */
/* Public API (read only)                                              */
/* ------------------------------------------------------------------ */
const mediaUrl = (key) => (!key ? null : key.startsWith("/") ? key : `/media/${key}`);
const cacheHdr = { "cache-control": "public, max-age=30, s-maxage=30" };

function shapePrint(r) {
  let sizes = [];
  try { sizes = JSON.parse(r.sizes || "[]"); } catch (e) {}
  return {
    num: r.num, title: r.title, location: r.location, caption: r.caption, story: r.story,
    sizes, image: mediaUrl(r.image_key), thumb: mediaUrl(r.thumb_key || r.image_key),
    width: r.width, height: r.height,
  };
}

async function publicApi(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return fail(405, "Method not allowed");
  const p = url.pathname;
  const db = env.DB;

  if (p === "/api/site") {
    const [s, h] = await Promise.all([
      db.prepare("SELECT key,value FROM settings").all(),
      db.prepare("SELECT image_key,alt FROM hero_slides WHERE active=1 ORDER BY sort_order,id").all(),
    ]);
    const settings = Object.fromEntries(s.results.map((r) => [r.key, r.value]));
    return json(
      {
        sound_default: settings.sound_default || "on",
        particles: settings.particles || "on",
        sound: settings.sound_key ? mediaUrl(settings.sound_key) : null,
        hero: h.results.map((r) => ({ image: mediaUrl(r.image_key), alt: r.alt })),
      },
      200, cacheHdr
    );
  }
  if (p === "/api/prints") {
    const r = await db.prepare("SELECT * FROM prints WHERE status='published' ORDER BY sort_order,id").all();
    return json({ prints: r.results.map(shapePrint) }, 200, cacheHdr);
  }
  const mg = p.match(/^\/api\/gallery\/([a-z-]+)$/);
  if (mg) {
    if (!COLLECTIONS.includes(mg[1])) return fail(404, "Unknown collection");
    const r = await db.prepare("SELECT * FROM gallery_photos WHERE collection=? AND active=1 ORDER BY sort_order,id").bind(mg[1]).all();
    return json({ photos: r.results.map((x) => ({ full: mediaUrl(x.image_key), thumb: mediaUrl(x.thumb_key || x.image_key), caption: x.caption })) }, 200, cacheHdr);
  }
  if (p === "/api/stories") {
    const r = await db.prepare("SELECT slug,title,location,summary,body,cover_key,published_on FROM stories WHERE status='published' ORDER BY published_on DESC,id DESC").all();
    return json({ stories: r.results.map((x) => ({ ...x, cover: mediaUrl(x.cover_key), cover_key: undefined })) }, 200, cacheHdr);
  }
  if (p === "/api/calendars") {
    const r = await db.prepare("SELECT kind,title,description,price_text,size_text,image_key FROM calendars WHERE status='published' ORDER BY sort_order,id").all();
    return json({ calendars: r.results.map((x) => ({ ...x, image: mediaUrl(x.image_key), image_key: undefined })) }, 200, cacheHdr);
  }
  return fail(404, "Not found");
}

/* ------------------------------------------------------------------ */
/* Admin API                                                           */
/* ------------------------------------------------------------------ */
async function admin(request, env, url) {
  const who = await authenticate(request, env);
  if (!who.ok) return fail(who.status, "Not authorised");

  const method = request.method;
  if (method !== "GET") {
    // CSRF guard: custom header cannot be sent cross-site without a CORS preflight, which we never allow.
    if (request.headers.get("x-requested-with") !== "admin") return fail(403, "Bad request origin");
    const origin = request.headers.get("origin");
    if (origin && new URL(origin).host !== url.host) return fail(403, "Bad request origin");
  }

  const p = url.pathname.replace(/^\/api\/admin/, "");
  const db = env.DB;
  const body = async () => { try { return await request.json(); } catch (e) { return {}; } };

  if (p === "/me" && method === "GET") {
    return json({ email: who.email, mode: who.mode, storage: !!env.DB }, 200, { "cache-control": "no-store" });
  }

  /* ---------- upload ---------- */
  if (p === "/upload" && method === "POST") return upload(request, env, url);

  /* ---------- prints ---------- */
  if (p === "/prints" && method === "GET") {
    const r = await db.prepare("SELECT * FROM prints ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, sort_order DESC, id DESC").all();
    return json({ prints: r.results.map((x) => ({ ...x, image: mediaUrl(x.image_key), thumb: mediaUrl(x.thumb_key || x.image_key) })) }, 200, { "cache-control": "no-store" });
  }
  let m = p.match(/^\/prints\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (method === "PATCH") {
      const b = await body();
      const sets = [], vals = [];
      const f = { title: 160, location: 160, caption: 400, story: 4000 };
      for (const k of Object.keys(f)) if (k in b) { sets.push(`${k}=?`); vals.push(clip(b[k], f[k]) || null); }
      if ("sizes" in b) {
        const arr = Array.isArray(b.sizes) ? b.sizes.map((s) => clip(s, 40)).filter(Boolean).slice(0, 8) : [];
        sets.push("sizes=?"); vals.push(JSON.stringify(arr));
      }
      if ("status" in b) {
        if (!PRINT_STATUS.includes(b.status)) return fail(400, "Bad status");
        sets.push("status=?"); vals.push(b.status);
      }
      if ("sort_order" in b) { sets.push("sort_order=?"); vals.push(parseInt(b.sort_order, 10) || 0); }
      if (!sets.length) return fail(400, "Nothing to update");
      sets.push("updated_at=CURRENT_TIMESTAMP");
      await db.prepare(`UPDATE prints SET ${sets.join(",")} WHERE id=?`).bind(...vals, id).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      const row = await db.prepare("SELECT image_key,thumb_key FROM prints WHERE id=?").bind(id).first();
      if (row) await removeKeys(env, [row.image_key, row.thumb_key]);
      await db.prepare("DELETE FROM prints WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }

  /* ---------- hero ---------- */
  if (p === "/hero" && method === "GET") {
    const r = await db.prepare("SELECT * FROM hero_slides ORDER BY sort_order,id").all();
    return json({ slides: r.results.map((x) => ({ ...x, image: mediaUrl(x.image_key) })) }, 200, { "cache-control": "no-store" });
  }
  m = p.match(/^\/hero\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (method === "PATCH") {
      const b = await body();
      const sets = [], vals = [];
      if ("alt" in b) { sets.push("alt=?"); vals.push(clip(b.alt, 200) || null); }
      if ("active" in b) { sets.push("active=?"); vals.push(b.active ? 1 : 0); }
      if ("sort_order" in b) { sets.push("sort_order=?"); vals.push(parseInt(b.sort_order, 10) || 0); }
      if (!sets.length) return fail(400, "Nothing to update");
      await db.prepare(`UPDATE hero_slides SET ${sets.join(",")} WHERE id=?`).bind(...vals, id).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      const row = await db.prepare("SELECT image_key FROM hero_slides WHERE id=?").bind(id).first();
      if (row) await removeKeys(env, [row.image_key]);
      await db.prepare("DELETE FROM hero_slides WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }

  /* ---------- gallery ---------- */
  if (p === "/gallery" && method === "GET") {
    const c = url.searchParams.get("collection");
    if (!COLLECTIONS.includes(c)) return fail(400, "Unknown collection");
    const r = await db.prepare("SELECT * FROM gallery_photos WHERE collection=? ORDER BY sort_order,id").bind(c).all();
    return json({ photos: r.results.map((x) => ({ ...x, image: mediaUrl(x.image_key), thumb: mediaUrl(x.thumb_key || x.image_key) })) }, 200, { "cache-control": "no-store" });
  }
  m = p.match(/^\/gallery\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (method === "PATCH") {
      const b = await body();
      const sets = [], vals = [];
      if ("caption" in b) { sets.push("caption=?"); vals.push(clip(b.caption, 300) || null); }
      if ("active" in b) { sets.push("active=?"); vals.push(b.active ? 1 : 0); }
      if ("sort_order" in b) { sets.push("sort_order=?"); vals.push(parseInt(b.sort_order, 10) || 0); }
      if (!sets.length) return fail(400, "Nothing to update");
      await db.prepare(`UPDATE gallery_photos SET ${sets.join(",")} WHERE id=?`).bind(...vals, id).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      const row = await db.prepare("SELECT image_key,thumb_key FROM gallery_photos WHERE id=?").bind(id).first();
      if (row) await removeKeys(env, [row.image_key, row.thumb_key]);
      await db.prepare("DELETE FROM gallery_photos WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }

  /* ---------- calendars ---------- */
  if (p === "/calendars" && method === "GET") {
    const r = await db.prepare("SELECT * FROM calendars ORDER BY sort_order,id").all();
    return json({ calendars: r.results.map((x) => ({ ...x, image: mediaUrl(x.image_key) })) }, 200, { "cache-control": "no-store" });
  }
  m = p.match(/^\/calendars\/(\d+)$/);
  if (m && method === "PATCH") {
    const b = await body();
    const sets = [], vals = [];
    const f = { title: 160, description: 1500, price_text: 80, size_text: 120 };
    for (const k of Object.keys(f)) if (k in b) { sets.push(`${k}=?`); vals.push(clip(b[k], f[k]) || null); }
    if ("status" in b) {
      if (!GENERIC_STATUS.includes(b.status)) return fail(400, "Bad status");
      sets.push("status=?"); vals.push(b.status);
    }
    if (!sets.length) return fail(400, "Nothing to update");
    sets.push("updated_at=CURRENT_TIMESTAMP");
    await db.prepare(`UPDATE calendars SET ${sets.join(",")} WHERE id=?`).bind(...vals, Number(m[1])).run();
    return json({ ok: true });
  }

  /* ---------- stories ---------- */
  if (p === "/stories" && method === "GET") {
    const r = await db.prepare("SELECT * FROM stories ORDER BY id DESC").all();
    return json({ stories: r.results.map((x) => ({ ...x, cover: mediaUrl(x.cover_key) })) }, 200, { "cache-control": "no-store" });
  }
  if (p === "/stories" && method === "POST") {
    const b = await body();
    const title = clip(b.title, 160);
    if (!title) return fail(400, "A story needs a title");
    const slug = (title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "story") + "-" + Date.now().toString(36);
    const r = await db.prepare("INSERT INTO stories(slug,title,location,summary,body,status,published_on) VALUES(?,?,?,?,?,?,date('now'))")
      .bind(slug, title, clip(b.location, 160), clip(b.summary, 500), clip(b.body, 20000), "draft").run();
    return json({ ok: true, id: r.meta.last_row_id });
  }
  m = p.match(/^\/stories\/(\d+)$/);
  if (m) {
    const id = Number(m[1]);
    if (method === "PATCH") {
      const b = await body();
      const sets = [], vals = [];
      const f = { title: 160, location: 160, summary: 500, body: 20000 };
      for (const k of Object.keys(f)) if (k in b) { sets.push(`${k}=?`); vals.push(clip(b[k], f[k]) || null); }
      if ("status" in b) {
        if (!GENERIC_STATUS.includes(b.status)) return fail(400, "Bad status");
        sets.push("status=?"); vals.push(b.status);
      }
      if (!sets.length) return fail(400, "Nothing to update");
      await db.prepare(`UPDATE stories SET ${sets.join(",")} WHERE id=?`).bind(...vals, id).run();
      return json({ ok: true });
    }
    if (method === "DELETE") {
      const row = await db.prepare("SELECT cover_key FROM stories WHERE id=?").bind(id).first();
      if (row) await removeKeys(env, [row.cover_key]);
      await db.prepare("DELETE FROM stories WHERE id=?").bind(id).run();
      return json({ ok: true });
    }
  }

  /* ---------- settings ---------- */
  if (p === "/settings" && method === "GET") {
    const r = await db.prepare("SELECT key,value FROM settings").all();
    return json({ settings: Object.fromEntries(r.results.map((x) => [x.key, x.value])) }, 200, { "cache-control": "no-store" });
  }
  if (p === "/settings" && method === "PUT") {
    const b = await body();
    for (const k of Object.keys(b)) {
      if (!SETTING_KEYS.includes(k)) continue;
      let v = String(b[k] ?? "");
      if (k !== "sound_key") v = v === "off" ? "off" : "on";
      if (k === "sound_key" && v) {
        if (v.startsWith("/") || v.includes("..") || !v.startsWith("sound/")) return fail(400, "Bad sound file");
      }
      await db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(k, v).run();
    }
    return json({ ok: true });
  }

  return fail(404, "Not found");
}

/* Delete uploaded files from the database. Original site files (keys starting with "/") are never touched. */
async function removeKeys(env, keys) {
  const list = keys.filter((k) => k && !k.startsWith("/"));
  for (const k of list) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM media_chunks WHERE key=?").bind(k),
      env.DB.prepare("DELETE FROM media WHERE key=?").bind(k),
    ]);
  }
}

/* ------------------------------------------------------------------ */
/* Uploads                                                             */
/* ------------------------------------------------------------------ */
const rand = () => Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);

async function putFile(env, folder, file, types, max) {
  const ext = types[file.type];
  if (!ext) throw new Error("Unsupported file type: " + (file.type || "unknown"));
  if (file.size > max) throw new Error("File is too large");
  const key = `${folder}/${rand()}.${ext}`;
  const buf = new Uint8Array(await file.arrayBuffer());
  const pieces = Math.max(1, Math.ceil(buf.length / CHUNK));
  for (let i = 0; i < pieces; i += 8) {
    const batch = [];
    for (let j = i; j < Math.min(pieces, i + 8); j++) {
      batch.push(env.DB.prepare("INSERT INTO media_chunks(key,idx,data) VALUES(?,?,?)").bind(key, j, toB64(buf.subarray(j * CHUNK, (j + 1) * CHUNK))));
    }
    await env.DB.batch(batch);
  }
  // The photo only becomes visible once this row exists, so a half-finished upload never shows up.
  await env.DB.prepare("INSERT INTO media(key,content_type,size) VALUES(?,?,?)").bind(key, file.type, buf.length).run();
  return key;
}

async function upload(request, env, url) {
  const kind = url.searchParams.get("kind");
  const form = await request.formData();
  const full = form.get("full");
  const thumb = form.get("thumb");
  const db = env.DB;
  if (!(full instanceof File)) return fail(400, "No file received");

  try {
    if (kind === "sound") {
      const key = await putFile(env, "sound", full, SOUND_TYPES, MAX_SOUND);
      return json({ ok: true, key });
    }
    const fullKey = await putFile(env, kind === "print" ? "prints" : kind, full, IMAGE_TYPES, MAX_IMAGE);
    const thumbKey = thumb instanceof File ? await putFile(env, kind === "print" ? "prints" : kind, thumb, IMAGE_TYPES, MAX_IMAGE) : null;
    const w = parseInt(form.get("width"), 10) || null;
    const h = parseInt(form.get("height"), 10) || null;

    if (kind === "print") {
      const last = await db.prepare("SELECT MAX(CAST(num AS INTEGER)) n FROM prints").first();
      const num = String(((last && last.n) || 0) + 1).padStart(3, "0");
      const top = await db.prepare("SELECT MAX(sort_order) s FROM prints").first();
      const r = await db.prepare("INSERT INTO prints(num,sizes,image_key,thumb_key,width,height,status,sort_order) VALUES(?,?,?,?,?,?,'pending',?)")
        .bind(num, JSON.stringify(["16 × 20 in", "24 × 36 in", "30 × 45 in"]), fullKey, thumbKey, w, h, ((top && top.s) || 0) + 1).run();
      return json({ ok: true, id: r.meta.last_row_id, num });
    }
    if (kind === "hero") {
      const top = await db.prepare("SELECT MAX(sort_order) s FROM hero_slides").first();
      await db.prepare("INSERT INTO hero_slides(image_key,sort_order) VALUES(?,?)").bind(fullKey, ((top && top.s) || 0) + 1).run();
      return json({ ok: true });
    }
    if (kind === "gallery") {
      const c = url.searchParams.get("collection");
      if (!COLLECTIONS.includes(c)) return fail(400, "Unknown collection");
      const top = await db.prepare("SELECT MAX(sort_order) s FROM gallery_photos WHERE collection=?").bind(c).first();
      await db.prepare("INSERT INTO gallery_photos(collection,image_key,thumb_key,caption,sort_order) VALUES(?,?,?,?,?)")
        .bind(c, fullKey, thumbKey, clip(form.get("caption"), 300), ((top && top.s) || 0) + 1).run();
      return json({ ok: true });
    }
    if (kind === "calendar") {
      const id = parseInt(url.searchParams.get("id"), 10);
      if (!id) return fail(400, "Missing calendar id");
      const old = await db.prepare("SELECT image_key FROM calendars WHERE id=?").bind(id).first();
      await db.prepare("UPDATE calendars SET image_key=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(fullKey, id).run();
      if (old) await removeKeys(env, [old.image_key]);
      return json({ ok: true });
    }
    if (kind === "story") {
      const id = parseInt(url.searchParams.get("id"), 10);
      if (!id) return fail(400, "Missing story id");
      await db.prepare("UPDATE stories SET cover_key=? WHERE id=?").bind(fullKey, id).run();
      return json({ ok: true });
    }
    return fail(400, "Unknown upload type");
  } catch (e) {
    return fail(400, e.message || "Upload failed");
  }
}
