// "private window with tor" (like brave's): tor's own client (the official tor expert bundle, shipped in the
// windows setup; on linux the system's tor) as a socks proxy on a free local port. the tor window's session goes
// through it from the very first request: until tor is connected, pages simply don't load (nothing leaks around it)
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");

const st = { child: null, port: 0, progress: 0, ready: false, error: null, step: "Starting" };
let tell = () => {};

function exe() {
  const res = process.resourcesPath ?? "";
  const dev = path.join(__dirname, "..", "tor");
  const cands = process.platform === "win32" ? [path.join(res, "tor", "tor", "tor.exe"), path.join(res, "tor", "tor.exe"), path.join(dev, "tor", "tor.exe")] : [path.join(res, "tor", "tor", "tor"), path.join(dev, "tor", "tor"), "/usr/bin/tor", "/usr/local/bin/tor", "/usr/sbin/tor"];
  return cands.find((p) => {
    try {
      return fs.statSync(p).isFile();
    } catch {
      return false;
    }
  });
}

const status = () => ({ running: !!st.child, progress: st.progress, ready: st.ready, error: st.error, step: st.step, port: st.port });

function freePort() {
  return new Promise((ok, bad) => {
    const s = net.createServer();
    s.unref();
    s.on("error", bad);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });
}

/** starts tor (once) and points the session at it right away */
async function start({ dataDir, ses, emit }) {
  tell = () => emit(status());
  if (!st.port) st.port = await freePort();
  // the proxy first: nothing from this session goes out except through tor
  await ses.setProxy({ proxyRules: `socks5://127.0.0.1:${st.port}`, proxyBypassRules: "<-loopback>" });
  if (st.child) return status();
  const bin = exe();
  if (!bin) {
    st.error = process.platform === "win32" ? "Tor isn't part of this Eywa Chromium. Install the newest version from eywa.lol." : "Tor isn't installed. Install it with your package manager (sudo apt install tor) and open the window again.";
    tell();
    return status();
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const args = ["--SocksPort", `127.0.0.1:${st.port}`, "--DataDirectory", dataDir, "--ClientOnly", "1", "--Log", "notice stdout", "--__OwningControllerProcess", String(process.pid)];
  const geo = path.join(path.dirname(path.dirname(bin)), "data");
  if (fs.existsSync(path.join(geo, "geoip"))) args.push("--GeoIPFile", path.join(geo, "geoip"), "--GeoIPv6File", path.join(geo, "geoip6"));
  Object.assign(st, { progress: 0, ready: false, error: null, step: "Starting" });
  const child = spawn(bin, args, { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  st.child = child;
  tell();
  let buf = "";
  child.stdout.on("data", (d) => {
    buf += d.toString("utf8");
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      const b = /Bootstrapped (\d+)%[^:]*: (.*)$/.exec(line);
      if (b) {
        st.progress = Number(b[1]);
        st.ready = st.progress >= 100;
        st.step = b[2].trim();
        tell();
      }
      if (line.includes("[err]")) {
        st.error = line.split("[err]")[1].trim().slice(0, 200);
        tell();
      }
    }
  });
  child.on("error", (e) => {
    st.error = `Tor didn't start: ${e.message}`;
    tell();
  });
  child.on("exit", () => {
    if (!st.ready && !st.error) st.error = "Tor stopped while connecting.";
    st.child = null;
    st.ready = false;
    tell();
  });
  return status();
}

function stop() {
  try {
    st.child?.kill();
  } catch {}
  st.child = null;
}

/** a new circuit for new pages (tor's "new identity", the simple way: start tor again) */
async function restart(o) {
  stop();
  await new Promise((r) => setTimeout(r, 400));
  return start(o);
}

module.exports = { start, stop, restart, status };
