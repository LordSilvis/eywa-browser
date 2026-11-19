//! ambient mode: a playing video lights up the page around it with its own colours (like youtube's
//! "ambient mode", but on every site), and eywa's frame glows along with it.
//! a small script in every page draws the video, tiny and very blurred, in a ring around the player.
//! the frame asks the active tab for the video's colour now and then (window.__eywaTint)

/// runs in every page before its own scripts. `__eywaAmbient(true/false)` switches it
pub const JS: &str = r#"(function(){
if (window.top !== window || window.__eywaAmbient) return;
var on = false, box = null, cv = null, ctx = null, vid = null, raf = 0, last = 0, lastTint = 0;
var probe = document.createElement('canvas'); probe.width = 8; probe.height = 8;
var pctx = null; try { pctx = probe.getContext('2d', { willReadFrequently: true }); } catch (e) {}
function pick() {
  var best = null, area = 0;
  var vs = document.getElementsByTagName('video');
  for (var i = 0; i < vs.length; i++) {
    var v = vs[i];
    if (v.readyState < 2 || v.paused || v.ended) continue;
    var r = v.getBoundingClientRect();
    if (r.width < 240 || r.height < 135 || r.bottom < 0 || r.top > innerHeight) continue;
    var a = r.width * r.height;
    if (a > area) { area = a; best = v; }
  }
  return best;
}
function make() {
  box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483000;opacity:0;transition:opacity .8s ease;box-sizing:border-box;' +
    '-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude;';
  cv = document.createElement('canvas');
  cv.width = 48; cv.height = 27;
  cv.style.cssText = 'position:absolute;filter:blur(48px) saturate(1.5) brightness(1.15);';
  box.appendChild(cv);
  ctx = cv.getContext('2d');
  (document.body || document.documentElement).appendChild(box);
}
function hide() {
  if (box) box.style.opacity = '0';
  window.__eywaTint = '';
}
function frame(t) {
  raf = requestAnimationFrame(frame);
  if (t - last < 66) return; // ~15 times a second is plenty for a glow
  last = t;
  if (document.hidden || document.fullscreenElement) return hide();
  vid = pick();
  if (!vid) return hide();
  if (!box || !box.isConnected) make();
  var r = vid.getBoundingClientRect();
  var pad = Math.round(Math.min(r.width, r.height) * 0.34);
  box.style.left = (r.left - pad) + 'px';
  box.style.top = (r.top - pad) + 'px';
  box.style.width = (r.width + pad * 2) + 'px';
  box.style.height = (r.height + pad * 2) + 'px';
  box.style.padding = pad + 'px';
  // the picture reaches a bit past the video; the blur fades it out before the edge of the glow
  var reach = Math.round(pad * 0.45);
  cv.style.left = cv.style.top = (pad - reach) + 'px';
  cv.style.width = (r.width + reach * 2) + 'px';
  cv.style.height = (r.height + reach * 2) + 'px';
  try { ctx.drawImage(vid, 0, 0, cv.width, cv.height); } catch (e) { return hide(); }
  box.style.opacity = '0.65';
  // the video's colour for eywa's frame, twice a second (a video from another site can't be read: then none)
  if (pctx && t - lastTint > 500) {
    lastTint = t;
    try {
      pctx.drawImage(vid, 0, 0, 8, 8);
      var d = pctx.getImageData(0, 0, 8, 8).data, rr = 0, g = 0, b = 0;
      for (var i = 0; i < d.length; i += 4) { rr += d[i]; g += d[i + 1]; b += d[i + 2]; }
      var n = d.length / 4;
      window.__eywaTint = 'rgb(' + Math.round(rr / n) + ',' + Math.round(g / n) + ',' + Math.round(b / n) + ')';
    } catch (e) { window.__eywaTint = ''; }
  }
}
window.__eywaAmbient = function (v) {
  on = !!v;
  cancelAnimationFrame(raf);
  if (on) raf = requestAnimationFrame(frame);
  else { hide(); if (box) { box.remove(); box = null; } }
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
