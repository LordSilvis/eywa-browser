// "pack extension" like chrome: a folder → name.crx (crx3, signed with rsa-sha256) and name.pem (the key, so the
// next pack keeps the same extension id). the zip inside is written here with node's zlib, no extra packages
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");

function files(dir, base = dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) files(p, base, out);
    else if (f.isFile()) out.push(p);
  }
  return out;
}

/** a plain zip (deflate) of a folder, paths relative to it */
function zipDir(dir) {
  const parts = [];
  const central = [];
  let off = 0;
  for (const p of files(dir)) {
    const name = Buffer.from(path.relative(dir, p).split(path.sep).join("/"), "utf8");
    const data = fs.readFileSync(p);
    const comp = zlib.deflateRawSync(data);
    const crc = zlib.crc32(data) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // utf-8 names
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comp.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, comp);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(0, 12);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(comp.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(name.length, 28);
    c.writeUInt32LE(off, 42);
    central.push(c, name);
    off += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  const n = central.length / 2;
  end.writeUInt16LE(n, 8);
  end.writeUInt16LE(n, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

// protobuf, just what crx3's header needs: length-delimited fields
function varint(n) {
  const b = [];
  while (n > 127) {
    b.push((n & 127) | 128);
    n = Math.floor(n / 128);
  }
  b.push(n);
  return Buffer.from(b);
}
const field = (no, buf) => Buffer.concat([varint(no * 8 + 2), varint(buf.length), buf]);

/** the extension id chrome gives this key: the first 16 bytes of sha256(public key), as letters a–p */
const idOf = (crxId) => [...crxId.toString("hex")].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join("");

/** pack `dir`; with `pemPath` reuse that key, else make one and write it next to the crx */
function pack(dir, pemPath) {
  if (!fs.existsSync(path.join(dir, "manifest.json"))) throw new Error("That folder has no manifest.json");
  JSON.parse(fs.readFileSync(path.join(dir, "manifest.json"), "utf8"));
  const out = path.resolve(dir) + ".crx";
  const pemOut = path.resolve(dir) + ".pem";
  let key;
  let newKey = false;
  if (pemPath) key = crypto.createPrivateKey(fs.readFileSync(pemPath));
  else {
    key = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    newKey = true;
  }
  const pub = crypto.createPublicKey(key).export({ type: "spki", format: "der" });
  const crxId = crypto.createHash("sha256").update(pub).digest().subarray(0, 16);
  const signedData = field(1, crxId);
  const zip = zipDir(dir);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(signedData.length, 0);
  const sig = crypto.sign("sha256", Buffer.concat([Buffer.from("CRX3 SignedData\x00", "binary"), len, signedData, zip]), key);
  const header = Buffer.concat([field(2, Buffer.concat([field(1, pub), field(2, sig)])), field(10000, signedData)]);
  const top = Buffer.alloc(12);
  top.write("Cr24", 0, "binary");
  top.writeUInt32LE(3, 4);
  top.writeUInt32LE(header.length, 8);
  fs.writeFileSync(out, Buffer.concat([top, header, zip]));
  if (newKey) fs.writeFileSync(pemOut, key.export({ type: "pkcs8", format: "pem" }), { mode: 0o600 });
  return { crx: out, pem: newKey ? pemOut : pemPath, id: idOf(crxId) };
}

module.exports = { pack, zipDir, idOf };

// ── installing a .crx / .zip someone drops on eywa://extensions ──
/** read protobuf length-delimited fields of one level: [field number, bytes][] */
function fieldsOf(buf) {
  const out = [];
  let i = 0;
  const vint = () => {
    let n = 0;
    let mul = 1;
    for (;;) {
      const b = buf[i++];
      n += (b & 127) * mul;
      if (b < 128) return n;
      mul *= 128;
    }
  };
  while (i < buf.length) {
    const key = vint();
    if ((key & 7) !== 2) break;
    const len = vint();
    out.push([Math.floor(key / 8), buf.subarray(i, i + len)]);
    i += len;
  }
  return out;
}
/** a crx3 file → its zip, the extension id and the public key (so the id stays the store's); a zip → itself */
function unwrap(buf) {
  if (buf.subarray(0, 4).toString("binary") !== "Cr24") return { zip: buf, id: null, key: null };
  const version = buf.readUInt32LE(4);
  if (version !== 3) throw new Error("Only CRX3 packages are supported");
  const hl = buf.readUInt32LE(8);
  const header = fieldsOf(buf.subarray(12, 12 + hl));
  const signed = header.find(([f]) => f === 10000)?.[1];
  const crxId = signed ? fieldsOf(signed).find(([f]) => f === 1)?.[1] : null;
  const id = crxId ? idOf(Buffer.from(crxId)) : null;
  let key = null;
  for (const [f, proof] of header) {
    if (f !== 2) continue;
    const pk = fieldsOf(proof).find(([n]) => n === 1)?.[1];
    if (pk && id && idOf(crypto.createHash("sha256").update(pk).digest().subarray(0, 16)) === id) key = Buffer.from(pk).toString("base64");
  }
  return { zip: buf.subarray(12 + hl), id, key };
}
/** unpack into `dest` (never outside it), give manifest.json the key. returns the manifest */
function unpackTo(buf, dest) {
  const AdmZip = require("adm-zip");
  const { zip, key } = unwrap(buf);
  const z = new AdmZip(Buffer.from(zip));
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  const root = path.resolve(dest) + path.sep;
  for (const e of z.getEntries()) {
    const to = path.resolve(dest, e.entryName);
    if (!to.startsWith(root)) throw new Error("The package has files outside its folder");
    if (e.isDirectory) fs.mkdirSync(to, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, e.getData());
    }
  }
  const mp = path.join(dest, "manifest.json");
  if (!fs.existsSync(mp)) throw new Error("That package has no manifest.json");
  const manifest = JSON.parse(fs.readFileSync(mp, "utf8").replace(/^\uFEFF/, ""));
  if (key && !manifest.key) {
    manifest.key = key;
    fs.writeFileSync(mp, JSON.stringify(manifest, null, 2));
  }
  return manifest;
}

module.exports.unwrap = unwrap;
module.exports.unpackTo = unpackTo;
