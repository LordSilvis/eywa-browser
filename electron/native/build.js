// builds eywa-native (rust → node addon) and puts it at native/eywa-native.node, where eywa chromium looks for it.
// needs rust (rustup.rs), the same as for eywa itself. run: npm run native
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const dir = __dirname;
const target = path.join(dir, "target");
execFileSync("cargo", ["build", "--release"], { cwd: dir, stdio: "inherit", env: { ...process.env, CARGO_TARGET_DIR: process.env.CARGO_TARGET_DIR || target } });
const out = path.join(process.env.CARGO_TARGET_DIR || target, "release");
const name = process.platform === "win32" ? "eywa_native.dll" : process.platform === "darwin" ? "libeywa_native.dylib" : "libeywa_native.so";
fs.copyFileSync(path.join(out, name), path.join(dir, "eywa-native.node"));
console.log("eywa-native.node ready");
