// eywa chromium's password manager: the same vault as eywa's (logins per site, "never for this site", save /
// fill / edit), kept in passwords.json in the profile. every password is encrypted with electron's safeStorage:
// windows' DPAPI (locked to your windows account) or the linux keyring. no keyring with real encryption (only
// chromium's "basic text" fallback) = eywa chromium doesn't keep passwords at all, rather than keeping them weakly.
const fs = require("fs");
const path = require("path");
const { safeStorage } = require("electron");

class Vault {
  constructor(dir) {
    this.file = path.join(dir, "passwords.json");
    this.d = { next: 0, logins: [], never: [] };
    try {
      const v = JSON.parse(fs.readFileSync(this.file, "utf8"));
      if (v && Array.isArray(v.logins)) this.d = { next: Number(v.next) || 0, logins: v.logins, never: Array.isArray(v.never) ? v.never : [] };
    } catch {
      /* none yet */
    }
  }
  /** can it keep passwords safely on this pc */
  ready() {
    // (tests only, never in a real install: the virtual screen of the tests has no keyring)
    if (process.env.EYWA_TEST_VAULT === "1" && !require("electron").app.isPackaged) {
      safeStorage.setUsePlainTextEncryption?.(true);
      return true;
    }
    if (!safeStorage.isEncryptionAvailable()) return false;
    if (process.platform === "linux" && safeStorage.getSelectedStorageBackend?.() === "basic_text") return false;
    return true;
  }
  save() {
    const tmp = this.file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(this.d), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
  seal(pass) {
    if (!this.ready()) throw new Error("There's no safe place for passwords on this PC (no system keyring).");
    return safeStorage.encryptString(String(pass)).toString("base64");
  }
  open(secret) {
    return safeStorage.decryptString(Buffer.from(String(secret), "base64"));
  }
  forSite(site) {
    return this.d.logins
      .filter((l) => l.site === site)
      .sort((a, b) => b.used - a.used)
      .map((l) => ({ id: l.id, user: l.user }));
  }
  isNever(site) {
    return this.d.never.includes(site);
  }
  /** null = known already, false = new, true = new password for a known user */
  check(site, user, pass) {
    const same = this.d.logins.filter((l) => l.site === site && l.user === user);
    if (!same.length) return false;
    if (
      same.some((l) => {
        try {
          return this.open(l.secret) === pass;
        } catch {
          return false;
        }
      })
    )
      return null;
    return true;
  }
  saveLogin(site, url, user, pass, defer = false) {
    const secret = this.seal(pass);
    const t = Date.now();
    const l = this.d.logins.find((x) => x.site === site && x.user === user);
    if (l) {
      l.secret = secret;
      l.used = t;
    } else {
      this.d.next += 1;
      this.d.logins.push({ id: this.d.next, site, url: String(url).slice(0, 500), user: String(user).slice(0, 200), secret, created: t, used: t });
    }
    this.d.never = this.d.never.filter((s) => s !== site);
    if (!defer) this.save();
  }
  never(site) {
    if (!this.d.never.includes(site)) this.d.never.push(site);
    this.save();
  }
  unnever(site) {
    this.d.never = this.d.never.filter((s) => s !== site);
    this.save();
  }
  take(id) {
    const l = this.d.logins.find((x) => x.id === Number(id));
    if (!l) throw new Error("that login is gone");
    l.used = Date.now();
    this.save();
    return { site: l.site, user: l.user, pass: this.open(l.secret) };
  }
  list() {
    const v = [...this.d.logins].sort((a, b) => a.site.localeCompare(b.site) || a.user.localeCompare(b.user));
    return { logins: v.map((l) => ({ id: l.id, site: l.site, url: l.url, user: l.user, created: l.created, used: l.used })), never: [...this.d.never] };
  }
  reveal(id) {
    const l = this.d.logins.find((x) => x.id === Number(id));
    if (!l) throw new Error("that login is gone");
    return this.open(l.secret);
  }
  edit(id, user, pass) {
    const l = this.d.logins.find((x) => x.id === Number(id));
    if (!l) throw new Error("that login is gone");
    l.user = String(user).slice(0, 200);
    if (pass) l.secret = this.seal(pass);
    this.save();
  }
  delete(id) {
    this.d.logins = this.d.logins.filter((x) => x.id !== Number(id));
    this.save();
  }
}

/** rows of a csv file (quotes, "" inside quotes, newlines inside quotes) */
function csvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** logins from another browser's password export: [url, user, password] */
function csvLogins(text) {
  const rows = csvRows(String(text).replace(/^\uFEFF/, ""));
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  const col = (names) => head.findIndex((h) => names.includes(h));
  const u = col(["url", "login_uri", "website", "web site", "origin", "hostname"]);
  const p = col(["password", "login_password"]);
  const n = col(["username", "login_username", "user", "email", "login"]);
  if (u < 0 || p < 0) return [];
  return rows
    .slice(1)
    .map((r) => [String(r[u] ?? "").trim(), n >= 0 ? String(r[n] ?? "") : "", String(r[p] ?? "")])
    .filter(([url, , pass]) => url && pass)
    .slice(0, 20000);
}

/** eywa (the edge-webview one) moves to eywa chromium: its saved passwords come along, once. eywa keeps them in
 * passwords.json, each one locked with a key; that key is locked to your windows account (DPAPI), opened here with
 * eywa-native (on linux eywa kept the key as it is). nothing is ever written down unlocked on the way */
function importFromEywa(vault, oldDir, dataDir, native) {
  const flag = path.join(dataDir, "passwords-from-eywa.done");
  const file = path.join(oldDir, "passwords.json");
  const keyFile = path.join(oldDir, "passwords.key");
  if (fs.existsSync(flag) || !fs.existsSync(file) || !fs.existsSync(keyFile) || !vault.ready()) return 0;
  let key;
  const raw = fs.readFileSync(keyFile);
  if (process.platform === "win32") {
    if (!native?.dpapiUnprotect) return 0; // without eywa-native: next start, once it's there
    key = native.dpapiUnprotect(raw);
  } else key = raw;
  if (!key || key.length !== 32) return 0;
  const old = JSON.parse(fs.readFileSync(file, "utf8"));
  const { xchacha20poly1305 } = require("@noble/ciphers/chacha.js");
  let n = 0;
  for (const l of old.logins ?? []) {
    try {
      const b = Buffer.from(String(l.secret), "base64");
      const pass = Buffer.from(xchacha20poly1305(new Uint8Array(key), new Uint8Array(b.subarray(0, 24))).decrypt(new Uint8Array(b.subarray(24)))).toString("utf8");
      if (vault.d.logins.some((x) => x.site === l.site && x.user === l.user)) continue;
      vault.saveLogin(String(l.site), String(l.url ?? `https://${l.site}`), String(l.user ?? ""), pass, true);
      n++;
    } catch {
      /* that one stays behind */
    }
  }
  for (const site of old.never ?? []) if (typeof site === "string" && !vault.d.never.includes(site)) vault.d.never.push(site);
  vault.save();
  fs.writeFileSync(flag, String(Date.now()));
  return n;
}

module.exports = { Vault, csvLogins, importFromEywa };
