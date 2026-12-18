// sync between your pcs with code words (the very same chain as eywa's, src-tauri/src/sync.rs): bookmarks, the
// synced settings, and the open tabs of every pc ("tabs from other devices"). the words stay on your pcs; from them
// come an id for the chain, a password for eywa.lol and a key. everything is locked with that key
// (xchacha20-poly1305) before it leaves, so eywa.lol only keeps a blob it can't open
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const { net } = require("electron");

// (tests only, never in a real install: a local stand-in for eywa.lol)
const API = process.env.EYWA_SYNC_API && !require("electron").app.isPackaged ? process.env.EYWA_SYNC_API : "https://eywa.lol/api/browser/sync";
const LEN = 16;
const WORDS = fs
  .readFileSync(path.join(__dirname, "sync-words.txt"), "utf8")
  .split("\n")
  .map((w) => w.trim())
  .filter(Boolean);
const SYNCED_KEYS = ["search", "shields", "shields_off", "show_bookmarks_bar", "theme", "tabs", "show_stats", "show_home", "memory_saver", "site_theme", "block_cookie_banners", "compact", "workspaces", "panels", "show_sidebar", "animations", "strip_tracking", "ask_download", "custom", "profile"];
const DAY = 86_400_000;

const now = () => Date.now();
function newCode() {
  const raw = crypto.randomBytes(LEN * 2);
  return Array.from({ length: LEN }, (_, i) => WORDS[raw.readUInt16LE(i * 2) % WORDS.length]).join(" ");
}
function normalize(code) {
  const list = new Set(WORDS);
  const parts = String(code)
    .split(/[\s,-]+/)
    .filter(Boolean)
    .map((w) => w.toLowerCase());
  if (parts.length !== LEN) throw new Error(`A sync code has ${LEN} words, this one has ${parts.length}.`);
  const bad = parts.find((w) => !list.has(w));
  if (bad) throw new Error(`“${bad}” isn't one of the code words. Check the spelling.`);
  return parts.join(" ");
}
function derive(code) {
  const h = (tag) => crypto.createHash("sha256").update(tag).update(Buffer.from([0])).update(code).digest();
  return { id: h("eywa-sync-id").toString("hex"), auth: h("eywa-sync-auth").toString("hex"), key: h("eywa-sync-key") };
}
const cipher = () => require("@noble/ciphers/chacha.js").xchacha20poly1305;
function seal(k, plain) {
  const nonce = crypto.randomBytes(24);
  const ct = cipher()(new Uint8Array(k.key), new Uint8Array(nonce)).encrypt(new Uint8Array(plain));
  return Buffer.concat([nonce, Buffer.from(ct)]).toString("base64");
}
function open(k, data) {
  const raw = Buffer.from(String(data ?? ""), "base64");
  if (raw.length < 25) throw new Error("the synced data is broken");
  try {
    return Buffer.from(cipher()(new Uint8Array(k.key), new Uint8Array(raw.subarray(0, 24))).decrypt(new Uint8Array(raw.subarray(24))));
  } catch {
    throw new Error("this code doesn't open the synced data");
  }
}

function install({ store, dir, emitAll, browser }) {
  const file = path.join(dir, "sync.json");
  const load = () => {
    try {
      const v = JSON.parse(fs.readFileSync(file, "utf8"));
      return { code: null, settings_at: 0, removed: {}, rev: 0, last_sync: 0, last_error: null, device: "", others: {}, ...v };
    } catch {
      return { code: null, settings_at: 0, removed: {}, rev: 0, last_sync: 0, last_error: null, device: "", others: {} };
    }
  };
  const save = (s) => {
    fs.writeFileSync(file + ".tmp", JSON.stringify(s, null, 2), { mode: 0o600 });
    fs.renameSync(file + ".tmp", file);
  };
  const info = () => {
    const st = load();
    return { on: !!st.code, account: false, last: st.last_sync, error: st.last_error, busy };
  };
  const req = async (method, k, body) => {
    const r = await net.fetch(`${API}/${k.id}`, { method, headers: { "x-sync-auth": k.auth, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(25_000) }).catch((e) => {
      throw new Error(`eywa.lol didn't answer (${e?.message ?? e})`);
    });
    return r;
  };
  // this pc's open tabs, for the other pcs (websites only, never private tabs)
  const myTabs = () =>
    browser.tabs
      .filter((t) => !t.private && /^https?:\/\//.test(t.url ?? ""))
      .slice(0, 50)
      .map((t) => [String(t.url).slice(0, 1000), String(t.title ?? "").slice(0, 200)]);

  let busy = false;
  async function run() {
    const st = load();
    if (!st.code) throw new Error("sync is off");
    if (!st.device) st.device = crypto.randomBytes(8).toString("hex");
    const k = derive(st.code);
    const cutoff = now() - 60 * DAY;
    for (const [u, t] of Object.entries(st.removed)) if (t <= cutoff) delete st.removed[u];
    for (let round = 0; round < 3; round++) {
      const g = await req("GET", k);
      let rev = 0;
      let theirs = null;
      if (g.status === 403) throw new Error("This code belongs to another sync chain.");
      if (g.status === 200) {
        const v = await g.json();
        rev = Number(v.rev) || 0;
        theirs = JSON.parse(open(k, v.data).toString("utf8"));
      } else if (g.status !== 404) throw new Error(`eywa.lol answered ${g.status}`);

      // removed bookmarks: everyone's list together (newest time wins)
      const removed = { ...st.removed };
      for (const [u, at] of Object.entries(theirs?.removed ?? {})) removed[u] = Math.max(removed[u] ?? 0, Number(at) || 0);
      for (const [u, t] of Object.entries(removed)) if (t <= cutoff) delete removed[u];

      // bookmarks: both sides together, without the removed ones
      const mine = store.bookmarks();
      const seen = new Set(mine.map((b) => b.url));
      const add = [];
      for (const [u, title] of theirs?.bookmarks ?? []) {
        if (typeof u !== "string" || seen.has(u) || removed[u]) continue;
        seen.add(u);
        add.push([u, String(title ?? "")]);
      }
      const gone = mine.filter((b) => removed[b.url]);
      const marksChanged = add.length > 0 || gone.length > 0;
      if (add.length) store.addBookmarks(add);
      for (const b of gone) store.deleteBookmark(b.id);

      // settings: the side that changed them last wins
      let settingsChanged = false;
      let settingsAt = st.settings_at;
      const out = {};
      for (const key of SYNCED_KEYS) if (store.settings[key] !== undefined) out[key] = store.settings[key];
      if (theirs && Number(theirs.settings_at) > st.settings_at && theirs.settings && Object.keys(theirs.settings).length) {
        const merged = { ...store.settings };
        for (const [key, v] of Object.entries(theirs.settings)) {
          if (!SYNCED_KEYS.includes(key)) continue;
          merged[key] = v;
          out[key] = v;
        }
        store.settings = merged;
        store.saveSettings();
        settingsChanged = true;
        settingsAt = Number(theirs.settings_at);
      }

      // every pc's open tabs: theirs as they are (a month at most), this one's fresh
      const devices = {};
      for (const [id, d] of Object.entries(theirs?.devices ?? {})) if (d && Number(d.at) > now() - 30 * DAY) devices[id] = d;
      devices[st.device] = { name: os.hostname().slice(0, 60) || "PC", app: "Eywa Chromium", at: now(), tabs: myTabs() };

      // "send to your devices": tabs sent to a pc wait in its inbox until it syncs (a week at most)
      const inbox = {};
      for (const [id, list] of Object.entries(theirs?.inbox ?? {})) if (devices[id] && Array.isArray(list)) inbox[id] = list.filter((x) => Array.isArray(x) && /^https?:\/\//.test(x[0]) && Number(x[3]) > now() - 7 * DAY).slice(-50);
      for (const [to, url, title] of st.outbox ?? []) if (devices[to]) (inbox[to] ??= []).push([url, title, devices[st.device].name, now()]);
      const arrived = inbox[st.device] ?? [];
      delete inbox[st.device];
      const doc = { v: 1, settings_at: settingsAt, settings: out, bookmarks: store.bookmarks().map((b) => [b.url, b.title]), removed, devices, inbox };
      const p = await req("PUT", k, { rev, data: seal(k, Buffer.from(JSON.stringify(doc))) });
      if (p.status === 200) {
        const v = await p.json().catch(() => ({}));
        const others = { ...devices };
        delete others[st.device];
        save({ ...st, rev: Number(v.rev) || rev + 1, settings_at: settingsAt, removed, last_sync: now(), last_error: null, others, outbox: [] });
        for (const [url, title, from] of arrived) emitAll("tab-received", { url: String(url), title: String(title ?? ""), from: String(from ?? "") });
        if (marksChanged) emitAll("bookmarks", store.bookmarks());
        if (settingsChanged) emitAll("settings", store.settings);
        emitAll("sync-devices", others);
        return;
      }
      if (p.status === 409) continue;
      if (p.status === 403) throw new Error("This code belongs to another sync chain.");
      throw new Error(`eywa.lol answered ${p.status}`);
    }
    throw new Error("the other pcs kept changing things, try again in a moment");
  }
  async function round() {
    if (busy || !load().code) return;
    busy = true;
    emitAll("sync", { ...info(), busy: true });
    try {
      await run();
    } catch (e) {
      const st = load();
      if (st.code) save({ ...st, last_error: String(e?.message ?? e) });
    }
    busy = false;
    emitAll("sync", info());
  }
  // every few minutes, and a little after something synced changed here
  let soon = null;
  const kick = (ms = 4000) => {
    clearTimeout(soon);
    soon = setTimeout(round, ms);
  };
  setTimeout(round, 15_000);
  setInterval(round, 5 * 60_000).unref?.();

  return {
    kick,
    // bookmark and settings changes here, for the next round
    removedBookmark(url) {
      const st = load();
      if (!st.code) return;
      st.removed[url] = now();
      save(st);
      kick();
    },
    addedBookmark(url) {
      const st = load();
      if (!st.code) return;
      if (st.removed[url]) {
        delete st.removed[url];
        save(st);
      }
      kick();
    },
    touchedSettings() {
      const st = load();
      if (!st.code) return;
      st.settings_at = now();
      save(st);
      kick();
    },
    commands: {
      sync_status: () => info(),
      sync_new_code: () => newCode(),
      sync_code: () => load().code,
      sync_now: () => kick(0),
      sync_start: async ({ code }) => {
        const c = normalize(code);
        const st = load();
        // a pc that joins takes the chain's settings, it doesn't push its own over them
        save({ ...st, code: c, rev: 0, last_sync: 0, last_error: null, settings_at: 0 });
        try {
          busy = true;
          await run();
        } catch (e) {
          save({ ...load(), code: null });
          throw e;
        } finally {
          busy = false;
        }
        return info();
      },
      sync_stop: async ({ wipe }) => {
        const st = load();
        if (wipe && st.code) {
          const k = derive(st.code);
          await req("DELETE", k).catch(() => {});
        }
        save({ code: null, settings_at: 0, removed: {}, rev: 0, last_sync: 0, last_error: null, device: st.device, others: {} });
        emitAll("sync", info());
        emitAll("sync-devices", {});
      },
      // chromium's "send to your devices": goes out with the next sync round (a few seconds)
      sync_send_tab: ({ to, url, title }) => {
        const st = load();
        if (!st.code || !/^https?:\/\//.test(String(url))) throw new Error("sync is off");
        st.outbox = [...(st.outbox ?? []), [String(to), String(url), String(title ?? "").slice(0, 200)]].slice(-20);
        save(st);
        kick(1500);
        return true;
      },
      // "tabs from other devices": what the other pcs had open at their last sync
      sync_devices: () => {
        const st = load();
        if (!st.code) return [];
        return Object.entries(st.others ?? {})
          .map(([id, d]) => ({ id, name: String(d.name ?? "PC"), app: String(d.app ?? "Eywa"), at: Number(d.at) || 0, tabs: (Array.isArray(d.tabs) ? d.tabs : []).filter((t) => Array.isArray(t) && /^https?:\/\//.test(t[0])).map(([url, title]) => ({ url: String(url), title: String(title ?? "") })) }))
          .sort((a, b) => b.at - a.at);
      },
    },
  };
}

module.exports = { install, normalize, newCode, derive, seal, open };
