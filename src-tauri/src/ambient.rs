//! ambient mode: a playing video lights up the page around it with its own colours (like youtube's
//! "ambient mode", but on every site), and eywa's frame glows along with it.
//! a small script in every page (and every frame, for embedded players) reads the video's colour and draws the
//! video, tiny and very blurred, in a soft ring around the player (also on youtube).
//! the frame asks the active tab for the video's colour now and then (window.__eywaTint)

/// runs in every page before its own scripts. `__eywaAmbient(true/false)` switches it
pub const JS: &str = r#"(function(){
if (window.__eywaAmbient) return;
var top = window.top === window;
var host = location.hostname;
var on = false, box = null, ring = null, cv = null, ctx = null, raf = 0;
var mine = '', fromFrame = '', fromFrameAt = 0;
var probe = document.createElement('canvas'); probe.width = 16; probe.height = 9;
var pctx = null; try { pctx = probe.getContext('2d', { willReadFrequently: true }); } catch (e) {}
// the video you're watching: big enough, playing, and not a muted hover preview of a thumbnail
// (youtube plays those on the home page and in lists: they must never get the glow)
function pick() {
  var best = null, area = 0, vw = innerWidth * innerHeight;
  var vs = document.getElementsByTagName('video');
  for (var i = 0; i < vs.length; i++) {
    var v = vs[i];
    if (v.readyState < 2 || v.paused || v.ended) continue;
    var r = v.getBoundingClientRect();
    if (r.width < 240 || r.height < 135 || r.bottom < 0 || r.top > innerHeight) continue;
    if (v.closest('a,ytd-video-preview,#video-preview,ytd-thumbnail,ytd-moving-thumbnail-renderer')) continue;
    var a = r.width * r.height;
    if (v.muted && a < vw * 0.2) continue;
    if (a > area) { area = a; best = v; }
  }
  return best;
}
function publish() {
  if (top) window.__eywaTint = mine || (Date.now() - fromFrameAt < 2500 ? fromFrame : '');
}
// the video's colour: bright, colourful pixels count more than black bars and dark corners
function tint(v) {
  if (!pctx) return '';
  try {
    pctx.drawImage(v, 0, 0, 16, 9);
    var d = pctx.getImageData(0, 0, 16, 9).data, r = 0, g = 0, b = 0, w = 0;
    for (var i = 0; i < d.length; i += 4) {
      var x = d[i], y = d[i + 1], z = d[i + 2];
      var mx = Math.max(x, y, z), mn = Math.min(x, y, z);
      var k = (mx / 255) * (0.35 + (mx ? (mx - mn) / mx : 0)) + 0.02;
      r += x * k; g += y * k; b += z * k; w += k;
    }
    r /= w; g /= w; b /= w;
    // a little more colour, never pitch black
    var m = (r + g + b) / 3;
    r = m + (r - m) * 1.35; g = m + (g - m) * 1.35; b = m + (b - m) * 1.35;
    var lift = Math.max(0, 70 - Math.max(r, g, b));
    var c = function (n) { return Math.max(0, Math.min(255, Math.round(n + lift))); };
    return 'rgb(' + c(r) + ',' + c(g) + ',' + c(b) + ')';
  } catch (e) { return ''; } // a video from another site can't be read
}
function make() {
  box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  // a soft ring around the player, below the site's own bars and menus, lightening what's under it instead of covering it
  // (the outer layer fades out towards its edges, the inner one leaves the video itself alone)
  box.style.cssText = 'position:fixed;pointer-events:none;z-index:0;opacity:0;transition:opacity .9s ease;contain:strict;';
  ring = document.createElement('div');
  ring.style.cssText = 'position:absolute;inset:0;box-sizing:border-box;' +
    '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;';
  cv = document.createElement('canvas');
  cv.width = 32; cv.height = 18;
  cv.style.cssText = 'position:absolute;filter:blur(34px) saturate(1.4);will-change:transform;';
  ring.appendChild(cv);
  box.appendChild(ring);
  ctx = cv.getContext('2d');
  (document.body || document.documentElement).appendChild(box);
}
function hideGlow() { if (box) box.style.opacity = '0'; }
var lastRect = '';
function place(v) {
  var r = v.getBoundingClientRect();
  // nothing moved: no style writes, so the page doesn't lay itself out again
  var key = Math.round(r.left) + ',' + Math.round(r.top) + ',' + Math.round(r.width) + ',' + Math.round(r.height);
  if (key === lastRect) return;
  lastRect = key;
  var pad = Math.round(Math.min(r.width, r.height) * 0.22);
  box.style.left = (r.left - pad) + 'px';
  box.style.top = (r.top - pad) + 'px';
  box.style.width = (r.width + pad * 2) + 'px';
  box.style.height = (r.height + pad * 2) + 'px';
  ring.style.padding = pad + 'px';
  var fx = (pad / (r.width + pad * 2)) * 100, fy = (pad / (r.height + pad * 2)) * 100;
  var m = 'linear-gradient(90deg,transparent,#000 ' + fx + '%,#000 ' + (100 - fx) + '%,transparent),linear-gradient(180deg,transparent,#000 ' + fy + '%,#000 ' + (100 - fy) + '%,transparent)';
  if (box.__m !== m) {
    box.__m = m;
    box.style.webkitMaskImage = box.style.maskImage = m;
    box.style.webkitMaskComposite = 'source-in';
    box.style.maskComposite = 'intersect';
  }
  cv.style.left = cv.style.top = Math.round(pad * 0.4) + 'px';
  cv.style.width = (r.width + pad * 1.2) + 'px';
  cv.style.height = (r.height + pad * 1.2) + 'px';
}
var cur = null, timer = 0, lastDraw = 0, sent = '';
// cheap part, 3 times a second: which video is playing, and its colour now and then. nothing runs every frame
// unless a video's glow is actually on screen (before, every page and every little ad frame ran a loop on every
// frame the whole time ambient mode was on)
function check() {
  timer = setTimeout(check, 330);
  cur = document.hidden || document.fullscreenElement ? null : pick();
  var v = cur && !cur.paused ? cur : null;
  if (++check.n % 3 === 0) {
    var c = v ? tint(v) : '';
    // the frame only hears about a colour that really changed (each change makes it repaint its glow)
    if (c !== sent && (!c || !sent || far(c, sent))) {
      sent = c;
      mine = c;
      if (top) publish();
      else if (c) try { window.top.postMessage({ __eywaTint: c }, '*'); } catch (e) {}
    }
  }
  if (top && v) { if (!raf) { raf = setInterval(frame, 200); frame(); } }
  else { if (raf) { clearInterval(raf); raf = 0; } hideGlow(); }
}
check.n = 0;
function far(a, b) {
  var x = a.match(/\d+/g), y = b.match(/\d+/g);
  return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) > 36;
}
// only while a video glows: a new picture 5 times a second, nothing in between. before, this ran on every frame
// (60 a second) and asked the page where the player is each time, which made it lay itself out again and again:
// with a youtube video that was most of the cpu eywa used. the ring follows the player on scroll / resize instead
function frame() {
  var v = cur && cur.isConnected && !cur.paused ? cur : null;
  if (!v) { if (raf) { clearInterval(raf); raf = 0; } return hideGlow(); }
  if (!box || !box.isConnected) { make(); lastRect = ''; }
  place(v);
  try { ctx.drawImage(v, 0, 0, cv.width, cv.height); } catch (e) { return hideGlow(); }
  if (box.style.opacity !== '0.55') box.style.opacity = '0.55';
}
var follow = 0;
function refollow() { if (follow || !raf) return; follow = requestAnimationFrame(function () { follow = 0; if (cur && box) place(cur); }); }
if (top) { window.addEventListener('scroll', refollow, { passive: true, capture: true }); window.addEventListener('resize', refollow, { passive: true }); }
if (top) window.addEventListener('message', function (e) {
  var c = e.data && e.data.__eywaTint;
  if (typeof c === 'string' && /^rgb\(\d{1,3},\d{1,3},\d{1,3}\)$/.test(c)) { fromFrame = c; fromFrameAt = Date.now(); publish(); }
});
window.__eywaAmbient = function (v) {
  on = !!v;
  clearInterval(raf); raf = 0;
  clearTimeout(timer); timer = 0;
  // tiny frames (ads, buttons, trackers) can't hold a video worth glowing for: they stay out of it
  if (on && (top || (innerWidth >= 240 && innerHeight >= 135))) check();
  if (!on) { mine = ''; sent = ''; fromFrame = ''; if (top) window.__eywaTint = ''; if (box) { box.remove(); box = null; } }
};
window.__eywaAmbient(window.__eywaAmbientStart === true);
})();"#;

/// the script with the switch already set the way the settings say
pub fn script(on: bool) -> String {
    format!("window.__eywaAmbientStart={on};{JS}")
}

/// switch it in a page that's already open
pub fn toggle_js(on: bool) -> String {
    format!("window.__eywaAmbient&&window.__eywaAmbient({on})")
}

pub fn is_on(custom: &serde_json::Value) -> bool {
    custom.get("ambient").and_then(|v| v.as_bool()).unwrap_or(false)
}
