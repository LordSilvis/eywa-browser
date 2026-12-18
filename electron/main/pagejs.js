// the scripts eywa puts into every website (the same ones as the tauri version, see tools/pagejs.py):
// ambient mode, the window.open fixes, the equalizer, eywa's pop-up question, "download" links, the media hub,
// "turn off your ad blocker" boxes, fingerprint noise, the comet cursor, languages, gpc
const JS = require("./pagejs.json");

function eqConfig(custom) {
  const e = custom?.eq ?? {};
  const bands = Array.from({ length: 10 }, (_, i) => Math.min(15, Math.max(-15, Number(e.bands?.[i]) || 0)));
  return { on: !!e.on, bands, gain: Math.min(4, Math.max(0, Number.isFinite(Number(e.gain)) ? Number(e.gain) : 1)) };
}

function cursorJs(custom) {
  const own = typeof custom.cursorImg === "string" && custom.cursorImg.startsWith("data:image/png;base64,") && custom.cursorImg.length < 60000 && !/["\\]/.test(custom.cursorImg) ? custom.cursorImg : null;
  const x = Math.min(31, Number(custom.cursorX ?? 2));
  const y = Math.min(31, Number(custom.cursorY ?? 2));
  const [a, b, ax, ay, bx, by] = own ? [own, own, x, y, x, y] : [JS.CURSOR_COMET, JS.CURSOR_COMET_HAND, 7, 7, 7, 7];
  const css = `body{cursor:url("${a}") ${ax} ${ay},auto}a[href],button,[role=button],summary,label,select{cursor:url("${b}") ${bx} ${by},pointer}input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,[contenteditable=""],[contenteditable=true]{cursor:text}`;
  return `(function(){var s=document.createElement('style');s.textContent=${JSON.stringify(css)};(document.head||document.documentElement).appendChild(s);document.addEventListener('DOMContentLoaded',function(){document.head&&document.head.appendChild(s)})})();`;
}

const CTX_IMG = `document.addEventListener('contextmenu',function(e){try{var s='',x=e.clientX,y=e.clientY;var pick=function(el){if(!el||!el.tagName)return '';var t=el.tagName;if(t==='IMG')return el.currentSrc||el.src||'';if(t==='VIDEO'&&el.poster)return el.poster;if(t==='PICTURE'){var im=el.querySelector('img');return im?(im.currentSrc||im.src||''):''}var b=getComputedStyle(el).backgroundImage;if(b&&b!=='none'){var m=/url\\(\\s*['"]?([^'")]+)['"]?\\s*\\)/.exec(b);if(m&&!/^data:image\\/svg/.test(m[1])){var r=el.getBoundingClientRect();if(r.width>=24&&r.height>=24){try{return new URL(m[1],location.href).href}catch(_){}}}}return ''};var l=document.elementsFromPoint(x,y);for(var i=0;i<l.length&&i<40&&!s;i++){var el=l[i];if(el===document.body||el===document.documentElement)break;s=pick(el)}window.__eywaCtxImg=s.length<4e6?s:''}catch(_){window.__eywaCtxImg=''}},true);`;

/** everything a website gets before its own scripts, for the current settings */
function pageInit(s) {
  const c = s.custom ?? {};
  let js = `window.__eywaAmbientStart=${c.ambient === true};${JS.AMBIENT_JS}`;
  js += JS.OPEN_FIX_JS;
  js += JS.EQ_JS.replace("__CFG__", JSON.stringify(eqConfig(c)));
  js += JS.POPUP_JS;
  js += JS.DL_JS;
  js += JS.MEDIA_JS;
  if (c.cursor === true) js += cursorJs(c);
  if (s.shields) js += JS.ADWALL_JS;
  if (s.shields && s.block_fingerprinting) js += JS.FARBLE_JS.replace("__OFF__", JSON.stringify(s.shields_off ?? []));
  const langs = (s.languages ?? []).map((l) => String(l).trim()).filter((l) => /^[A-Za-z0-9-]+$/.test(l));
  if (langs.length) js += `try{var L=${JSON.stringify(langs)};Object.defineProperty(Navigator.prototype,'languages',{get:function(){return L.slice()},configurable:true});Object.defineProperty(Navigator.prototype,'language',{get:function(){return L[0]},configurable:true})}catch(e){};`;
  if (s.gpc !== false) js += "try{Object.defineProperty(Navigator.prototype,'globalPrivacyControl',{get:()=>true,configurable:true})}catch(e){};";
  if (c.dnt === true) js += "try{Object.defineProperty(Navigator.prototype,'doNotTrack',{get:()=>'1',configurable:true})}catch(e){};";
  js += CTX_IMG;
  if (s.focus_ring) js += "(function(){var s=document.createElement('style');s.textContent=':focus{outline:2px solid #4c9dff!important;outline-offset:2px!important;border-radius:2px}';(document.head||document.documentElement).appendChild(s);document.addEventListener('DOMContentLoaded',function(){document.head&&document.head.appendChild(s)})})();";
  return js;
}

module.exports = { pageInit, eqConfig, PAGE_TEXT_JS: JS.PAGE_TEXT_JS, PW_JS: JS.PW_JS };
