//! eywa browser.
//!
//! one window ("main"), no system title bar. inside it:
//!   "ui"       our browser chrome (tab sidebar, toolbar), a local page that covers the whole window
//!   "tab-<id>" one webview per tab, placed over the content area the ui measures; only the active one is shown
//!   "overlay"  a small local webview for popups that must sit above the page (address suggestions, shields, menu)
//! commands below only answer our own pages (ui, overlay, eywa:// tabs). websites can't call them.
mod account;
mod browser;
mod ambient;
mod clean;
mod ext;
mod import;
mod news;
mod passkeys;
mod passwords;
mod shields;
mod store;
mod switch;
mod sync;
mod tor;
mod win;
#[cfg(target_os = "linux")]
mod gtk;

use browser::{internal_page, label, resolve_input, Bounds, Browser};
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde_json::{json, Value};
use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    },
    time::Duration,
};
use store::{Settings, Store};
use tauri::{AppHandle, LogicalPosition, LogicalSize, Manager, State, Url, Webview, WebviewBuilder, WebviewUrl, WindowEvent};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::UpdaterExt;

type B<'a> = State<'a, Arc<Browser>>;
type R<T> = Result<T, String>;

/// a glance card is open (a click into the page closes it)
pub static GLANCE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// a portable eywa (for a usb stick): the exe has "portable" in its name, or a file called "portable" sits
/// next to it. then everything (settings, tabs, cookies, extensions) lives in "eywa-data" beside the exe
pub fn portable_dir() -> Option<std::path::PathBuf> {
    static P: Lazy<Option<std::path::PathBuf>> = Lazy::new(|| {
        let exe = std::env::current_exe().ok()?;
        let dir = exe.parent()?.to_path_buf();
        let named = exe.file_stem()?.to_string_lossy().to_lowercase().contains("portable");
        (named || dir.join("portable").exists()).then(|| dir.join("eywa-data"))
    });
    P.clone()
}

/// every webview: in the portable folder when portable (they all have to share one folder)
pub trait WebDir {
    fn web_dir(self) -> Self;
}
impl WebDir for WebviewBuilder<tauri::Wry> {
    fn web_dir(self) -> Self {
        let me = match START_ARGS.get() {
            Some(a) => self.additional_browser_args(a),
            None => self,
        };
        match portable_dir() {
            Some(d) => me.data_directory(d.join("webview")),
            None => me,
        }
    }
}

/// what every page gets before its own scripts: ambient mode (switched on / off later), your languages,
/// global privacy control, "save image" under links, the focus ring. windows adds it through WebView2, other
/// systems as tauri's initialization script
const CURSOR_COMET: &str = "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22t%22%20x1%3D%221%22%20y1%3D%221%22%20x2%3D%220%22%20y2%3D%220%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23a5c8ff%22%20stop-opacity%3D%220%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23cfe0ff%22%20stop-opacity%3D%22.95%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cpath%20d%3D%22M27%2023.5%20L9.6%206.6%20L6.6%209.6%20Z%22%20fill%3D%22url%28%23t%29%22%20stroke%3D%22%230b1020%22%20stroke-opacity%3D%22.35%22%20stroke-width%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M24%2027.5%20L10.2%209.2%20L9.2%2010.2%20Z%22%20fill%3D%22url%28%23t%29%22%20opacity%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M7%200.8%20C7.5%204.6%209.4%206.5%2013.2%207%20C9.4%207.5%207.5%209.4%207%2013.2%20C6.5%209.4%204.6%207.5%200.8%207%20C4.6%206.5%206.5%204.6%207%200.8%20Z%22%20fill%3D%22%23ffffff%22%20stroke%3D%22%230b1020%22%20stroke-width%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E";
const CURSOR_COMET_HAND: &str = "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2232%22%20height%3D%2232%22%20viewBox%3D%220%200%2032%2032%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22t%22%20x1%3D%221%22%20y1%3D%221%22%20x2%3D%220%22%20y2%3D%220%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23a5c8ff%22%20stop-opacity%3D%220%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23a5c8ff%22%20stop-opacity%3D%22.95%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%3Cpath%20d%3D%22M27%2023.5%20L9.6%206.6%20L6.6%209.6%20Z%22%20fill%3D%22url%28%23t%29%22%20stroke%3D%22%230b1020%22%20stroke-opacity%3D%22.35%22%20stroke-width%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M24%2027.5%20L10.2%209.2%20L9.2%2010.2%20Z%22%20fill%3D%22url%28%23t%29%22%20opacity%3D%22.6%22%2F%3E%3Cpath%20d%3D%22M7%200.2%20C7.5%204.6%209.4%206.5%2013.8%207%20C9.4%207.5%207.5%209.4%207%2013.8%20C6.5%209.4%204.6%207.5%200.2%207%20C4.6%206.5%206.5%204.6%207%200.2%20Z%22%20fill%3D%22%23cfe0ff%22%20stroke%3D%22%230b1020%22%20stroke-width%3D%221%22%20stroke-linejoin%3D%22round%22%2F%3E%3C%2Fsvg%3E";
/// the eywa cursor on web pages: the comet, or the picture you picked (a small png, 7/7 or its own hotspot)
fn cursor_js(custom: &serde_json::Value) -> String {
    let own = custom["cursorImg"].as_str().filter(|u| u.starts_with("data:image/png;base64,") && u.len() < 60_000 && !u.contains('"') && !u.contains('\\'));
    let (x, y) = (custom["cursorX"].as_u64().unwrap_or(2).min(31), custom["cursorY"].as_u64().unwrap_or(2).min(31));
    let (a, b, ax, ay, bx, by) = match own {
        Some(u) => (u, u, x, y, x, y),
        None => (CURSOR_COMET, CURSOR_COMET_HAND, 7, 7, 7, 7),
    };
    let css = format!(
        "body{{cursor:url(\"{a}\") {ax} {ay},auto}}a[href],button,[role=button],summary,label,select{{cursor:url(\"{b}\") {bx} {by},pointer}}input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]),textarea,[contenteditable=\"\"],[contenteditable=true]{{cursor:text}}"
    );
    let css = serde_json::to_string(&css).unwrap_or_else(|_| "\"\"".into());
    format!("(function(){{function a(){{if(document.getElementById('__eywa_cursor'))return;var s=document.createElement('style');s.id='__eywa_cursor';s.textContent={css};(document.head||document.documentElement).appendChild(s)}}if(document.documentElement)a();document.addEventListener('DOMContentLoaded',a)}})();")
}

/// fingerprinting protection, brave style ("farbling"): what canvas, audio and the cpu count tell a site is a tiny
/// bit different per site and per session. it looks normal, but it can't be used to recognise you across sites
const FARBLE_JS: &str = r#"(function(){try{if(window.__eywaFp)return;window.__eywaFp=1;var h=location.hostname.replace(/^www\./,'');var off=__OFF__;if(off.some(function(s){return h===s||h.endsWith('.'+s)}))return;
var k='__eywa_fp_seed';var seed;try{seed=sessionStorage.getItem(k)}catch(e){}if(!seed){seed=String(Math.floor(Math.random()*4294967295));try{sessionStorage.setItem(k,seed)}catch(e){}}
var x=0;for(var i=0;i<h.length;i++)x=(x*31+h.charCodeAt(i))|0;x=(x^Number(seed))>>>0;function rnd(){x^=x<<13;x>>>=0;x^=x>>>17;x^=x<<5;x>>>=0;return x/4294967296}
function mark(f,o){try{Object.defineProperty(f,'toString',{value:function(){return o.toString()},configurable:true})}catch(e){}return f}
function noise(d){var n=Math.min(10,Math.floor(d.length/4));var s=x;for(var j=0;j<n;j++){var p=Math.floor(rnd()*(d.length/4))*4;d[p]=d[p]^1}x=s}
var C=CanvasRenderingContext2D.prototype,gid=C.getImageData;C.getImageData=mark(function(){var r=gid.apply(this,arguments);try{noise(r.data)}catch(e){}return r},gid);
function copy(c){if(!c.width||!c.height||c.width*c.height>4e6)return c;var t=document.createElement('canvas');t.width=c.width;t.height=c.height;var g=t.getContext('2d');try{g.drawImage(c,0,0);var d=gid.call(g,0,0,t.width,t.height);noise(d.data);g.putImageData(d,0,0);return t}catch(e){return c}}
var H=HTMLCanvasElement.prototype,tdu=H.toDataURL,tb=H.toBlob;H.toDataURL=mark(function(){return tdu.apply(copy(this),arguments)},tdu);H.toBlob=mark(function(){return tb.apply(copy(this),arguments)},tb);
if(window.AudioBuffer){var gcd=AudioBuffer.prototype.getChannelData;var done=new WeakSet();AudioBuffer.prototype.getChannelData=mark(function(){var a=gcd.apply(this,arguments);try{if(!done.has(a)){done.add(a);for(var j=0;j<a.length;j+=97)a[j]+=(rnd()-.5)*1e-7}}catch(e){}return a},gcd)}
if(window.AnalyserNode){var gf=AnalyserNode.prototype.getFloatFrequencyData;AnalyserNode.prototype.getFloatFrequencyData=mark(function(a){gf.apply(this,arguments);try{for(var j=0;j<a.length;j+=7)a[j]+=(rnd()-.5)*.1}catch(e){}},gf)}
var hc=navigator.hardwareConcurrency;if(hc>2){var fake=2+Math.floor(rnd()*(hc-1));Object.defineProperty(Navigator.prototype,'hardwareConcurrency',{get:function(){return fake},configurable:true})}
}catch(e){}})();"#;

pub fn page_init_js(s: &store::Settings) -> String {
    let mut js = ambient::script(ambient::is_on(&s.custom));
    // window.open() with no address first and the address set afterwards (trading sites, payment pages do that):
    // a tab can't hand back a window, so a stand-in catches the address and opens the tab with it then
    js.push_str(OPEN_FIX_JS);
    // the equalizer (works like an extension: every page's sound goes through it while it's on)
    js.push_str(&EQ_JS.replace("__CFG__", &eq_config(&s.custom).to_string()));
    // pop-ups a page opens by itself (no click or key press right before): held back, eywa asks first
    js.push_str(POPUP_JS);
    js.push_str(DL_JS);
    js.push_str(MEDIA_JS);
    // the eywa cursor (make it yours): the comet as the pointer on websites too. no !important, so text fields keep
    // their text cursor and sites that draw their own keep theirs
    if s.custom["cursor"].as_bool() == Some(true) {
        js.push_str(&cursor_js(&s.custom));
    }
    // a site that says "turn off your ad blocker": eywa notices and asks if shields should go down for it
    if s.shields {
        js.push_str(ADWALL_JS);
    }
    // fingerprinting protection (like brave's): not on sites with shields down
    if s.shields && s.block_fingerprinting {
        let off = serde_json::to_string(&s.shields_off).unwrap_or_else(|_| "[]".into());
        js.push_str(&FARBLE_JS.replace("__OFF__", &off));
    }
    let langs = store::clean_languages(&s.languages);
    if !langs.is_empty() {
        let list = serde_json::to_string(&langs).unwrap_or_else(|_| "[]".into());
        js.push_str(&format!("try{{var L={list};Object.defineProperty(Navigator.prototype,'languages',{{get:function(){{return L.slice()}},configurable:true}});Object.defineProperty(Navigator.prototype,'language',{{get:function(){{return L[0]}},configurable:true}})}}catch(e){{}};"));
    }
    // passkeys: eywa's own list under the login field (windows lists them, windows hello signs in)
    js.push_str(passkeys::PAGE_JS);
    // eywa's password manager: sees sign-ins and login fields (only when saving passwords is on)
    if s.save_passwords {
        js.push_str(passwords::PAGE_JS);
    }
    if s.gpc {
        js.push_str("try{Object.defineProperty(Navigator.prototype,'globalPrivacyControl',{get:()=>true,configurable:true})}catch(e){};");
    }
    if s.custom["dnt"].as_bool() == Some(true) {
        js.push_str("try{Object.defineProperty(Navigator.prototype,'doNotTrack',{get:()=>'1',configurable:true})}catch(e){};");
    }
    // the picture under the mouse, also when it isn't a plain <img> on top: a picture under a see-through layer,
    // inside a link or a web component (shadow dom), an <svg> <image>, a video's poster, or a css background picture
    js.push_str("document.addEventListener('contextmenu',function(e){try{var s='',x=e.clientX,y=e.clientY;var pick=function(el){if(!el||!el.tagName)return '';var t=el.tagName;if(t==='IMG')return el.currentSrc||el.src||'';if(t==='image'||t==='IMAGE'){var h=el.href&&el.href.baseVal||el.getAttribute('href')||el.getAttribute('xlink:href')||'';try{return h?new URL(h,location.href).href:''}catch(_){return ''}}if(t==='VIDEO'&&el.poster)return el.poster;if(t==='PICTURE'){var im=el.querySelector('img');return im?(im.currentSrc||im.src||''):''}var b=getComputedStyle(el).backgroundImage;if(b&&b!=='none'){var m=/url\\(\\s*['\"]?([^'\")]+)['\"]?\\s*\\)/.exec(b);if(m&&!/^data:image\\/svg/.test(m[1])){var r=el.getBoundingClientRect();if(r.width>=24&&r.height>=24){try{return new URL(m[1],location.href).href}catch(_){}}}}return ''};var look=function(root,d){var l=root.elementsFromPoint(x,y);for(var i=0;i<l.length&&i<40&&!s;i++){var el=l[i];if(el===document.body||el===document.documentElement)break;s=pick(el);if(!s&&el.shadowRoot&&d<4&&el.shadowRoot.elementsFromPoint)look(el.shadowRoot,d+1)}};look(document,0);window.__eywaCtxImg=s.length<4e6?s:''}catch(_){window.__eywaCtxImg=''}},true);");
    if s.focus_ring {
        js.push_str("(function(){var s=document.createElement('style');s.textContent=':focus{outline:2px solid #4c9dff!important;outline-offset:2px!important;border-radius:2px}';(document.head||document.documentElement).appendChild(s);document.addEventListener('DOMContentLoaded',function(){document.head&&document.head.appendChild(s)})})();");
    }
    js
}

const OPEN_FIX_JS: &str = r#"(function(){if(window.__eywaOpen)return;window.__eywaOpen=1;var o=window.open;window.open=function(u,n,f){if(u&&String(u)!=='about:blank')return o.apply(window,arguments);var done=false;var go=function(x){if(done||!x)return;done=true;try{x=new URL(String(x),location.href).href}catch(e){}o.call(window,x,n&&n!=='_self'?n:'_blank',f)};var loc={assign:go,replace:go,reload:function(){},toString:function(){return'about:blank'}};Object.defineProperty(loc,'href',{get:function(){return'about:blank'},set:go});var doc={write:function(){},writeln:function(){},open:function(){return doc},close:function(){},body:{},head:{},title:''};var w={closed:false,opener:window,document:doc,focus:function(){},blur:function(){},close:function(){done=true;w.closed=true},postMessage:function(){},addEventListener:function(){},removeEventListener:function(){}};Object.defineProperty(w,'location',{get:function(){return loc},set:go});setTimeout(function(){if(!done&&!w.closed){}},0);return w}})();"#;

/// which social sites may not load on other sites (settings → shields → social media; all allowed by default, like brave)
pub struct SocialBlocks {
    facebook: bool,
    x: bool,
    linkedin: bool,
}
pub fn social_blocks(custom: &Value) -> SocialBlocks {
    let s = &custom["social"];
    SocialBlocks { facebook: s["facebook"].as_bool() == Some(false), x: s["x"].as_bool() == Some(false), linkedin: s["linkedin"].as_bool() == Some(false) }
}
impl SocialBlocks {
    pub fn any(&self) -> bool {
        self.facebook || self.x || self.linkedin
    }
    /// a request from `page` to `url` that is one of the blocked ones (the sites themselves still work)
    pub fn blocks(&self, url: &str, page: &str) -> bool {
        let host = |u: &str| Url::parse(u).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_ascii_lowercase())).unwrap_or_default();
        let (h, p) = (host(url), host(page));
        let on = |list: &[&str], d: &str| list.iter().any(|x| d == *x || d.ends_with(&format!(".{x}")));
        let fb = ["facebook.com", "facebook.net", "fbcdn.net", "fb.com", "messenger.com", "instagram.com"];
        let xs = ["twitter.com", "x.com", "twimg.com", "t.co"];
        let li = ["linkedin.com", "licdn.com"];
        (self.facebook && on(&fb, &h) && !on(&fb, &p)) || (self.x && on(&xs, &h) && !on(&xs, &p)) || (self.linkedin && on(&li, &h) && !on(&li, &p))
    }
}

/// the equalizer's settings ({on, bands[10] in dB, gain}), from settings.custom.eq
fn eq_config(custom: &Value) -> Value {
    let e = &custom["eq"];
    let bands: Vec<f64> = (0..10).map(|i| e["bands"][i].as_f64().unwrap_or(0.0).clamp(-15.0, 15.0)).collect();
    json!({ "on": e["on"].as_bool().unwrap_or(false), "bands": bands, "gain": e["gain"].as_f64().unwrap_or(1.0).clamp(0.0, 4.0) })
}

/// ten filters and a volume knob between a page's sound and the speakers:
///  - <video>/<audio> whose sound the page may hand to web audio (its own, a blob: youtube, twitch, soundcloud …)
///  - <video>/<audio> from another site: if that site allows it (cors), the element is switched over once, at the
///    first play, and gets the eq too (before, those were simply left out: podcasts, news videos, music on cdns)
///  - sound pages make with web audio themselves (games, music apps, synths): everything they send to the
///    speakers goes through the eq first
///  - iframes too (embedded players): WebView2 runs this in every frame
/// left alone: copy-protected players (spotify, netflix …) can't be touched by any page script, the browser
/// keeps that sound sealed off
const EQ_JS: &str = r#"(function(){if(window.__eywaEq)return;var F=[32,64,125,250,500,1000,2000,4000,8000,16000];var cfg=__CFG__;var ctx=null,nodes=[];var skip=/(^|\.)(spotify|netflix|disneyplus|primevideo|tidal|max)\./.test(location.hostname+'.');
var AN=window.AudioNode,oc=AN&&AN.prototype.connect;
function build(c,into){var last=null,first=null;var fs=F.map(function(f,i){var b=c.createBiquadFilter();b.type=i===0?'lowshelf':i===F.length-1?'highshelf':'peaking';b.frequency.value=f;b.Q.value=1.1;b.gain.value=0;if(last)oc.call(last,b);else first=b;last=b;return b});var g=c.createGain();oc.call(last,g);oc.call(g,into);var n={fs:fs,g:g,c:c,input:first};nodes.push(n);set1(n);return n}
function same(s){if(!s||s.indexOf('blob:')===0||s.indexOf('data:')===0)return true;try{return new URL(s,location.href).origin===location.origin}catch(e){return false}}
function ok(m){if(skip||m.mediaKeys)return false;var s=m.currentSrc||m.src||'';return same(s)||m.crossOrigin==='anonymous'||m.crossOrigin==='use-credentials'}
function set1(n){if(!n.fs)return;var t=n.c?n.c.currentTime:0;for(var i=0;i<n.fs.length;i++)n.fs[i].gain.setTargetAtTime(cfg.on?(+cfg.bands[i]||0):0,t,0.02);n.g.gain.setTargetAtTime(cfg.on?(+cfg.gain||1):1,t,0.02)}
// a video / song from another site: does that site allow it? then load it again with crossorigin, same spot, and eq it
function cors(m){if(m.__eqCors||skip||m.mediaKeys||m.srcObject)return;var s=m.currentSrc||m.src||'';if(!s||same(s)||/^(blob|data|mediastream):/.test(s))return;m.__eqCors=1;
 fetch(s,{method:'GET',mode:'cors',credentials:'omit',headers:{Range:'bytes=0-1'}}).then(function(r){try{r.body&&r.body.cancel()}catch(e){}if(!r.ok&&r.status!==206)return;var t=m.currentTime,p=!m.paused,rate=m.playbackRate;m.crossOrigin='anonymous';m.src=s;m.load();var go=function(){m.removeEventListener('loadedmetadata',go);try{m.currentTime=t;m.playbackRate=rate}catch(e){}if(p)m.play().catch(function(){});chain(m)};m.addEventListener('loadedmetadata',go)}).catch(function(){})}
function chain(m){if(m.__eq||!cfg.on)return;if(!ok(m)){cors(m);return}
 // web audio only runs once the page may play sound: hooking the sound up before that would mute it, so wait for it
 try{ctx=ctx||new (window.AudioContext||window.webkitAudioContext)({latencyHint:'playback'})}catch(e){return}
 if(ctx.state!=='running'){if(!m.__eqWait){m.__eqWait=1;ctx.resume().then(function(){m.__eqWait=0;if(ctx.state==='running')chain(m)},function(){m.__eqWait=0})}return}
 try{var src=ctx.createMediaElementSource(m);var n=build(ctx,ctx.destination);oc.call(src,n.input);m.__eq=n}catch(e){m.__eq={bad:1}}}
// the page's own web audio: whatever it connects to the speakers goes through an eq in that same audio context
if(oc&&window.AudioDestinationNode&&!skip){var per=new WeakMap();AN.prototype.connect=function(d){try{if(d instanceof AudioDestinationNode&&this.context!==ctx&&!(window.OfflineAudioContext&&this.context instanceof OfflineAudioContext)){var n=per.get(this.context);if(!n){n=build(this.context,d);per.set(this.context,n)}var a=[n.input].concat([].slice.call(arguments,1));oc.apply(this,a);return d}}catch(e){}return oc.apply(this,arguments)}}
function all(){if(!cfg.on)return;document.querySelectorAll('video,audio').forEach(function(m){if(!m.paused||m.readyState>2)chain(m)})}
window.__eywaEq=function(c){cfg=c;nodes.forEach(set1);if(ctx&&ctx.state!=='running')ctx.resume();all()};
['play','playing'].forEach(function(ev){document.addEventListener(ev,function(e){if(e.target instanceof HTMLMediaElement)chain(e.target)},true)});
['pointerdown','keydown'].forEach(function(ev){window.addEventListener(ev,function(){if(ctx&&ctx.state!=='running')ctx.resume();setTimeout(all,0)},true)})})();"#;

// download buttons that point at a file on another site and open a new tab (discord's download button, a lot of
// "download" links on file hosts): edge ignores the download for those and shows the file in a tab instead (an image,
// a pdf, a txt…). on a click eywa downloads the file itself, no tab. only for links that say they're a download
// (a download attribute, or "download" in their label / title, in the usual languages) and open somewhere else
const DL_JS: &str = r#"(function(){if(window.__eywaDl)return;window.__eywaDl=1;var L=/download|herunterladen|t[eé]l[eé]charger|descargar|baixar|scarica|pobierz|indir|downloaden|ladda ner|скачать|ダウンロード/i;
document.addEventListener('click',function(e){try{if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;var a=e.target&&e.target.closest&&e.target.closest('a[href]');if(!a)return;var u=new URL(a.href,location.href);if(u.protocol!=='https:'&&u.protocol!=='http:')return;if(u.origin===location.origin)return;var t=(a.getAttribute('target')||'').toLowerCase();var dl=a.hasAttribute('download');var lab=(a.getAttribute('aria-label')||'')+' '+(a.getAttribute('title')||'');if(!dl&&!L.test(lab))return;if(!dl&&t!=='_blank')return;if(!(window.chrome&&chrome.webview))return;e.preventDefault();e.stopImmediatePropagation();chrome.webview.postMessage(JSON.stringify({__eywa:'dl',url:u.href,name:dl?(a.getAttribute('download')||''):''}))}catch(_){}},true)})();"#;

/// what's playing in a page, for the media button (like brave's): the title, artist and cover the page tells the
/// system (media session), where it is in the song, and play / pause / seek / next for it. the page's own "next"
/// and "previous" handlers are kept when it sets them, so next works on youtube, spotify, soundcloud & co
const MEDIA_JS: &str = r#"(function(){if(window.__eywaMedia)return;var H={};var ms=navigator.mediaSession;
if(ms&&ms.setActionHandler){var o=ms.setActionHandler.bind(ms);ms.setActionHandler=function(a,f){H[a]=f;try{return o(a,f)}catch(e){}}}
function el(){var l=Array.prototype.slice.call(document.querySelectorAll('video,audio'));var p=l.filter(function(x){return !x.paused&&!x.ended});if(p.length)return p.sort(function(a,b){return b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight})[0];return l.filter(function(x){return x.currentTime>0&&!x.ended})[0]||null}
window.__eywaMedia={info:function(){var x=el();var md=ms&&ms.metadata;if(!x&&!md)return '';var art='';if(md&&md.artwork&&md.artwork.length){var a=md.artwork[md.artwork.length-1];art=a&&a.src||''}
return JSON.stringify({title:(md&&md.title)||document.title||'',artist:(md&&md.artist)||'',art:art,playing:!!x&&!x.paused,t:x?x.currentTime:0,d:x&&isFinite(x.duration)?x.duration:0,next:!!H.nexttrack||!!document.querySelector('.ytp-next-button,[data-testid=control-button-skip-forward],.skipControl__next'),prev:!!H.previoustrack||!!document.querySelector('.ytp-prev-button,[data-testid=control-button-skip-back],.skipControl__previous'),video:!!x&&x.tagName==='VIDEO'})},
act:function(a,v){var x=el();try{
if(a==='toggle'){if(x){if(x.paused)x.play();else x.pause()}else if(H.play)H.play({action:'play'});return}
if(a==='seek'&&x){x.currentTime=Math.max(0,Math.min((x.duration||1e9)-0.5,x.currentTime+v));return}
if(a==='to'&&x&&isFinite(x.duration)){x.currentTime=Math.max(0,Math.min(1,v))*x.duration;return}
if((a==='nexttrack'||a==='previoustrack')&&H[a]){H[a]({action:a});return}
var b=document.querySelector(a==='nexttrack'?'.ytp-next-button,[data-testid=control-button-skip-forward],.skipControl__next':'.ytp-prev-button,[data-testid=control-button-skip-back],.skipControl__previous');if(b)b.click()}catch(e){}}}})();"#;

const POPUP_JS: &str = r#"(function(){if(window.__eywaPop)return;window.__eywaPop=1;var o=window.open;
// eywa opens new windows as tabs, so the page gets no window back. many pages go on with it (w.focus(), w.location=…)
// and stop with an error on null, often right before they start the download: they get a stand-in instead.
// pages that open an empty window on the click and send it somewhere later (w=open(); fetch…; w.location=…) get
// their tab when the address is known: eywa remembers it was your click (sized sign-in windows open as windows)
function W(){return window.chrome&&chrome.webview}
function abs(x){try{return new URL(String(x),location.href).href}catch(e){return String(x)}}
function send(x,user){try{W().postMessage(JSON.stringify({__eywa:'popup',url:abs(x),user:!!user}))}catch(e){}}
function stub(user,f){var w={closed:false,opener:window,focus:function(){},blur:function(){},close:function(){w.closed=true},postMessage:function(){},addEventListener:function(){},removeEventListener:function(){},document:{write:function(){},writeln:function(){},open:function(){},close:function(){},body:{},head:{}}};var go=function(x){if(!x||String(x)==='about:blank'||w.closed)return;if(W()&&!(f&&/width|height/i.test(String(f))))send(x,user);else o.call(window,abs(x),'_blank',f||'')};var loc={assign:go,replace:go,reload:function(){},toString:function(){return'about:blank'}};Object.defineProperty(loc,'href',{get:function(){return'about:blank'},set:go});Object.defineProperty(w,'location',{get:function(){return loc},set:go});Object.defineProperty(w.document,'location',{get:function(){return loc},set:go});return w}
var last=0;['pointerdown','pointerup','click','keydown','touchend'].forEach(function(ev){window.addEventListener(ev,function(e){if(e.isTrusted)last=Date.now()},true)});
window.open=function(u,n,f){var self=n==='_self'||n==='_top'||n==='_parent';try{if(!self&&W()){var act=true;var ua=navigator.userActivation;if(ua)act=ua.isActive||ua.hasBeenActive&&Date.now()-last<12000;else act=Date.now()-last<12000;var blank=!u||String(u)==='about:blank';if(blank)return stub(act,f);if(!(f&&/width|height/i.test(String(f)))){send(u,act);return stub(act)}if(!act){send(u,false);return stub(false)}}}catch(e){}var w=o.apply(window,arguments);return w||(self?null:stub(true))}})();"#;

/// finds a site's "please turn off your ad blocker" box: a big box on top of the page (fixed / absolute or a
/// dialog) whose text says so. looks four times in the first 16 seconds, when the page is idle, and only at the
/// top layers of the page (it used to watch every change on the page, which cost time on heavy sites)
const ADWALL_JS: &str = r#"(function(){if(window.top!==window||window.__eywaAw)return;window.__eywaAw=1;var W=window.chrome&&chrome.webview;if(!W)return;
var RX=/(ad[\s-]?block|adblock|werbe-?blocker|bloqueador(es)? de anuncios|bloqueur(s)? de pub|blocco (degli |della )?pubblicit|bloqueador de an[uú]ncios|blokad[aęy] reklam|blokowanie reklam|reklam engelle|disable your ad|turn off your ad|pause your ad|allowlist (us|this site)|whitelist (us|this site))/i;
var sent=false;
function big(e){var r=e.getBoundingClientRect();return r.width>=260&&r.height>=110&&r.bottom>0&&r.top<innerHeight}
function shown(e){var s=getComputedStyle(e);return s.display!=='none'&&s.visibility!=='hidden'&&parseFloat(s.opacity)>0.2}
function scan(){if(sent||!document.body||document.hidden)return;
if(!RX.test(document.body.innerText||''))return;
var els=document.querySelectorAll('dialog,[role=dialog],[role=alertdialog],body>div,body>section,body>aside,body>div>div');
for(var i=0;i<els.length&&i<600;i++){var e=els[i];var st=getComputedStyle(e);var over=e.tagName==='DIALOG'||/dialog/.test(e.getAttribute('role')||'')||st.position==='fixed'||(st.position==='absolute'&&+st.zIndex>=100);if(!over)continue;var t=e.innerText||'';if(t.length<15||t.length>2500||!RX.test(t))continue;if(!big(e)||!shown(e))continue;
sent=true;try{W.postMessage(JSON.stringify({__eywa:'adwall'}))}catch(x){}return}}
function start(){[1500,4000,9000,16000].forEach(function(d){setTimeout(function(){(window.requestIdleCallback||setTimeout)(scan)},d)})}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start()})();"#;

/// the browser switches every webview starts with (they all need the same ones). worked out once at the start
/// from the settings, so "hardware acceleration" and "languages" take effect after a restart
pub static START_ARGS: once_cell::sync::OnceCell<String> = once_cell::sync::OnceCell::new();

fn start_args(s: &store::Settings) -> String {
    // what wry would set on its own (no edge mini menu, no smartscreen): setting our own replaces those
    // SpareRendererForSitePerProcess: chromium keeps one empty page process warm all the time, only so the next
    // tab opens a few ms sooner. that's a whole process (tens of MB) sitting there: off
    let mut a = String::from("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,SpareRendererForSitePerProcess");
    // less memory: tabs of the same site share one page process instead of one each (ten youtube tabs were ten
    // processes of a few hundred MB). sites stay apart from each other like before
    a.push_str(" --process-per-site");
    if !s.hw_accel {
        a.push_str(" --disable-gpu");
    }
    *GPU_STATE.lock() = if s.hw_accel { "on" } else { "off" };
    // settings → privacy → webrtc: what calls and video chats may tell sites about your network
    match s.custom["webrtc"].as_str() {
        Some("public") => a.push_str(" --force-webrtc-ip-handling-policy=default_public_interface_only"),
        Some("proxy") => a.push_str(" --force-webrtc-ip-handling-policy=disable_non_proxied_udp"),
        _ => {}
    }
    let langs: Vec<&str> = s.languages.iter().map(|l| l.trim()).filter(|l| !l.is_empty() && l.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')).collect();
    if !langs.is_empty() {
        a.push_str(&format!(" --accept-lang={} --lang={}", langs.join(","), langs[0]));
    }
    a
}

/// installed for everyone on the pc (Program Files) instead of just this account
fn per_machine() -> bool {
    let Ok(exe) = std::env::current_exe() else { return false };
    let exe = exe.to_string_lossy().to_lowercase();
    ["ProgramW6432", "ProgramFiles", "ProgramFiles(x86)"].iter().filter_map(|k| std::env::var(k).ok()).any(|p| !p.is_empty() && exe.starts_with(&p.to_lowercase()))
}

/// eywa's own layers back on top of the page windows, top-most last: the link preview, an extension's popup, the
/// status bubble, the popup layer (menus and popups)
pub fn raise_layers(app: &AppHandle) {
    for l in ["glance", "extpopup", "status", "overlay"] {
        if let Some(w) = app.get_webview(l) {
            win::bring_to_front(&w);
        }
    }
}

/// the theme's colours (page background, text as "r g b", accent) for pages rust draws itself (the error page)
pub static THEME_COLORS: Lazy<Mutex<(String, String, String)>> = Lazy::new(|| Mutex::new(("#0d0f14".into(), "236 238 242".into(), "#a5c8ff".into())));

/// the frame tells rust its colours whenever the theme changes
#[tauri::command]
async fn theme_sync(wv: Webview, page: String, fg: String, accent: String) -> R<()> {
    guard(&wv)?;
    let ok = |s: &str| s.len() < 40 && s.chars().all(|c| c.is_ascii_alphanumeric() || " #(),.%".contains(c));
    if ok(&page) && ok(&fg) && ok(&accent) {
        *THEME_COLORS.lock() = (page, fg, accent);
    }
    Ok(())
}

/// install an extension in the background (the store's own "Add to Chrome" button lands here)
pub async fn install_from_store(app: AppHandle, b: Arc<Browser>, id: String) {
    match do_ext_install(&app, &b, &id).await {
        Ok(v) => b.emit_all(&app, "ext-installed", json!({ "ok": true, "name": v["name"] })),
        Err(e) if e == CANCELLED => {}
        Err(e) => b.emit_all(&app, "ext-installed", json!({ "ok": false, "error": e })),
    }
}

const CANCELLED: &str = "cancelled";
/// "add this extension?" boxes waiting for a yes or no
static EXT_ASK: Lazy<Mutex<std::collections::HashMap<u64, std::sync::mpsc::Sender<bool>>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));

/// shows eywa's own "Add “…” to Eywa?" box (name, icon, what it may do) and waits for the answer
async fn ask_install(app: &AppHandle, b: &Arc<Browser>, info: Value) -> bool {
    let token: u64 = rand_u64();
    let (tx, rx) = std::sync::mpsc::channel();
    EXT_ASK.lock().insert(token, tx);
    let mut info = info;
    info["token"] = json!(token);
    b.emit_all(app, "ext-confirm", info);
    let ok = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(300)).unwrap_or(false)).await.unwrap_or(false);
    EXT_ASK.lock().remove(&token);
    ok
}

fn rand_u64() -> u64 {
    let mut b = [0u8; 8];
    let _ = getrandom::getrandom(&mut b);
    u64::from_le_bytes(b) >> 11
}

#[tauri::command]
async fn ext_confirm(wv: Webview, token: u64, ok: bool) -> R<()> {
    guard(&wv)?;
    if let Some(tx) = EXT_ASK.lock().remove(&token) {
        let _ = tx.send(ok);
    }
    Ok(())
}

/// asks, then installs a downloaded / picked extension waiting in `tmp`, and loads it right away
async fn finish_install(app: &AppHandle, b: &Arc<Browser>, id: &str, tmp: std::path::PathBuf, dev: bool) -> R<Value> {
    let mut info = ext::describe(&tmp);
    info["dev"] = json!(dev);
    if !ask_install(app, b, info).await {
        let _ = std::fs::remove_dir_all(&tmp);
        return Err(CANCELLED.into());
    }
    let folder = ext::commit(&b.store.dir, id, &tmp)?;
    load_ext(app, b, folder).await
}

async fn do_ext_install(app: &AppHandle, b: &Arc<Browser>, input: &str) -> R<Value> {
    let (id, tmp) = ext::download(&b.store.dir, input).await?;
    finish_install(app, b, &id, tmp, false).await
}

async fn load_ext(app: &AppHandle, b: &Arc<Browser>, folder: std::path::PathBuf) -> R<Value> {
    // load it right away (tabs opened later pick up the whole folder by themselves)
    let mut live = Value::Null;
    if let Some(t) = any_tab(app, b) {
        let (tx, rx) = std::sync::mpsc::channel();
        win::ext_add(&t, folder.clone(), move |r| {
            let _ = tx.send(r);
        });
        live = match tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(15))).await {
            Ok(Ok(Ok(id))) => json!({ "ok": true, "id": id }),
            Ok(Ok(Err(e))) => json!({ "ok": false, "error": e }),
            _ => json!({ "ok": false, "error": "timeout" }),
        };
    }
    let list = ext::installed(&b.store.dir);
    b.emit_all(app, "extensions", &list);
    Ok(json!({ "installed": list, "live": live, "name": ext::display_name(&folder) }))
}

/// what the popup layer is showing right now
static PANEL: Lazy<Mutex<Value>> = Lazy::new(|| Mutex::new(Value::Null));
static HTTP: Lazy<reqwest::Client> = Lazy::new(|| reqwest::Client::builder().timeout(Duration::from_millis(1800)).user_agent("eywa-browser").build().unwrap());

// ───────────── eywa's own uninstaller ─────────────
// windows' "uninstall" (Settings → Apps) runs `eywa.exe --uninstall`: a small comet-style window instead of the
// plain windows box. when an installer or update runs it (with /UPDATE, _?=…), it goes straight to the real one

static UNINSTALL: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// this eywa is a private window (started with --private-window): its own app window next to the normal one,
/// every tab private, nothing of it is written down (session, settings, history)
static PRIVATE_WINDOW: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
/// a private window started "with tor": its first tab is a tor tab
static TOR_WINDOW: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
pub fn is_private_window() -> bool {
    PRIVATE_WINDOW.load(std::sync::atomic::Ordering::Relaxed)
}

/// open a private window: a second eywa next to this one (like brave's / comet's "new private window")
#[tauri::command]
async fn window_private(wv: Webview, url: Option<String>, tor: Option<bool>) -> R<()> {
    guard(&wv)?;
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let mut cmd = std::process::Command::new(exe);
    cmd.arg("--private-window");
    // "new private window with tor": its first tab goes through tor
    if tor.unwrap_or(false) {
        cmd.arg("--tor");
    }
    if let Some(u) = url.filter(|u| u.starts_with("http://") || u.starts_with("https://")) {
        cmd.arg(u);
    }
    cmd.spawn().map_err(|e| format!("The private window didn't open: {e}"))?;
    Ok(())
}

/// eywa's folder's own uninstaller (the one the setup put there)
fn uninstaller_exe() -> Option<std::path::PathBuf> {
    std::env::current_exe().ok()?.parent().map(|d| d.join("uninstall.exe")).filter(|p| p.exists())
}

/// an installer / update asked for the uninstall: hand it on unchanged and wait (they need its exit code)
fn uninstall_passthrough(rest: &[String]) -> i32 {
    let Some(exe) = uninstaller_exe() else { return 1 };
    let mut cmd = std::process::Command::new(exe);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // "_?=C:\Program Files\eywa" has to arrive in one piece, exactly as it was written
        cmd.raw_arg(rest.join(" "));
    }
    #[cfg(not(windows))]
    cmd.args(rest);
    cmd.status().ok().and_then(|s| s.code()).unwrap_or(1)
}

fn uninstall_guard(wv: &Webview) -> R<()> {
    let url = wv.url().map_err(|e| e.to_string())?;
    if wv.label() == "uninstall" && internal_page(&url).is_some() {
        Ok(())
    } else {
        Err("not allowed".into())
    }
}

/// the uninstall window's button: optionally your data away, then the real uninstaller (it needs eywa closed)
#[tauri::command]
async fn uninstall_go(wv: Webview, app: AppHandle, keep_data: bool) -> R<()> {
    uninstall_guard(&wv)?;
    let exe = uninstaller_exe().ok_or("Eywa's uninstaller isn't in its folder. Remove Eywa in Windows Settings → Apps.")?;
    if !keep_data {
        for d in [app.path().app_data_dir().ok(), app.path().app_local_data_dir().ok()].into_iter().flatten() {
            let _ = std::fs::remove_dir_all(d);
        }
    }
    // start it a moment after this window is gone, so it finds no eywa running
    let mut cmd = std::process::Command::new("cmd");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.raw_arg(format!("/C ping -n 3 127.0.0.1 >nul & \"{}\" /S", exe.display()));
        cmd.creation_flags(0x0800_0000);
    }
    cmd.spawn().map_err(|e| e.to_string())?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
async fn uninstall_cancel(wv: Webview, app: AppHandle) -> R<()> {
    uninstall_guard(&wv)?;
    app.exit(0);
    Ok(())
}

/// only our own pages may use the browser's commands
fn guard(wv: &Webview) -> R<()> {
    let l = wv.label();
    let url = wv.url().map_err(|e| e.to_string())?;
    let ours = internal_page(&url).is_some();
    if (l == "ui" || l == "overlay" || l.starts_with("tab-")) && ours {
        Ok(())
    } else {
        Err("not allowed".into())
    }
}

fn tab_or_active(b: &Browser, id: Option<u32>) -> R<u32> {
    id.or(b.inner.lock().active).ok_or_else(|| "no tab".to_string())
}
fn tab_view(app: &AppHandle, id: u32) -> R<Webview> {
    app.get_webview(&label(id)).ok_or_else(|| "tab gone".to_string())
}
/// run something that may create a webview off the main thread
fn off_main<F: FnOnce() + Send + 'static>(f: F) {
    std::thread::spawn(f);
}

// ───────────── tabs ─────────────

/// a tab showing one of our pages asks which tab it is (e.g. the new tab page of a private tab)
#[tauri::command]
async fn whoami(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    let id = browser::tab_id(wv.label());
    let g = b.inner.lock();
    Ok(id.and_then(|id| g.tabs.iter().find(|t| t.id == id)).map(|t| json!(t)).unwrap_or(Value::Null))
}

#[tauri::command]
async fn state(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(b.snapshot())
}

/// the ui measured the content area (window coordinates, css pixels)
#[tauri::command]
async fn layout(wv: Webview, app: AppHandle, b: B<'_>, x: f64, y: f64, w: f64, h: f64, radius: Option<f64>) -> R<()> {
    guard(&wv)?;
    {
        let mut g = b.inner.lock();
        g.bounds = Bounds { x, y, w, h };
        g.radius = radius.unwrap_or(10.0).clamp(0.0, 24.0);
    }
    b.apply_layout(&app);
    Ok(())
}

#[tauri::command]
async fn tab_new(wv: Webview, app: AppHandle, b: B<'_>, url: Option<String>, background: Option<bool>, private: Option<bool>) -> R<u32> {
    guard(&wv)?;
    let target = match url {
        Some(u) if !u.trim().is_empty() => resolve_input(&u, &b.store, private.unwrap_or(false) || is_private_window())?,
        _ => Url::parse("eywa://newtab").unwrap(),
    };
    close_overlay(&app, &b);
    b.inner().open_with(&app, target, !background.unwrap_or(false), private.unwrap_or(false))
}

#[tauri::command]
async fn tab_close(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>) -> R<()> {
    guard(&wv)?;
    let id = tab_or_active(&b, id)?;
    b.inner().close(&app, id);
    Ok(())
}

#[tauri::command]
async fn tab_close_others(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    // only the tabs of the same workspace (the others aren't on screen)
    let others: Vec<u32> = {
        let g = b.inner.lock();
        let ws = g.tabs.iter().find(|t| t.id == id).map(|t| t.workspace);
        g.tabs.iter().filter(|t| t.id != id && !t.pinned && Some(t.workspace) == ws).map(|t| t.id).collect()
    };
    for o in others {
        b.inner().close(&app, o);
    }
    b.activate(&app, id);
    Ok(())
}

/// "close tabs to the right" (same workspace, pinned ones stay)
#[tauri::command]
async fn tab_close_right(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    let right: Vec<u32> = {
        let g = b.inner.lock();
        let Some(pos) = g.tabs.iter().position(|t| t.id == id) else { return Ok(()) };
        let ws = g.tabs[pos].workspace;
        g.tabs[pos + 1..].iter().filter(|t| !t.pinned && t.workspace == ws).map(|t| t.id).collect()
    };
    for o in right {
        b.inner().close(&app, o);
    }
    Ok(())
}

#[tauri::command]
async fn tab_activate(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    b.activate(&app, id);
    Ok(())
}

/// ctrl+tab, ctrl+1…9
#[tauri::command]
async fn tab_cycle(wv: Webview, app: AppHandle, b: B<'_>, step: Option<i32>, index: Option<i32>) -> R<()> {
    guard(&wv)?;
    let target = {
        let g = b.inner.lock();
        let n = g.tabs.len() as i32;
        if n == 0 {
            return Ok(());
        }
        let cur = g.active.and_then(|a| g.tabs.iter().position(|t| t.id == a)).unwrap_or(0) as i32;
        let i = match (step, index) {
            (_, Some(i)) if i < 0 => n - 1,
            (_, Some(i)) => i.min(n - 1),
            (Some(s), _) => (cur + s).rem_euclid(n),
            _ => cur,
        };
        g.tabs[i as usize].id
    };
    b.activate(&app, target);
    Ok(())
}

#[tauri::command]
async fn tab_reopen(wv: Webview, app: AppHandle, b: B<'_>, index: Option<usize>) -> R<()> {
    guard(&wv)?;
    // the newest one (ctrl+shift+t) or one picked from menu → history (0 = newest)
    let last = {
        let mut g = b.inner.lock();
        match index {
            Some(i) if i < g.closed.len() => {
                let at = g.closed.len() - 1 - i;
                Some(g.closed.remove(at))
            }
            _ => g.closed.pop(),
        }
    };
    if let Some((u, _)) = last {
        let u = Url::parse(&u).map_err(|e| e.to_string())?;
        b.inner().open(&app, u, true)?;
    }
    Ok(())
}

/// "new private tab with tor": starts tor (first time) and opens a tor tab with its own start page
#[tauri::command]
async fn tab_new_tor(wv: Webview, app: AppHandle, b: B<'_>, url: Option<String>) -> R<u32> {
    guard(&wv)?;
    tor::start(&app)?;
    // "open link in a tor tab": the tor page goes there once tor is connected
    *TOR_NEXT.lock() = url.filter(|u| u.starts_with("http://") || u.starts_with("https://"));
    let target = Url::parse("eywa://tor").unwrap();
    let browser = b.inner().clone();
    let app2 = app.clone();
    tauri::async_runtime::spawn_blocking(move || browser.open_full(&app2, target, true, true, true)).await.map_err(|e| e.to_string())?
}

static TOR_NEXT: Lazy<Mutex<Option<String>>> = Lazy::new(|| Mutex::new(None));

/// the link a tor tab should open as soon as tor is ready (once)
#[tauri::command]
async fn tor_take_next(wv: Webview) -> R<Option<String>> {
    guard(&wv)?;
    Ok(TOR_NEXT.lock().take())
}

/// "save link as… / save image as…": windows' save box, then the file straight to where you picked
#[tauri::command]
async fn save_url(wv: Webview, b: B<'_>, url: String) -> R<Option<String>> {
    guard(&wv)?;
    let u = Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("only web addresses can be saved".into());
    }
    let name = u.path_segments().and_then(|mut s| s.next_back()).filter(|n| !n.is_empty()).map(|n| n.to_string()).unwrap_or_else(|| "download".into());
    let dir = b.downloads.clone();
    let picked = tauri::async_runtime::spawn_blocking(move || -> Option<std::path::PathBuf> {
        #[cfg(windows)]
        {
            return rfd::FileDialog::new().set_directory(&dir).set_file_name(&name).set_title("Save as").save_file();
        }
        #[allow(unreachable_code)]
        Some(dir.join(name))
    })
    .await
    .map_err(|e| e.to_string())?;
    let Some(path) = picked else { return Ok(None) };
    let bytes = reqwest::Client::builder().user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36").build().map_err(|e| e.to_string())?.get(u).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?.bytes().await.map_err(|e| e.to_string())?;
    std::fs::write(&path, &bytes).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into_owned()))
}

#[tauri::command]
async fn tor_status(wv: Webview) -> R<Value> {
    guard(&wv)?;
    Ok(tor::status())
}

/// recently closed tabs, newest first (menu → history)
#[tauri::command]
async fn tabs_closed(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    let g = b.inner.lock();
    Ok(json!(g.closed.iter().rev().take(10).map(|(u, t)| json!({ "url": u, "title": t })).collect::<Vec<_>>()))
}

#[tauri::command]
async fn tab_duplicate(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    let url = b.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.url.clone()).ok_or("tab gone")?;
    b.inner().open(&app, Url::parse(&url).map_err(|e| e.to_string())?, true)?;
    Ok(())
}

#[tauri::command]
async fn tab_pin(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    {
        let mut g = b.inner.lock();
        let Some(i) = g.tabs.iter().position(|t| t.id == id) else { return Ok(()) };
        let mut t = g.tabs.remove(i);
        t.pinned = !t.pinned;
        // pinned tabs sit together at the top
        let at = g.tabs.iter().position(|x| !x.pinned).unwrap_or(g.tabs.len());
        g.tabs.insert(at, t);
    }
    b.changed(&app);
    Ok(())
}

/// drag and drop in the tab list
#[tauri::command]
async fn tab_move(wv: Webview, app: AppHandle, b: B<'_>, id: u32, target: u32) -> R<()> {
    guard(&wv)?;
    {
        // takes the place of `target` (the list on screen is only one workspace, so go by ids, not places)
        let mut g = b.inner.lock();
        let Some(i) = g.tabs.iter().position(|t| t.id == id) else { return Ok(()) };
        let Some(j) = g.tabs.iter().position(|t| t.id == target) else { return Ok(()) };
        if i == j {
            return Ok(());
        }
        let t = g.tabs.remove(i);
        let j = j.min(g.tabs.len());
        g.tabs.insert(j, t);
    }
    b.changed(&app);
    Ok(())
}

#[tauri::command]
async fn tab_mute(wv: Webview, app: AppHandle, b: B<'_>, id: u32, muted: bool) -> R<()> {
    guard(&wv)?;
    win::set_muted(&tab_view(&app, id)?, muted);
    b.update(id, |t| t.muted = muted);
    b.changed(&app);
    Ok(())
}

// ───────────── media button (what's playing, like brave's) ─────────────

/// tabs that played sound at some point: only those are asked what they play
pub static HEARD: Lazy<Mutex<std::collections::HashSet<u32>>> = Lazy::new(|| Mutex::new(Default::default()));
/// the volume boost per tab (1.0 = normal), shown again when the popup opens
static BOOST: Lazy<Mutex<std::collections::HashMap<u32, f64>>> = Lazy::new(|| Mutex::new(Default::default()));

/// what each tab that made sound plays now: title, artist, cover, position, playing or not. the tabs answer at the
/// same time; one that takes longer than a moment is left out this round
#[tauri::command]
async fn media_list(wv: Webview, app: AppHandle, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    let tabs: Vec<(u32, String, String, Option<String>, bool, bool)> = {
        let heard = HEARD.lock();
        b.inner.lock().tabs.iter().filter(|t| heard.contains(&t.id) && !t.asleep && !t.private).map(|t| (t.id, t.url.clone(), t.title.clone(), t.favicon.clone(), t.muted, t.audible)).take(8).collect()
    };
    let (tx, rx) = std::sync::mpsc::channel::<(u32, String)>();
    let mut asked = 0;
    for (id, ..) in &tabs {
        if let Ok(t) = tab_view(&app, *id) {
            let tx = tx.clone();
            let id = *id;
            if t.eval_with_callback("window.__eywaMedia?__eywaMedia.info():''", move |r| {
                let _ = tx.send((id, r));
            }).is_ok() {
                asked += 1;
            }
        }
    }
    drop(tx);
    let mut got = std::collections::HashMap::new();
    let until = std::time::Instant::now() + Duration::from_millis(700);
    while got.len() < asked {
        let left = until.saturating_duration_since(std::time::Instant::now());
        match rx.recv_timeout(left) {
            Ok((id, r)) => {
                // the answer comes as a json string holding the info's own json
                let inner: String = serde_json::from_str(&r).unwrap_or_default();
                if let Ok(v) = serde_json::from_str::<Value>(&inner) {
                    got.insert(id, v);
                }
            }
            Err(_) => break,
        }
    }
    let boost = BOOST.lock().clone();
    let out: Vec<Value> = tabs
        .into_iter()
        .filter_map(|(id, url, title, fav, muted, audible)| {
            let v = got.remove(&id)?;
            let host = Url::parse(&url).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string())).unwrap_or_default();
            Some(json!({ "tab": id, "host": host, "tabTitle": title, "favicon": fav, "muted": muted, "audible": audible, "boost": boost.get(&id).copied().unwrap_or(1.0), "info": v }))
        })
        .collect();
    Ok(json!(out))
}

/// play / pause, seek, next / previous in one tab
#[tauri::command]
async fn media_act(wv: Webview, app: AppHandle, tab: u32, action: String, value: Option<f64>) -> R<()> {
    guard(&wv)?;
    if !matches!(action.as_str(), "toggle" | "seek" | "to" | "nexttrack" | "previoustrack") {
        return Err("unknown action".into());
    }
    let v = value.unwrap_or(0.0);
    if !v.is_finite() {
        return Err("bad value".into());
    }
    tab_view(&app, tab)?.eval(format!("window.__eywaMedia&&__eywaMedia.act({},{})", json!(action), v)).map_err(|e| e.to_string())
}

/// louder than the page allows (up to 300%) for one tab: its sound goes through the equalizer's volume knob,
/// with your equalizer bands as they are (flat if it's off)
#[tauri::command]
async fn media_boost(wv: Webview, app: AppHandle, b: B<'_>, tab: u32, gain: f64) -> R<()> {
    guard(&wv)?;
    let g = if gain.is_finite() { gain.clamp(1.0, 3.0) } else { 1.0 };
    let mut cfg = eq_config(&b.store.settings.lock().custom);
    let eq_on = cfg["on"].as_bool().unwrap_or(false);
    if !eq_on {
        cfg["bands"] = json!(vec![0.0f64; 10]);
    }
    let base = if eq_on { cfg["gain"].as_f64().unwrap_or(1.0) } else { 1.0 };
    cfg["on"] = json!(eq_on || g > 1.001);
    cfg["gain"] = json!((base * g).min(4.0));
    BOOST.lock().insert(tab, g);
    tab_view(&app, tab)?.eval(format!("window.__eywaEq&&__eywaEq({cfg})")).map_err(|e| e.to_string())
}

// ───────────── navigation ─────────────

#[tauri::command]
async fn go(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>, input: String) -> R<()> {
    guard(&wv)?;
    close_overlay(&app, &b);
    b.inner().go(&app, id, &input)
}

#[tauri::command]
async fn nav(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>, action: String) -> R<()> {
    guard(&wv)?;
    let id = tab_or_active(&b, id)?;
    let t = tab_view(&app, id)?;
    match action.as_str() {
        "back" => win::go_back(&t),
        "forward" => win::go_forward(&t),
        "reload" => {
            // on our error page: try the address that failed again
            let failed = b.error_pages.lock().get(&id).cloned();
            match failed.and_then(|u| Url::parse(&u).ok()) {
                Some(u) => {
                    let _ = t.navigate(u);
                }
                None => {
                    let _ = t.reload();
                }
            }
        }
        "stop" => {
            let _ = t.eval("window.stop()");
            b.update(id, |x| x.loading = false);
            b.changed(&app);
        }
        "home" => b.inner().go(&app, Some(id), "eywa://newtab")?,
        "print" => {
            let _ = t.print();
        }
        // our own pages (new tab, settings…) aren't for poking at in a release build
        // eywa's own devtools (a panel in the frame), not edge's window
        "devtools" => {
            let ours = t.url().ok().map(|u| internal_page(&u).is_some()).unwrap_or(false);
            if cfg!(debug_assertions) || !ours {
                let _ = tauri::Emitter::emit_to(&app, tauri::EventTarget::webview("ui"), "devtools-toggle", json!({ "tab": id }));
            }
        }
        "focus" => {
            let _ = t.set_focus();
        }
        _ => return Err("unknown".into()),
    }
    Ok(())
}

/// "cookies and site data" in the site box: everything this site stored, gone (cookies, storage, cache, workers)
#[tauri::command]
async fn site_clear(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>, origin: String) -> R<()> {
    guard(&wv)?;
    let u = url::Url::parse(&origin).map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("not a website".into());
    }
    let origin = u.origin().ascii_serialization();
    let id = tab_or_active(&b, id)?;
    let t = tab_view(&app, id)?;
    let params = serde_json::json!({ "origin": origin, "storageTypes": "cookies,local_storage,indexeddb,cache_storage,service_workers,websql,file_systems,shader_cache" }).to_string();
    let (tx, rx) = std::sync::mpsc::channel();
    win::devtools_call(&t, "Storage.clearDataForOrigin", params, move |r| {
        let _ = tx.send(r);
    });
    tokio::task::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(10))).await.map_err(|e| e.to_string())?.map_err(|_| "the page didn't answer".to_string())??;
    let _ = t.reload();
    Ok(())
}

/// news cards for the new tab, from the feeds picked there
#[tauri::command]
async fn news(wv: Webview, feeds: Vec<String>) -> R<Vec<news::Item>> {
    guard(&wv)?;
    Ok(news::fetch(&feeds).await)
}

// ───────────── sync (code words, no account) ─────────────

static SYNC_KICK: once_cell::sync::OnceCell<std::sync::mpsc::Sender<()>> = once_cell::sync::OnceCell::new();
/// ask for a sync round soon (changes are gathered for a few seconds first)
fn kick_sync() {
    if let Some(tx) = SYNC_KICK.get() {
        let _ = tx.send(());
    }
}

/// the sync loop: a round at start, after changes and every 10 minutes
fn start_sync_loop(app: AppHandle, b: Arc<Browser>) {
    let (tx, rx) = std::sync::mpsc::channel::<()>();
    let _ = SYNC_KICK.set(tx);
    std::thread::spawn(move || {
        let Ok(rt) = tokio::runtime::Builder::new_current_thread().enable_all().build() else { return };
        std::thread::sleep(Duration::from_secs(6));
        loop {
            if sync::load(&b.store).code.is_some() {
                sync_round(&rt, &app, &b);
            }
            match rx.recv_timeout(Duration::from_secs(600)) {
                Ok(()) | Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
                Err(_) => return,
            }
            // gather a burst of changes into one round
            std::thread::sleep(Duration::from_secs(4));
            while rx.try_recv().is_ok() {}
        }
    });
}

fn sync_round(rt: &tokio::runtime::Runtime, app: &AppHandle, b: &Arc<Browser>) {
    b.emit_all(app, "sync", json!({ "busy": true }));
    match rt.block_on(sync::run(&b.store)) {
        Ok((marks, settings)) => {
            if marks {
                b.emit_all(app, "bookmarks", b.store.bookmarks());
            }
            if settings {
                let s = b.store.settings.lock().clone();
                b.emit_all(app, "settings", s);
            }
        }
        Err(e) => {
            let mut st = sync::load(&b.store);
            if st.code.is_some() {
                st.last_error = Some(e);
                sync::save(&b.store, &st);
            }
        }
    }
    b.emit_all(app, "sync", sync_info(&b.store));
}

fn sync_info(store: &store::Store) -> Value {
    let st = sync::load(store);
    let account = st.code.as_deref().is_some_and(|c| c.starts_with("acct:"));
    json!({ "on": st.code.is_some(), "account": account, "last": st.last_sync, "error": st.last_error, "busy": false })
}

// ───────────── eywa account ─────────────

/// signed in: remember it, sync with the account, tell every page
fn signed_in(app: &AppHandle, b: &Browser, a: &account::Account, secret: &str) {
    sync::start_account(&b.store, secret);
    b.emit_all(app, "account", json!({ "account": a.public() }));
    b.emit_all(app, "sync", sync_info(&b.store));
    kick_sync();
}

fn no_private() -> R<()> {
    if is_private_window() {
        return Err("Accounts aren't used in a private window.".into());
    }
    Ok(())
}

#[tauri::command]
async fn account_get(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(account::load(&b.store).map(|a| a.public()).unwrap_or(Value::Null))
}

/// the newest name and picture from eywa.lol (signed out when the login stopped being valid)
#[tauri::command]
async fn account_refresh(wv: Webview, app: AppHandle, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    match account::refresh(&b.store).await {
        Ok(Some(account::Fresh::Ok(a, secret))) => {
            signed_in(&app, &b, &a, &secret);
            Ok(a.public())
        }
        Ok(Some(account::Fresh::SignedOut(note))) => {
            account::forget(&b.store);
            if sync::is_account(&b.store) {
                let _ = sync::stop(&b.store, false).await;
            }
            b.emit_all(&app, "account", json!({ "account": null, "note": note }));
            b.emit_all(&app, "sync", sync_info(&b.store));
            Ok(Value::Null)
        }
        Ok(None) => Ok(Value::Null),
        // offline: what we know
        Err(_) => Ok(account::load(&b.store).map(|a| a.public()).unwrap_or(Value::Null)),
    }
}

#[tauri::command]
async fn account_signup(wv: Webview, app: AppHandle, b: B<'_>, name: String, email: String, password: String) -> R<Value> {
    guard(&wv)?;
    no_private()?;
    let (a, secret) = account::signup(&b.store, name.trim(), email.trim(), &password).await?;
    signed_in(&app, &b, &a, &secret);
    Ok(a.public())
}

/// Err with "LINK:" in front = this account has to use "continue with eywa.lol".
/// { ticket } = the password was right, the app code comes next (account_login_2fa)
#[tauri::command]
async fn account_login(wv: Webview, app: AppHandle, b: B<'_>, identifier: String, password: String) -> R<Value> {
    guard(&wv)?;
    no_private()?;
    match account::login(&b.store, identifier.trim(), &password).await {
        Ok(account::Login::Done(a, secret)) => {
            signed_in(&app, &b, &a, &secret);
            Ok(a.public())
        }
        Ok(account::Login::TwoFactor(ticket)) => Ok(json!({ "ticket": ticket })),
        Err((msg, true)) => Err(format!("LINK:{msg}")),
        Err((msg, false)) => Err(msg),
    }
}

#[tauri::command]
async fn account_login_2fa(wv: Webview, app: AppHandle, b: B<'_>, ticket: String, code: String) -> R<Value> {
    guard(&wv)?;
    no_private()?;
    let (a, secret) = account::login_2fa(&b.store, &ticket, code.trim()).await?;
    signed_in(&app, &b, &a, &secret);
    Ok(a.public())
}

/// two-step login for an eywa account: "setup" → {qr, secret}, "enable" + code → {recovery}, "disable" + code
#[tauri::command]
async fn account_2fa(wv: Webview, app: AppHandle, b: B<'_>, action: String, code: Option<String>) -> R<Value> {
    guard(&wv)?;
    if !matches!(action.as_str(), "setup" | "enable" | "disable") {
        return Err("unknown".into());
    }
    let v = account::two_factor(&b.store, &action, code.as_deref().unwrap_or("").trim()).await?;
    // the account changed (on / off): fresh info for the pages
    if action != "setup" {
        if let Ok(Some(account::Fresh::Ok(a, _))) = account::refresh(&b.store).await {
            b.emit_all(&app, "account", json!({ "account": a.public() }));
        }
    }
    Ok(v)
}

static LINK_RUN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// "continue with eywa.lol / google / discord": a code, eywa.lol (or google / discord) opens in a tab, eywa waits for the ok.
/// events: account-link {code} → {done} / {error}
#[tauri::command]
async fn account_link(wv: Webview, app: AppHandle, b: B<'_>, provider: Option<String>) -> R<String> {
    guard(&wv)?;
    no_private()?;
    let (code, secret) = account::link_start().await?;
    let url = Url::parse(&account::link_url(provider.as_deref(), &code)).map_err(|e| e.to_string())?;
    b.inner().open(&app, url, true)?;
    let run = LINK_RUN.fetch_add(1, std::sync::atomic::Ordering::SeqCst) + 1;
    let browser = b.inner().clone();
    tauri::async_runtime::spawn(async move {
        // up to 10 minutes, every 2 seconds (a newer try or a cancel stops this one)
        for _ in 0..300 {
            tokio::time::sleep(Duration::from_secs(2)).await;
            if LINK_RUN.load(std::sync::atomic::Ordering::SeqCst) != run {
                return;
            }
            match account::link_poll(&browser.store, &secret).await {
                Ok(account::Poll::Waiting) | Err(_) => continue,
                Ok(account::Poll::Done(a, s)) => {
                    signed_in(&app, &browser, &a, &s);
                    browser.emit_all(&app, "account-link", json!({ "done": true }));
                    return;
                }
                Ok(account::Poll::Gone) => break,
            }
        }
        browser.emit_all(&app, "account-link", json!({ "error": "The code ran out. Try again." }));
    });
    Ok(code)
}

#[tauri::command]
async fn account_link_cancel(wv: Webview) -> R<()> {
    guard(&wv)?;
    LINK_RUN.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    Ok(())
}

/// sign out. sync with the account stops on this pc; bookmarks and settings stay here
#[tauri::command]
async fn account_logout(wv: Webview, app: AppHandle, b: B<'_>) -> R<()> {
    guard(&wv)?;
    account::logout(&b.store).await;
    if sync::is_account(&b.store) {
        sync::stop(&b.store, false).await?;
    }
    b.emit_all(&app, "account", json!({ "account": null }));
    b.emit_all(&app, "sync", sync_info(&b.store));
    Ok(())
}

#[tauri::command]
async fn sync_status(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(sync_info(&b.store))
}
/// a fresh code to show (sync isn't on until sync_start)
#[tauri::command]
async fn sync_new_code(wv: Webview) -> R<String> {
    guard(&wv)?;
    Ok(sync::new_code())
}
#[tauri::command]
async fn sync_start(wv: Webview, app: AppHandle, b: B<'_>, code: String) -> R<Value> {
    guard(&wv)?;
    sync::start(&b.store, &code)?;
    // the first round right away, so a wrong code shows up now
    let browser = b.inner().clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().map_err(|e| e.to_string())?;
        rt.block_on(sync::run(&browser.store))
    })
    .await
    .map_err(|e| e.to_string())?;
    match res {
        Ok((marks, settings)) => {
            if marks {
                b.emit_all(&app, "bookmarks", b.store.bookmarks());
            }
            if settings {
                let s = b.store.settings.lock().clone();
                b.emit_all(&app, "settings", s);
            }
            Ok(sync_info(&b.store))
        }
        Err(e) => {
            // didn't work: sync stays off
            let _ = sync::stop(&b.store, false).await;
            Err(e)
        }
    }
}
/// "tabs from other devices": what the other pcs had open at their last sync
#[tauri::command]
async fn sync_devices(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    let st = sync::load(&b.store);
    if st.code.is_none() {
        return Ok(json!([]));
    }
    let mut list: Vec<Value> = st
        .others
        .iter()
        .map(|(id, d)| {
            let tabs: Vec<Value> = d["tabs"].as_array().cloned().unwrap_or_default().into_iter().filter_map(|t| {
                let u = t[0].as_str()?;
                (u.starts_with("http://") || u.starts_with("https://")).then(|| json!({ "url": u, "title": t[1].as_str().unwrap_or("") }))
            }).collect();
            json!({ "id": id, "name": d["name"].as_str().unwrap_or("PC"), "app": d["app"].as_str().unwrap_or("Eywa"), "at": d["at"].as_u64().unwrap_or(0), "tabs": tabs })
        })
        .collect();
    list.sort_by(|a, b| b["at"].as_u64().cmp(&a["at"].as_u64()));
    Ok(Value::Array(list))
}

#[tauri::command]
async fn sync_now(wv: Webview) -> R<()> {
    guard(&wv)?;
    kick_sync();
    Ok(())
}
/// the code words, to set up another pc
#[tauri::command]
async fn sync_code(wv: Webview, b: B<'_>) -> R<Option<String>> {
    guard(&wv)?;
    // an account's key isn't something to write down
    Ok(sync::load(&b.store).code.filter(|c| !c.starts_with("acct:")))
}
#[tauri::command]
async fn sync_stop(wv: Webview, app: AppHandle, b: B<'_>, wipe: bool) -> R<()> {
    guard(&wv)?;
    sync::stop(&b.store, wipe).await?;
    b.emit_all(&app, "sync", sync_info(&b.store));
    Ok(())
}

/// the link without its tracking bits (share panel's "copy clean link")
#[tauri::command]
async fn clean_link(wv: Webview, url: String) -> R<String> {
    guard(&wv)?;
    Ok(clean::clean_str(&url))
}

/// the whole page as a png in Downloads (not just what's on screen), then shows it in its folder
#[tauri::command]
async fn screenshot(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>) -> R<String> {
    guard(&wv)?;
    let id = tab_or_active(&b, id)?;
    let t = tab_view(&app, id)?;
    let (tx, rx) = std::sync::mpsc::channel();
    win::devtools_call(&t, "Page.captureScreenshot", r#"{"format":"png","captureBeyondViewport":true}"#.into(), move |r| {
        let _ = tx.send(r);
    });
    let json = tokio::task::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(20)))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|_| "the page didn't answer".to_string())??;
    let data = serde_json::from_str::<serde_json::Value>(&json).ok().and_then(|v| v["data"].as_str().map(str::to_string)).ok_or("no picture came back")?;
    use base64::Engine as _;
    let png = base64::engine::general_purpose::STANDARD.decode(data).map_err(|e| e.to_string())?;
    let dir = dirs::download_dir().unwrap_or_else(|| b.store.dir.join("downloads"));
    let _ = std::fs::create_dir_all(&dir);
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let path = dir.join(format!("eywa-screenshot-{secs}.png"));
    std::fs::write(&path, png).map_err(|e| e.to_string())?;
    let _ = app.opener().reveal_item_in_dir(&path);
    Ok(path.to_string_lossy().into_owned())
}

/// how much memory a tab's page uses (bytes of its renderer process, like chrome's hover card). None = asleep / unknown
#[tauri::command]
async fn tab_memory(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<Option<u64>> {
    guard(&wv)?;
    if b.inner.lock().tabs.iter().any(|t| t.id == id && t.asleep) {
        return Ok(None);
    }
    let t = tab_view(&app, id)?;
    let (tx, rx) = std::sync::mpsc::channel();
    win::tab_memory(&t, move |r| {
        let _ = tx.send(r);
    });
    Ok(tokio::task::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(4))).await.ok().and_then(|r| r.ok()).flatten())
}

/// is eywa pinned to the taskbar? (windows keeps a shortcut for every pinned app in this folder)
#[tauri::command]
async fn is_pinned(wv: Webview) -> R<bool> {
    guard(&wv)?;
    let Some(dir) = dirs::data_dir().map(|d| d.join("Microsoft").join("Internet Explorer").join("Quick Launch").join("User Pinned").join("TaskBar")) else { return Ok(true) };
    let Ok(rd) = std::fs::read_dir(&dir) else { return Ok(true) };
    Ok(rd.flatten().any(|e| e.file_name().to_string_lossy().to_lowercase().starts_with("eywa")))
}

/// a site icon shrunk to 32 px (png). tab icons travel with every tab update to the frame, so they must stay tiny
#[cfg(windows)]
pub fn small_icon(bytes: &[u8]) -> Option<Vec<u8>> {
    let img = image::load_from_memory(bytes).ok()?;
    let img = if img.width() > 32 || img.height() > 32 { img.resize(32, 32, image::imageops::FilterType::Triangle) } else { img };
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Png).ok()?;
    Some(out.into_inner())
}

// ───────────── app icons ─────────────
const APP_ICONS: &[(&str, &[u8], &[u8])] = &[
    ("comet", include_bytes!("../icons/app/comet.png"), include_bytes!("../icons/app/comet.ico")),
    ("teal-solo", include_bytes!("../icons/app/teal-solo.png"), include_bytes!("../icons/app/teal-solo.ico")),
    ("violet-solo", include_bytes!("../icons/app/violet-solo.png"), include_bytes!("../icons/app/violet-solo.ico")),
    ("rose-solo", include_bytes!("../icons/app/rose-solo.png"), include_bytes!("../icons/app/rose-solo.ico")),
    ("gold-solo", include_bytes!("../icons/app/gold-solo.png"), include_bytes!("../icons/app/gold-solo.ico")),
    ("mint-solo", include_bytes!("../icons/app/mint-solo.png"), include_bytes!("../icons/app/mint-solo.ico")),
    ("night", include_bytes!("../icons/app/night.png"), include_bytes!("../icons/app/night.ico")),
    ("teal", include_bytes!("../icons/app/teal.png"), include_bytes!("../icons/app/teal.ico")),
    ("nebula", include_bytes!("../icons/app/nebula.png"), include_bytes!("../icons/app/nebula.ico")),
    ("sunrise", include_bytes!("../icons/app/sunrise.png"), include_bytes!("../icons/app/sunrise.ico")),
    ("aurora", include_bytes!("../icons/app/aurora.png"), include_bytes!("../icons/app/aurora.ico")),
    ("gold", include_bytes!("../icons/app/gold.png"), include_bytes!("../icons/app/gold.ico")),
    ("mono", include_bytes!("../icons/app/mono.png"), include_bytes!("../icons/app/mono.ico")),
    // christmas: the comet in a santa hat with lights along its tail
    ("xmas-solo", include_bytes!("../icons/app/xmas-solo.png"), include_bytes!("../icons/app/xmas-solo.ico")),
    ("xmas", include_bytes!("../icons/app/xmas.png"), include_bytes!("../icons/app/xmas.ico")),
];

/// the window / taskbar icon right away; the desktop, start menu and taskbar shortcuts too
fn apply_app_icon(app: &AppHandle, dir: &std::path::Path, id: &str, shortcuts: bool) {
    let Some((_, png, ico)) = APP_ICONS.iter().find(|(k, _, _)| *k == id) else { return };
    if let Some(w) = app.get_window("main") {
        if let Ok(img) = tauri::image::Image::from_bytes(png) {
            let _ = w.set_icon(img);
        }
    }
    #[cfg(windows)]
    if shortcuts {
        let target = if id == "comet" {
            // back to the icon inside eywa.exe
            std::env::current_exe().map(|p| format!("{},0", p.display())).unwrap_or_default()
        } else {
            let f = dir.join("app-icon.ico");
            if std::fs::write(&f, ico).is_err() {
                return;
            }
            format!("{},0", f.display())
        };
        if target.is_empty() {
            return;
        }
        let ps = format!(
            "$i='{}';$w=New-Object -ComObject WScript.Shell;foreach($p in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'),\"$env:APPDATA\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar\",$env:PUBLIC+'\\Desktop')){{$f=Join-Path $p 'Eywa.lnk';if(Test-Path $f){{$s=$w.CreateShortcut($f);$s.IconLocation=$i;$s.Save()}}}};ie4uinit.exe -show",
            target.replace('\'', "''")
        );
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("powershell").args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps]).creation_flags(0x0800_0000).spawn();
    }
    #[cfg(not(windows))]
    let _ = (dir, ico, shortcuts);
}

#[tauri::command]
async fn set_app_icon(wv: Webview, app: AppHandle, b: B<'_>, id: String) -> R<()> {
    guard(&wv)?;
    if !APP_ICONS.iter().any(|(k, _, _)| *k == id) {
        return Err("unknown icon".into());
    }
    b.store.settings.lock().app_icon = id.clone();
    b.store.save_settings();
    apply_app_icon(&app, &b.store.dir, &id, true);
    b.emit_all(&app, "settings", b.store.settings.lock().clone());
    Ok(())
}

/// windows' proxy settings (eywa uses the same proxy as the rest of the pc)
#[tauri::command]
async fn open_proxy_settings(wv: Webview) -> R<()> {
    guard(&wv)?;
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("cmd").raw_arg("/C start \"\" ms-settings:network-proxy").creation_flags(0x0800_0000).spawn().map_err(|e| e.to_string())?;
    }
    Ok(())
}

const ZOOMS: &[f64] = &[0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0];

/// step: 1 bigger, -1 smaller, 0 back to 100%
#[tauri::command]
async fn zoom(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>, step: i32) -> R<f64> {
    guard(&wv)?;
    let id = tab_or_active(&b, id)?;
    let cur = b.inner.lock().tabs.iter().find(|t| t.id == id).map(|t| t.zoom).unwrap_or(1.0);
    let i = ZOOMS.iter().position(|z| (*z - cur).abs() < 0.001).unwrap_or(7) as i32;
    let next = if step == 0 { 1.0 } else { ZOOMS[(i + step).clamp(0, ZOOMS.len() as i32 - 1) as usize] };
    tab_view(&app, id)?.set_zoom(next).map_err(|e| e.to_string())?;
    b.update(id, |t| t.zoom = next);
    b.changed(&app);
    Ok(next)
}

/// find in page (the find bar in the toolbar). returns whether something was found
#[tauri::command]
async fn find(wv: Webview, app: AppHandle, b: B<'_>, text: String, backwards: bool) -> R<()> {
    guard(&wv)?;
    let id = tab_or_active(&b, None)?;
    let t = tab_view(&app, id)?;
    if text.is_empty() {
        let _ = t.eval("window.getSelection&&window.getSelection().removeAllRanges()");
        return Ok(());
    }
    let q = serde_json::to_string(&text).unwrap();
    let _ = t.eval(format!("window.find({q},false,{backwards},true,false,false,false)"));
    Ok(())
}

// ───────────── popup layer ─────────────

/// questions that wait for an answer ("add this extension?", "this site wants a pop-up", "open this app?", a
/// page's alert …). they stay until they're answered: a tab card, a toast, the address bar's list, a new tab or a
/// click elsewhere neither replaces nor closes them (that used to count as "no" and broke installing extensions)
const ASKS: [&str; 7] = ["extconfirm", "popupask", "external", "permission", "dialog", "auth", "adwall"];
fn asking() -> bool {
    PANEL.lock()["kind"].as_str().map(|k| ASKS.contains(&k)).unwrap_or(false)
}

/// closes the popup layer, unless a question in it still waits for its answer
fn close_overlay(app: &AppHandle, b: &Browser) {
    if b.inner.lock().overlay && asking() {
        return;
    }
    close_overlay_now(app, b);
}

fn close_overlay_now(app: &AppHandle, b: &Browser) {
    let was = std::mem::replace(&mut b.inner.lock().overlay, false);
    if was {
        let panel = std::mem::replace(&mut *PANEL.lock(), Value::Null);
        // "add this extension?" closed without its own answer (the box answers before it closes): that's a no
        if panel["kind"] == "extconfirm" {
            if let Some(tx) = panel["info"]["token"].as_u64().and_then(|t| EXT_ASK.lock().remove(&t)) {
                let _ = tx.send(false);
            }
        }
        browser::OVERLAY_PENDING.store(0, Ordering::Relaxed);
        let kind = panel["kind"].as_str().unwrap_or("").to_string();
        // first the layer empties itself, then it hides: a hidden webview keeps its last picture, and that old
        // popup flashed up for a moment the next time a popup opened somewhere else
        b.emit_all(app, "overlay-closed", kind);
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(45));
            let b = app.state::<Arc<Browser>>().inner().clone();
            if !b.inner.lock().overlay {
                place_overlay(&app, &b, false);
            }
        });
    }
}

/// puts the popup layer where it belongs (or hides it), without touching the tabs. re-laying out every tab
/// on each popup resize made popups flicker while their rows animated in
fn place_overlay(app: &AppHandle, b: &Browser, show: bool) {
    let Some(ov) = app.get_webview("overlay") else { return };
    let (on, r) = {
        let g = b.inner.lock();
        (g.overlay, g.overlay_rect)
    };
    if !on {
        let _ = ov.hide();
        return;
    }
    let _ = ov.set_bounds(tauri::Rect { position: tauri::LogicalPosition::new(r.x, r.y).into(), size: tauri::LogicalSize::new(r.w.max(1.0), r.h.max(1.0)).into() });
    if show {
        let _ = ov.show();
        crate::win::bring_to_front(&ov);
    }
}

/// shows a popup that finished drawing (or waited long enough)
fn reveal_overlay(app: &AppHandle, b: &Browser, seq: u64) {
    if seq == 0 || browser::OVERLAY_PENDING.compare_exchange(seq, 0, Ordering::Relaxed, Ordering::Relaxed).is_err() {
        return;
    }
    if b.inner.lock().overlay {
        place_overlay(app, b, true);
    }
}

/// the popup layer drew the popup with this number: show it now
#[tauri::command]
async fn overlay_ready(wv: Webview, app: AppHandle, b: B<'_>, seq: u64) -> R<()> {
    guard(&wv)?;
    reveal_overlay(&app, &b, seq);
    Ok(())
}

/// show a popup above the page. panel = what to draw ({kind:"shields"|"menu"|"suggest"|…, …}),
/// x/y/w/h = where, in window coordinates
#[tauri::command]
async fn overlay_open(wv: Webview, app: AppHandle, b: B<'_>, panel: Value, x: f64, y: f64, w: f64, h: f64) -> R<()> {
    guard(&wv)?;
    // a question waits for its answer: only another question may take its place
    let new_ask = panel["kind"].as_str().map(|k| ASKS.contains(&k)).unwrap_or(false);
    if !new_ask && b.inner.lock().overlay && asking() {
        return Ok(());
    }
    // every opening gets its own number: the popup layer redraws (and animates in) even for the same kind
    static SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let mut panel = panel;
    // the address bar's list updating while it's open (typing, arrows, the mouse) keeps its number: the same
    // list redraws in place instead of fading in again on every key
    let keep = {
        let cur = PANEL.lock();
        (panel["kind"] == "suggest" && cur["kind"] == "suggest" && b.inner.lock().overlay).then(|| cur["__seq"].clone())
    };
    if let Some(o) = panel.as_object_mut() {
        let seq = keep.clone().filter(|v| v.is_u64()).unwrap_or_else(|| json!(SEQ.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
        o.insert("__seq".into(), seq);
    }
    *PANEL.lock() = panel.clone();
    let takes_focus = !matches!(panel["kind"].as_str(), Some("suggest" | "tabcard" | "toast" | "tip" | "sitenote" | "winnote" | "pwfill" | "pkfill"));
    // the same place as now (the address bar's list on every key): nothing to move, only the new content.
    // only the popup layer moves, never the tabs (that made typing in the address bar lag)
    let seq = panel["__seq"].as_u64().unwrap_or(0);
    let (was_on, moved) = {
        let mut g = b.inner.lock();
        // the address bar's list measures itself (overlay_fit): a new key keeps that height instead of the
        // bar's guess, so the layer doesn't jump between the two on every key
        let h = if keep.is_some() && g.overlay && (g.overlay_rect.x - x).abs() < 0.5 && (g.overlay_rect.y - y).abs() < 0.5 && (g.overlay_rect.w - w).abs() < 0.5 { g.overlay_rect.h } else { h };
        let r = &g.overlay_rect;
        let same = g.overlay && (r.x - x).abs() < 0.5 && (r.y - y).abs() < 0.5 && (r.w - w).abs() < 0.5 && (r.h - h).abs() < 0.5;
        let was = g.overlay;
        g.overlay = true;
        g.overlay_rect = Bounds { x, y, w, h };
        (was, !same)
    };
    if keep.is_some() {
        // the same list, new rows: draw in place
        if moved {
            place_overlay(&app, &b, false);
        }
        b.emit_all(&app, "panel", panel.clone());
    } else {
        // a new popup: the layer stays hidden while it draws, then shows (overlay_ready). the old popup or an
        // empty box never flashes up at the new place
        browser::OVERLAY_PENDING.store(seq, Ordering::Relaxed);
        if was_on {
            if let Some(ov) = app.get_webview("overlay") {
                let _ = ov.hide();
            }
        }
        place_overlay(&app, &b, false);
        b.emit_all(&app, "panel", panel.clone());
        // in case the layer never answers (it's still loading): show it anyway a moment later
        let (app2, b2) = (app.clone(), b.inner().clone());
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(140));
            reveal_overlay(&app2, &b2, seq);
        });
    }
    // menus take the keyboard (esc closes, a click elsewhere closes). suggestions leave it in the address bar
    if takes_focus {
        if let Some(ov) = app.get_webview("overlay") {
            let _ = ov.set_focus();
        }
    }
    Ok(())
}

/// the popup measured its content: make the layer exactly that tall (never past the window's bottom)
#[tauri::command]
async fn overlay_fit(wv: Webview, app: AppHandle, b: B<'_>, h: f64) -> R<()> {
    guard(&wv)?;
    let win_h = app
        .get_window("main")
        .and_then(|w| Some(w.inner_size().ok()?.to_logical::<f64>(w.scale_factor().ok()?).height))
        .unwrap_or(2000.0);
    {
        let mut g = b.inner.lock();
        if !g.overlay {
            return Ok(());
        }
        let r = &mut g.overlay_rect;
        let fit = h.clamp(60.0, (win_h - r.y - 8.0).max(120.0));
        if (fit - r.h).abs() < 1.0 {
            return Ok(());
        }
        // the address bar's list: the layer only grows while it's open. every resize re-lays out all of the
        // window's webviews, and shrinking it on each key (3 rows, 9 rows, 6 …) made typing in the bar lag.
        // the card inside is as tall as its rows, the rest of the layer is see-through
        if fit < r.h && PANEL.lock()["kind"] == "suggest" {
            return Ok(());
        }
        r.h = fit;
    }
    place_overlay(&app, &b, false);
    Ok(())
}

#[tauri::command]
async fn overlay_panel(wv: Webview) -> R<Value> {
    guard(&wv)?;
    Ok(PANEL.lock().clone())
}

#[tauri::command]
async fn overlay_close(wv: Webview, app: AppHandle, b: B<'_>) -> R<()> {
    guard(&wv)?;
    // the popup layer itself closing (a question answered, esc): always. the frame asking: not over a question
    if wv.label() == "overlay" {
        close_overlay_now(&app, &b);
    } else {
        close_overlay(&app, &b);
    }
    Ok(())
}

/// a message between the popup layer and the ui (e.g. "this suggestion was clicked")
#[tauri::command]
async fn overlay_msg(wv: Webview, app: AppHandle, b: B<'_>, msg: Value) -> R<()> {
    guard(&wv)?;
    b.emit_all(&app, "overlay-msg", msg);
    Ok(())
}

// ───────────── address bar suggestions ─────────────

#[tauri::command]
async fn suggest(wv: Webview, b: B<'_>, q: String) -> R<Value> {
    guard(&wv)?;
    let q = q.trim().to_string();
    if q.is_empty() {
        return Ok(json!({ "local": [], "search": [] }));
    }
    // your bookmarks, past searches and history: the database work runs off the async threads (it used to block
    // them on every key you typed, so everything else waited too), and the web suggestions come separately
    // (suggest_web), so the list shows your own things right away instead of waiting for the network
    let store = b.store.clone();
    let out = tauri::async_runtime::spawn_blocking(move || {
        let lower = q.to_lowercase();
        let mut local: Vec<Value> = vec![];
        for bm in store.bookmarks() {
            if local.len() >= 3 {
                break;
            }
            if bm.url.to_lowercase().contains(&lower) || bm.title.to_lowercase().contains(&lower) {
                local.push(json!({ "url": bm.url, "title": bm.title, "kind": "bookmark" }));
            }
        }
        // what you searched before, like other browsers (a clock in the list)
        let past = store.past_searches(&q, 3);
        for h in store.history_often(&q, 8) {
            if local.len() >= 6 {
                break;
            }
            if local.iter().any(|x| x["url"] == h.url.as_str()) {
                continue;
            }
            local.push(json!({ "url": h.url, "title": h.title, "kind": "history" }));
        }
        // each site's icon, if Eywa has seen it before
        let hosts: Vec<String> = local.iter().filter_map(|x| x["url"].as_str().and_then(|u| url::Url::parse(u).ok()).and_then(|u| u.host_str().map(String::from))).collect();
        let icons = store.icons(&hosts);
        for x in local.iter_mut() {
            let host = x["url"].as_str().and_then(|u| url::Url::parse(u).ok()).and_then(|u| u.host_str().map(String::from)).unwrap_or_default();
            if let Some(i) = icons.get(&host) {
                x["icon"] = json!(i);
            }
        }
        json!({ "local": local, "search": [], "past": past })
    })
    .await
    .map_err(|e| e.to_string())?;
    Ok(out)
}

/// search suggestions while you type (duckduckgo's public endpoint, nothing but the typed text is sent). on its
/// own so a slow answer never holds up the rest of the list
#[tauri::command]
async fn suggest_web(wv: Webview, b: B<'_>, q: String) -> R<Vec<String>> {
    guard(&wv)?;
    let q = q.trim().to_string();
    let wanted = b.store.settings.lock().search_suggestions;
    if !wanted || q.is_empty() || q.len() >= 120 || q.contains("://") {
        return Ok(vec![]);
    }
    let lower = q.to_lowercase();
    let url = format!("https://duckduckgo.com/ac/?q={}&type=list", urlencode(&q));
    let r = tokio::time::timeout(Duration::from_millis(2500), async { HTTP.get(url).send().await?.json::<Value>().await }).await;
    let Ok(Ok(v)) = r else { return Ok(vec![]) };
    Ok(v.get(1).and_then(|a| a.as_array()).map(|arr| arr.iter().filter_map(|s| s.as_str().map(String::from)).filter(|s| s.to_lowercase() != lower).take(6).collect()).unwrap_or_default())
}

/// the icon windows shows for a file (explorer's, like brave's download list), as a data: url. none: the list
/// draws its own. one per file type, except programs and shortcuts, which each have their own
#[tauri::command]
async fn file_icon(wv: Webview, path: String) -> R<Option<String>> {
    guard(&wv)?;
    static CACHE: Lazy<Mutex<std::collections::HashMap<String, Option<String>>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
    let ext = std::path::Path::new(&path).extension().map(|e| e.to_string_lossy().to_ascii_lowercase()).unwrap_or_default();
    let own = matches!(ext.as_str(), "exe" | "lnk" | "ico" | "msi" | "url" | "appref-ms");
    let key = if own { path.to_ascii_lowercase() } else { format!(".{ext}") };
    if let Some(v) = CACHE.lock().get(&key) {
        return Ok(v.clone());
    }
    let p = path.clone();
    let got = tauri::async_runtime::spawn_blocking(move || shell_icon(&p)).await.ok().flatten();
    CACHE.lock().insert(key, got.clone());
    Ok(got)
}

#[cfg(not(windows))]
fn shell_icon(_path: &str) -> Option<String> {
    None
}

#[cfg(windows)]
fn shell_icon(path: &str) -> Option<String> {
    use base64::Engine;
    use windows::core::PCWSTR;
    use windows::Win32::Graphics::Gdi::{DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HGDIOBJ};
    use windows::Win32::Storage::FileSystem::FILE_ATTRIBUTE_NORMAL;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{SHGetFileInfoW, SHFILEINFOW, SHGFI_ICON, SHGFI_LARGEICON, SHGFI_USEFILEATTRIBUTES};
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, GetIconInfo, ICONINFO};
    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let exists = std::path::Path::new(path).exists();
        // a file that's gone (moved, deleted): the icon of its type
        let wide: Vec<u16> = path.encode_utf16().chain([0]).collect();
        let mut info = SHFILEINFOW::default();
        let mut flags = SHGFI_ICON | SHGFI_LARGEICON;
        if !exists {
            flags |= SHGFI_USEFILEATTRIBUTES;
        }
        let r = SHGetFileInfoW(PCWSTR(wide.as_ptr()), FILE_ATTRIBUTE_NORMAL, Some(&mut info), std::mem::size_of::<SHFILEINFOW>() as u32, flags);
        // SHFILEINFOW is packed on 32-bit windows: read the handle out by copy, never by reference
        let hicon = std::ptr::addr_of!(info.hIcon).read_unaligned();
        if r == 0 || hicon.is_invalid() {
            return None;
        }
        let mut ii = ICONINFO::default();
        if GetIconInfo(hicon, &mut ii).is_err() {
            let _ = DestroyIcon(hicon);
            return None;
        }
        let mut bm = BITMAP::default();
        GetObjectW(HGDIOBJ(ii.hbmColor.0), std::mem::size_of::<BITMAP>() as i32, Some(&mut bm as *mut BITMAP as *mut core::ffi::c_void));
        let (w, h) = (bm.bmWidth, bm.bmHeight);
        let mut out = None;
        if w > 0 && h > 0 && w <= 256 && h <= 256 {
            let mut bi = BITMAPINFO::default();
            bi.bmiHeader = BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, biCompression: BI_RGB.0, ..Default::default() };
            let mut buf = vec![0u8; (w * h * 4) as usize];
            let dc = GetDC(None);
            let lines = GetDIBits(dc, ii.hbmColor, 0, h as u32, Some(buf.as_mut_ptr() as *mut core::ffi::c_void), &mut bi, DIB_RGB_COLORS);
            ReleaseDC(None, dc);
            if lines > 0 {
                // old icons have no alpha (their mask does it): then every pixel counts
                let alpha = buf.chunks(4).any(|p| p[3] != 0);
                for p in buf.chunks_mut(4) {
                    p.swap(0, 2);
                    if !alpha {
                        p[3] = 255;
                    }
                }
                if let Some(img) = image::RgbaImage::from_raw(w as u32, h as u32, buf) {
                    let mut png = std::io::Cursor::new(Vec::new());
                    if img.write_to(&mut png, image::ImageFormat::Png).is_ok() {
                        out = Some(format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(png.into_inner())));
                    }
                }
            }
        }
        let _ = DeleteObject(HGDIOBJ(ii.hbmColor.0));
        let _ = DeleteObject(HGDIOBJ(ii.hbmMask.0));
        let _ = DestroyIcon(hicon);
        out
    }
}

/// site icons Eywa has kept, for lists (history, bookmarks, the new tab)
#[tauri::command]
async fn site_icons(wv: Webview, app: AppHandle, b: B<'_>, hosts: Vec<String>) -> R<std::collections::HashMap<String, String>> {
    guard(&wv)?;
    let hosts: Vec<String> = hosts.into_iter().take(200).collect();
    let have = b.store.icons(&hosts);
    // sites Eywa never kept an icon for (bookmarks from an import, sites from before the icon cache):
    // ask the site itself for its icon, once per run, and tell the lists when it's there
    if !crate::is_private_window() {
        let missing: Vec<String> = {
            let mut tried = ICON_TRIED.lock();
            hosts.iter().filter(|h| !have.contains_key(*h) && icon_host_ok(h) && tried.insert((*h).clone())).cloned().collect()
        };
        for h in missing {
            let (app, b) = (app.clone(), b.inner().clone());
            tauri::async_runtime::spawn(async move {
                let _permit = ICON_SLOTS.acquire().await;
                if let Some(data) = fetch_site_icon(&h).await {
                    b.store.set_icon(&h, &data);
                    b.emit_all(&app, "site-icon", json!({ "host": h, "data": data }));
                }
            });
        }
    }
    Ok(have)
}

static ICON_TRIED: Lazy<Mutex<std::collections::HashSet<String>>> = Lazy::new(|| Mutex::new(std::collections::HashSet::new()));
static ICON_SLOTS: Lazy<tokio::sync::Semaphore> = Lazy::new(|| tokio::sync::Semaphore::new(4));
static ICON_HTTP: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(8))
        .redirect(reqwest::redirect::Policy::limited(5))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36")
        .build()
        .unwrap()
});

/// only real sites on the internet, nothing on the PC or the home network
fn icon_host_ok(h: &str) -> bool {
    h.contains('.') && h.parse::<std::net::IpAddr>().is_err() && !h.ends_with(".local") && !h.ends_with(".localhost") && !h.ends_with(".lan") && h.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')
}

/// the icon a site names in its page (<link rel="icon">, the biggest that fits), else its /favicon.ico, as a data: URL
async fn fetch_site_icon(host: &str) -> Option<String> {
    use base64::Engine;
    static LINK: Lazy<regex::Regex> = Lazy::new(|| regex::Regex::new(r#"(?is)<link\b[^>]*>"#).unwrap());
    static ATTR: Lazy<regex::Regex> = Lazy::new(|| regex::Regex::new(r#"(?is)([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))"#).unwrap());
    let page = Url::parse(&format!("https://{host}/")).ok()?;
    let mut cands: Vec<(i32, Url)> = vec![];
    if let Ok(r) = ICON_HTTP.get(page.clone()).header("accept", "text/html").send().await {
        let base = r.url().clone();
        if r.status().is_success() {
            if let Ok(body) = r.text().await {
                let head = &body[..body.len().min(200_000)];
                for l in LINK.find_iter(head) {
                    let mut rel = String::new();
                    let (mut href, mut sizes, mut ty) = (String::new(), String::new(), String::new());
                    for c in ATTR.captures_iter(l.as_str()) {
                        let v = c.get(2).or(c.get(3)).or(c.get(4)).map(|m| m.as_str()).unwrap_or("").to_string();
                        match c[1].to_ascii_lowercase().as_str() {
                            "rel" => rel = v.to_ascii_lowercase(),
                            "href" => href = v.replace("&amp;", "&"),
                            "sizes" => sizes = v.to_ascii_lowercase(),
                            "type" => ty = v.to_ascii_lowercase(),
                            _ => {}
                        }
                    }
                    let words: Vec<&str> = rel.split_whitespace().collect();
                    let touch = words.iter().any(|w| w.starts_with("apple-touch-icon"));
                    if href.is_empty() || !(words.contains(&"icon") || touch) || words.contains(&"mask-icon") {
                        continue;
                    }
                    let Ok(u) = base.join(&href) else { continue };
                    if !matches!(u.scheme(), "https" | "http" | "data") {
                        continue;
                    }
                    // around 32 px is best; svg scales; touch icons are a good second choice
                    let px = sizes.split(|c: char| c == 'x' || c.is_whitespace()).next().and_then(|n| n.parse::<i32>().ok()).unwrap_or(0);
                    let score = if ty.contains("svg") || href.ends_with(".svg") { 60 } else if touch { 40 } else if px == 0 { 50 } else if px >= 32 && px <= 96 { 80 } else if px > 96 { 55 } else { 45 };
                    cands.push((score, u));
                }
            }
        }
        cands.sort_by(|a, b| b.0.cmp(&a.0));
        if let Ok(u) = base.join("/favicon.ico") {
            cands.push((0, u));
        }
    } else if let Ok(u) = page.join("/favicon.ico") {
        cands.push((0, u));
    }
    for (_, u) in cands.into_iter().take(4) {
        if u.scheme() == "data" {
            let s = u.as_str();
            if s.starts_with("data:image/") && s.len() < 300_000 {
                return Some(s.to_string());
            }
            continue;
        }
        let Ok(r) = ICON_HTTP.get(u).send().await else { continue };
        if !r.status().is_success() {
            continue;
        }
        let ct = r.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").split(';').next().unwrap_or("").trim().to_ascii_lowercase();
        let Ok(bytes) = r.bytes().await else { continue };
        if bytes.is_empty() || bytes.len() > 250_000 {
            continue;
        }
        // what the bytes really are (servers often say text/html or octet-stream)
        let mime = if bytes.starts_with(b"\x89PNG") {
            "image/png"
        } else if bytes.starts_with(&[0, 0, 1, 0]) {
            "image/x-icon"
        } else if bytes.starts_with(b"GIF8") {
            "image/gif"
        } else if bytes.starts_with(&[0xFF, 0xD8]) {
            "image/jpeg"
        } else if bytes.len() > 12 && &bytes[0..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
            "image/webp"
        } else if ct.contains("svg") || String::from_utf8_lossy(&bytes[..bytes.len().min(400)]).contains("<svg") {
            "image/svg+xml"
        } else {
            continue;
        };
        return Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes)));
    }
    None
}

fn urlencode(s: &str) -> String {
    url::form_urlencoded::byte_serialize(s.as_bytes()).collect()
}

// ───────────── settings ─────────────

#[tauri::command]
async fn settings_get(wv: Webview, b: B<'_>) -> R<Settings> {
    guard(&wv)?;
    Ok(b.store.settings.lock().clone())
}

/// settings back to how they came (workspaces, web panels and the welcome page stay)
#[tauri::command]
async fn settings_reset(wv: Webview, app: AppHandle, b: B<'_>) -> R<()> {
    guard(&wv)?;
    let fresh = {
        let mut g = b.store.settings.lock();
        let mut d = Settings::default();
        d.workspaces = std::mem::take(&mut g.workspaces);
        d.panels = std::mem::take(&mut g.panels);
        d.profile = std::mem::take(&mut g.profile);
        d.welcomed = true;
        *g = d.clone();
        d
    };
    b.store.save_settings();
    b.emit_all(&app, "settings", fresh);
    Ok(())
}

/// "translate this page?" answered: "site" / "lang" never ask again (saved), "later" not again on this site until
/// eywa restarts. saved here in one place, not by the popup sending all settings back (its copy could be old,
/// and then the next settings save from the window threw your "never" away again)
#[tauri::command]
async fn translate_never(wv: Webview, app: AppHandle, b: B<'_>, kind: String, value: String) -> R<()> {
    guard(&wv)?;
    let v = value.trim().trim_start_matches("www.").to_lowercase();
    if v.is_empty() || v.len() > 200 {
        return Ok(());
    }
    if kind == "later" {
        browser::TRANSLATE_SKIP.lock().insert(value.trim().to_lowercase());
        browser::TRANSLATE_SKIP.lock().insert(v);
        return Ok(());
    }
    let key = if kind == "lang" { "neverTranslateLangs" } else { "neverTranslateSites" };
    let s = {
        let mut s = b.store.settings.lock();
        if !s.custom.is_object() {
            s.custom = json!({});
        }
        let mut list: Vec<Value> = s.custom[key].as_array().cloned().unwrap_or_default();
        if !list.iter().any(|x| x.as_str() == Some(v.as_str())) {
            list.push(json!(v));
        }
        s.custom[key] = Value::Array(list);
        s.clone()
    };
    b.store.save_settings();
    b.emit_all(&app, "settings", s);
    Ok(())
}

#[tauri::command]
async fn settings_set(wv: Webview, app: AppHandle, b: B<'_>, settings: Settings) -> R<()> {
    guard(&wv)?;
    let old = std::mem::replace(&mut *b.store.settings.lock(), settings.clone());
    b.store.save_settings();
    // a setting that travels changed: tell sync
    let (a, z) = (serde_json::to_value(&old).unwrap_or_default(), serde_json::to_value(&settings).unwrap_or_default());
    if sync::SYNCED_KEYS.iter().any(|k| a.get(*k) != z.get(*k)) {
        sync::touch_settings(&b.store);
        kick_sync();
    }
    // websites dark / light: every tab (private tabs have their own profile)
    if old.site_theme != settings.site_theme {
        let ids: Vec<u32> = b.inner.lock().tabs.iter().map(|t| t.id).collect();
        for id in ids {
            if let Some(t) = app.get_webview(&label(id)) {
                win::set_color_scheme(&t, settings.site_theme.clone());
            }
        }
    }
    // ambient mode on / off: every open page right away
    if ambient::is_on(&old.custom) != ambient::is_on(&settings.custom) {
        let on = ambient::is_on(&settings.custom);
        let ids: Vec<u32> = b.inner.lock().tabs.iter().map(|t| t.id).collect();
        for id in ids {
            if let Some(t) = app.get_webview(&label(id)) {
                let _ = t.eval(ambient::toggle_js(on));
            }
        }
        if !on {
            b.inner.lock().tabs.iter_mut().for_each(|t| t.vtint = None);
            b.changed(&app);
        }
    }
    if old.shields != settings.shields {
        win::shields_changed(&app);
    }
    // other filter lists (cookie banners, aggressive, social, annoyances): build the ad blocker again
    if shields::Lists::of(&old) != shields::Lists::of(&settings) {
        let dir = b.store.dir.clone();
        let lists = shields::Lists::of(&settings);
        std::thread::spawn(move || {
            if let Ok(rt) = tokio::runtime::Builder::new_current_thread().enable_all().build() {
                let _ = rt.block_on(shields::refresh(&dir, lists));
            }
        });
    }
    b.emit_all(&app, "settings", settings);
    Ok(())
}

// ───────────── page menu, dialogs, permissions ─────────────

/// copy / cut / paste / select all … inside a page or eywa's own frame (from our right-click menu)
#[tauri::command]
async fn page_key(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>, key: String, ui: Option<bool>) -> R<()> {
    guard(&wv)?;
    let target = if ui.unwrap_or(false) { app.get_webview("ui").ok_or("no frame")? } else { tab_view(&app, tab_or_active(&b, id)?)? };
    let (mods, k): (&[&str], char) = match key.as_str() {
        "copy" => (&["ctrl"], 'c'),
        "cut" => (&["ctrl"], 'x'),
        "paste" => (&["ctrl"], 'v'),
        "paste-plain" => (&["ctrl", "shift"], 'v'),
        "all" => (&["ctrl"], 'a'),
        "undo" => (&["ctrl"], 'z'),
        "redo" => (&["ctrl"], 'y'),
        "emoji" => (&["win"], '.'),
        _ => return Err("unknown".into()),
    };
    win::send_keys(&target, mods, k);
    Ok(())
}

/// "copy image": the picture itself onto the clipboard (as png), not just its address
#[tauri::command]
async fn copy_image(wv: Webview, src: String) -> R<()> {
    guard(&wv)?;
    let bytes: Vec<u8> = if let Some(data) = src.strip_prefix("data:") {
        let (_, b64) = data.split_once(";base64,").ok_or("not a picture")?;
        base64::Engine::decode(&base64::engine::general_purpose::STANDARD, b64.trim()).map_err(|e| e.to_string())?
    } else if src.starts_with("http://") || src.starts_with("https://") {
        let r = reqwest::Client::builder().timeout(Duration::from_secs(20)).build().map_err(|e| e.to_string())?.get(&src).send().await.map_err(|e| e.to_string())?;
        r.bytes().await.map_err(|e| e.to_string())?.to_vec()
    } else {
        return Err("This picture can't be copied".into());
    };
    #[cfg(windows)]
    {
        let img = image::load_from_memory(&bytes).map_err(|_| "That picture format can't be copied".to_string())?.to_rgba8();
        let (w, h) = img.dimensions();
        let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
        cb.set_image(arboard::ImageData { width: w as usize, height: h as usize, bytes: std::borrow::Cow::Owned(img.into_raw()) }).map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    let _ = bytes;
    Ok(())
}

/// the answer to a page's alert / confirm / prompt
#[tauri::command]
async fn dialog_answer(wv: Webview, app: AppHandle, id: u64, ok: bool, text: Option<String>) -> R<()> {
    guard(&wv)?;
    app.run_on_main_thread(move || win::answer(id, ok, text)).map_err(|e| e.to_string())
}

// ───────────── a site opening an app (roblox-player:, discord:, steam: …) ─────────────

static EXTERNAL: Lazy<Mutex<std::collections::HashMap<u64, (String, String, String)>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
static EXTERNAL_NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

/// "roblox-player" → "Roblox Player"
fn app_name(scheme: &str) -> String {
    scheme
        .split(|c: char| c == '-' || c == '_' || c == '.' || c == '+')
        .filter(|w| !w.is_empty())
        .map(|w| {
            let mut c = w.chars();
            c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default()
        })
        .collect::<Vec<_>>()
        .join(" ")
}

fn launch_external(app: &AppHandle, uri: &str) {
    let _ = app.opener().open_url(uri, None::<&str>);
}

/// a page wants to open an app: remembered answer, or eywa's question (page-external)
pub fn external_ask(app: &AppHandle, b: &Browser, tab: u32, uri: String, origin: String) {
    let scheme = uri.split(':').next().unwrap_or("").to_ascii_lowercase();
    // only plain app links (no javascript:, file: … those never get here, but to be sure)
    if scheme.is_empty() || scheme.len() > 40 || !scheme.chars().all(|c| c.is_ascii_alphanumeric() || "-+.".contains(c)) || matches!(scheme.as_str(), "javascript" | "file" | "data" | "vbscript") {
        return;
    }
    let site = shields::site_of(&origin).unwrap_or_default();
    if let Some(allow) = b.store.settings.lock().permissions.get(&format!("{site}|app:{scheme}")).copied() {
        if allow {
            launch_external(app, &uri);
        }
        return;
    }
    let id = EXTERNAL_NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    EXTERNAL.lock().insert(id, (uri, site.clone(), scheme.clone()));
    let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview("ui"), "page-external", json!({ "id": id, "tab": tab, "site": site, "app": app_name(&scheme) }));
}

/// tabs a page opened (links with target=_blank, window.open): when one turns straight into a download it closes again
static OPENED_BY_PAGE: Lazy<Mutex<std::collections::HashMap<u32, std::time::Instant>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
pub fn opened_by_page(tab: u32) {
    let mut m = OPENED_BY_PAGE.lock();
    m.retain(|_, t| t.elapsed().as_secs() < 60);
    m.insert(tab, std::time::Instant::now());
}
/// a page opened this tab a moment ago (without using up the mark)
pub fn opened_by_page_fresh(tab: u32) -> bool {
    OPENED_BY_PAGE.lock().get(&tab).is_some_and(|t| t.elapsed().as_secs() < 30)
}

/// a file eywa downloads itself (a song or video a page opened a tab for): into Downloads, or where you pick when
/// "ask where to save" is on. it shows in the downloads list with its progress like any other download
pub async fn download_direct(app: AppHandle, b: std::sync::Arc<Browser>, u: Url) {
    download_named(app, b, u, None).await
}
/// the same, with the name the page gave the file (a link's download="…")
pub async fn download_named(app: AppHandle, b: std::sync::Arc<Browser>, u: Url, given: Option<String>) {
    let name = given.unwrap_or_else(|| u.path_segments().and_then(|mut s| s.next_back()).map(|n| url::form_urlencoded::parse(n.as_bytes()).map(|(k, v)| if v.is_empty() { k.into_owned() } else { format!("{k}={v}") }).collect::<String>()).filter(|n| !n.is_empty()).unwrap_or_else(|| "download".into()));
    let name: String = name.chars().map(|c| if r#"<>:"/\|?*"#.contains(c) || c.is_control() { '_' } else { c }).collect();
    let mut path = browser::unique_path(&b.downloads, &name);
    #[cfg(windows)]
    if b.store.settings.lock().ask_download {
        let (dir, n) = (b.downloads.clone(), name.clone());
        let picked = tauri::async_runtime::spawn_blocking(move || rfd::FileDialog::new().set_directory(&dir).set_file_name(&n).set_title("Save as").save_file()).await.ok().flatten();
        match picked {
            Some(p) => path = p,
            None => return,
        }
    }
    let at = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    let set = |state: &str, got: u64, total: Option<u64>| {
        {
            let mut log = b.download_log.lock();
            if let Some(e) = log.iter_mut().find(|e| e["id"] == json!(at)) {
                e["state"] = json!(state);
                e["got"] = json!(got);
                if let Some(t) = total {
                    e["total"] = json!(t);
                }
            } else {
                log.insert(0, json!({ "id": at, "state": state, "url": u.to_string(), "path": path, "name": path.file_name().map(|n| n.to_string_lossy().to_string()), "at": at, "got": got, "total": total }));
                log.truncate(200);
            }
        }
        b.emit_all(&app, "downloads", b.download_log.lock().clone());
    };
    set("running", 0, None);
    let res = async {
        let mut r = reqwest::Client::builder().user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0 Safari/537.36").build().map_err(|e| e.to_string())?.get(u.clone()).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
        let total = r.content_length();
        let mut f = std::fs::File::create(&path).map_err(|e| e.to_string())?;
        let mut got = 0u64;
        let mut last = std::time::Instant::now();
        while let Some(chunk) = r.chunk().await.map_err(|e| e.to_string())? {
            std::io::Write::write_all(&mut f, &chunk).map_err(|e| e.to_string())?;
            got += chunk.len() as u64;
            if last.elapsed().as_millis() > 300 {
                last = std::time::Instant::now();
                set("running", got, total);
            }
        }
        Ok::<(u64, Option<u64>), String>((got, total))
    }
    .await;
    match res {
        Ok((got, total)) => set("done", got, total.or(Some(got))),
        Err(_) => {
            let _ = std::fs::remove_file(&path);
            set("failed", 0, None);
        }
    }
}

pub fn just_opened_by_page(tab: u32) -> bool {
    OPENED_BY_PAGE.lock().remove(&tab).is_some_and(|t| t.elapsed().as_secs() < 30)
}

/// tabs a page opened only for a download: they close once the download is done (closing them right away
/// stopped the download, the webview it belongs to was gone)
pub static CLOSE_AFTER_DL: Lazy<Mutex<std::collections::HashSet<u32>>> = Lazy::new(|| Mutex::new(std::collections::HashSet::new()));

/// pop-ups waiting for an answer: id → (tab, address, site)
static POPUPS: Lazy<Mutex<std::collections::HashMap<u64, (u32, String, String)>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));

/// a page tried to open a pop-up on its own: allowed sites get it, blocked ones don't, the rest get asked
/// a download button that would have opened the file in a new tab (DL_JS): eywa downloads it, no tab
pub fn dl_message(app: &AppHandle, b: &std::sync::Arc<Browser>, msg: &str) {
    let Ok(v) = serde_json::from_str::<Value>(msg) else { return };
    if v["__eywa"] != "dl" {
        return;
    }
    let Some(target) = v["url"].as_str().and_then(|u| Url::parse(u).ok()).filter(|u| matches!(u.scheme(), "http" | "https")) else { return };
    // at most one every half second (a double click is one download)
    static LAST: Lazy<Mutex<Option<(String, std::time::Instant)>>> = Lazy::new(|| Mutex::new(None));
    {
        let mut l = LAST.lock();
        if l.as_ref().is_some_and(|(u, t)| u == target.as_str() && t.elapsed().as_millis() < 500) {
            return;
        }
        *l = Some((target.to_string(), std::time::Instant::now()));
    }
    let name = v["name"].as_str().map(|s| s.trim().to_string()).filter(|s| !s.is_empty() && s.len() < 200);
    let (b, app) = (b.clone(), app.clone());
    tauri::async_runtime::spawn(async move {
        download_named(app, b, target, name).await;
    });
}

pub fn popup_message(app: &AppHandle, b: &std::sync::Arc<Browser>, tab: u32, source: &str, msg: &str) {
    let Ok(v) = serde_json::from_str::<Value>(msg) else { return };
    if v["__eywa"] != "popup" {
        return;
    }
    let Some(target) = v["url"].as_str().and_then(|u| Url::parse(u).ok()).filter(|u| matches!(u.scheme(), "http" | "https")) else { return };
    let Some(site) = shields::site_of(source) else { return };
    let mut rule = b.store.settings.lock().permissions.get(&format!("{site}|popups")).copied();
    // the page opened an empty window on your click and sends it somewhere afterwards (w = open(); w.location = …,
    // trading and download sites do that): that's your click, it opens like a link. at most one every 2 seconds
    // (window.open after your click comes here too now instead of going through edge's own pop-up blocker, which
    // dropped it without a word when the page loaded something first: "nothing happens". your click opens the tab
    // like in chrome, also on a site whose pop-ups you blocked; only a burst of them from one click is held back)
    if v["user"] == true {
        static LAST: Lazy<Mutex<std::collections::HashMap<u32, std::time::Instant>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
        let mut l = LAST.lock();
        if l.get(&tab).map_or(true, |t| t.elapsed().as_millis() > 700) {
            l.insert(tab, std::time::Instant::now());
            rule = Some(true);
        }
    }
    match rule {
        Some(false) => {}
        Some(true) => {
            remember_referer(&target, source);
            // opening a tab waits for the main thread: not from inside the page's own event
            let (b, app) = (b.clone(), app.clone());
            std::thread::spawn(move || {
                let private = b.is_private(tab);
                if let Ok(t) = b.open_full(&app, target, true, private, false) {
                    opened_by_page(t);
                }
            });
        }
        None => {
            static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
            let id = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            {
                let mut q = POPUPS.lock();
                // one question per tab: the newest replaces one that was never answered (closing the question
                // without picking used to leave it behind, and every later pop-up of that tab went nowhere)
                q.retain(|_, (t, _, _)| *t != tab);
                q.insert(id, (tab, target.to_string(), site.clone()));
            }
            let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview("ui"), "page-popup", json!({ "id": id, "tab": tab, "site": site, "target": target.as_str() }));
        }
    }
}

/// a page showed "turn off your ad blocker" (see ADWALL_JS): ask once per tab and site, unless shields are already
/// down there or you said "don't ask" for it
pub fn adwall_message(app: &AppHandle, b: &std::sync::Arc<Browser>, tab: u32, source: &str) {
    let Some(site) = shields::site_of(source) else { return };
    {
        let s = b.store.settings.lock();
        if !s.shields || s.shields_off.contains(&site) || s.permissions.get(&format!("{site}|adwall")) == Some(&false) {
            return;
        }
    }
    static ASKED: Lazy<Mutex<std::collections::HashSet<(u32, String)>>> = Lazy::new(|| Mutex::new(std::collections::HashSet::new()));
    if !ASKED.lock().insert((tab, site.clone())) {
        return;
    }
    let _ = tauri::Emitter::emit_to(app, tauri::EventTarget::webview("ui"), "page-adwall", json!({ "tab": tab, "site": site }));
}

/// eywa's devtools: one call into the page's inspector (DOM.getDocument, Runtime.evaluate …). only from the frame,
/// only for real web pages (not eywa's own pages in a release build)
#[tauri::command]
async fn cdp(wv: Webview, app: AppHandle, tab: u32, method: String, params: Value) -> R<Value> {
    guard(&wv)?;
    let ok = method.len() < 80 && method.chars().all(|c| c.is_ascii_alphanumeric() || c == '.');
    if !ok {
        return Err("bad method".into());
    }
    let t = app.get_webview(&label(tab)).ok_or("no tab")?;
    let ours = t.url().ok().map(|u| internal_page(&u).is_some()).unwrap_or(false);
    if ours && !cfg!(debug_assertions) {
        return Err("Eywa's own pages can't be inspected".into());
    }
    let (tx, rx) = tokio::sync::oneshot::channel();
    win::devtools_call(&t, &method, params.to_string(), move |r| {
        let _ = tx.send(r);
    });
    let out = rx.await.map_err(|_| "no answer".to_string())??;
    Ok(serde_json::from_str(&out).unwrap_or(Value::Null))
}

/// eywa's devtools: send these page events to the frame ("cdp" {tab, method, params}). each tab + event once
#[tauri::command]
async fn cdp_listen(wv: Webview, app: AppHandle, tab: u32, events: Vec<String>) -> R<()> {
    guard(&wv)?;
    static ON: Lazy<Mutex<std::collections::HashSet<(u32, String)>>> = Lazy::new(|| Mutex::new(std::collections::HashSet::new()));
    let t = app.get_webview(&label(tab)).ok_or("no tab")?;
    for ev in events.into_iter().take(40) {
        if ev.len() > 80 || !ev.chars().all(|c| c.is_ascii_alphanumeric() || c == '.') {
            continue;
        }
        if !ON.lock().insert((tab, ev.clone())) {
            continue;
        }
        let (a, name) = (app.clone(), ev.clone());
        win::devtools_listen(&t, &ev, move |j| {
            let params: Value = serde_json::from_str(&j).unwrap_or(Value::Null);
            let _ = tauri::Emitter::emit_to(&a, tauri::EventTarget::webview("ui"), "cdp", json!({ "tab": tab, "method": name, "params": params }));
        });
    }
    Ok(())
}

/// "don't ask again" on the ad blocker question, for one site
#[tauri::command]
async fn adwall_never(wv: Webview, app: AppHandle, b: B<'_>, site: String) -> R<()> {
    guard(&wv)?;
    b.store.settings.lock().permissions.insert(format!("{site}|adwall"), false);
    b.store.save_settings();
    let s = b.store.settings.lock().clone();
    b.emit_all(&app, "settings", s);
    Ok(())
}

/// the equalizer changed: keep it, and every open tab hears it right away
#[tauri::command]
async fn eq_apply(wv: Webview, app: AppHandle, b: B<'_>, cfg: Value) -> R<()> {
    guard(&wv)?;
    let clean = {
        let mut s = b.store.settings.lock();
        if !s.custom.is_object() {
            s.custom = json!({});
        }
        s.custom["eq"] = cfg;
        let c = eq_config(&s.custom);
        s.custom["eq"] = c.clone();
        c
    };
    b.store.save_settings();
    let s = b.store.settings.lock().clone();
    b.emit_all(&app, "settings", s);
    let ids: Vec<u32> = b.inner.lock().tabs.iter().filter(|t| !t.asleep).map(|t| t.id).collect();
    let js = format!("window.__eywaEq&&window.__eywaEq({clean})");
    for id in ids {
        if let Some(t) = app.get_webview(&browser::label(id)) {
            let _ = t.eval(&js);
        }
    }
    Ok(())
}

/// the answer to "this site wants to open a pop-up". always = remember it for the site
#[tauri::command]
async fn popup_answer(wv: Webview, app: AppHandle, b: B<'_>, id: u64, open: bool, always: bool) -> R<()> {
    guard(&wv)?;
    let Some((tab, target, site)) = POPUPS.lock().remove(&id) else { return Ok(()) };
    if always {
        b.store.settings.lock().permissions.insert(format!("{site}|popups"), open);
        b.store.save_settings();
        let s = b.store.settings.lock().clone();
        b.emit_all(&app, "settings", s);
    }
    if open {
        if let Ok(u) = Url::parse(&target) {
            let private = b.is_private(tab);
            let opener = b.inner.lock().tabs.iter().find(|t| t.id == tab).map(|t| t.url.clone()).unwrap_or_default();
            remember_referer(&u, &opener);
            let t = b.inner().open_full(&app, u, true, private, false)?;
            opened_by_page(t);
        }
    }
    Ok(())
}

/// a page opened in its own tab still says where it came from (download sites check that): the next request
/// for that address gets the opener as its referer, like a normal new window would
pub static NEW_TAB_REFERER: Lazy<Mutex<std::collections::HashMap<String, (String, std::time::Instant)>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
pub fn remember_referer(target: &Url, opener: &str) {
    let Ok(o) = Url::parse(opener) else { return };
    if !matches!(o.scheme(), "http" | "https") {
        return;
    }
    // same site: the whole address; another site: only the origin (what browsers send by default)
    let r = if o.origin() == target.origin() { o.as_str().to_string() } else { format!("{}/", o.origin().ascii_serialization()) };
    let mut m = NEW_TAB_REFERER.lock();
    m.retain(|_, (_, t)| t.elapsed().as_secs() < 20);
    m.insert(target.as_str().to_string(), (r, std::time::Instant::now()));
}
pub fn take_referer(url: &str) -> Option<String> {
    let mut m = NEW_TAB_REFERER.lock();
    m.remove(url).filter(|(_, t)| t.elapsed().as_secs() < 20).map(|(r, _)| r)
}

/// the answer to "open this app?". always = remember it for this site
#[tauri::command]
async fn external_answer(wv: Webview, app: AppHandle, b: B<'_>, id: u64, open: bool, always: bool) -> R<()> {
    guard(&wv)?;
    let Some((uri, site, scheme)) = EXTERNAL.lock().remove(&id) else { return Ok(()) };
    if always && !site.is_empty() {
        b.store.settings.lock().permissions.insert(format!("{site}|app:{scheme}"), open);
        b.store.save_settings();
        let s = b.store.settings.lock().clone();
        b.emit_all(&app, "settings", s);
    }
    if open {
        launch_external(&app, &uri);
    }
    Ok(())
}

// ───────────── passwords (eywa's own, not edge's) ─────────────

static VAULT: once_cell::sync::OnceCell<passwords::Vault> = once_cell::sync::OnceCell::new();
fn vault() -> R<&'static passwords::Vault> {
    VAULT.get().ok_or_else(|| "passwords aren't ready".to_string())
}
/// sign-ins waiting for "save password?" (id → site, page, user, password). only in memory
static PW_ASK: Lazy<Mutex<std::collections::HashMap<u64, (String, String, String, String)>>> = Lazy::new(|| Mutex::new(std::collections::HashMap::new()));
static PW_NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);

/// a message from a page's password script (see passwords::PAGE_JS). where it came from is the webview's word, not the page's
pub fn pw_message(app: &AppHandle, b: &Browser, tab: u32, source: &str, msg: &str) {
    let Ok(v) = serde_json::from_str::<Value>(msg) else { return };
    if v["__eywa"] != "pw" || is_private_window() || b.is_private(tab) || !b.store.settings.lock().save_passwords {
        return;
    }
    // only https sites (and local test servers)
    if !(source.starts_with("https://") || source.starts_with("http://localhost") || source.starts_with("http://127.0.0.1")) {
        return;
    }
    let (Some(site), Ok(vlt)) = (shields::site_of(source), vault()) else { return };
    let ui = tauri::EventTarget::webview("ui");
    match v["t"].as_str() {
        Some("save") => {
            let user: String = v["user"].as_str().unwrap_or("").trim().chars().take(200).collect();
            let pass: String = v["pass"].as_str().unwrap_or("").chars().take(500).collect();
            if pass.is_empty() || vlt.is_never(&site) {
                return;
            }
            let Some(update) = vlt.check(&site, &user, &pass) else { return };
            let id = PW_NEXT.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            PW_ASK.lock().insert(id, (site.clone(), source.to_string(), user.clone(), pass));
            let _ = tauri::Emitter::emit_to(app, ui, "pw-ask", json!({ "id": id, "tab": tab, "site": site, "user": user, "update": update }));
        }
        Some("focus") => {
            let items = vlt.for_site(&site);
            if items.is_empty() {
                return;
            }
            let list: Vec<Value> = items.into_iter().take(8).map(|(id, user)| json!({ "id": id, "user": user })).collect();
            let _ = tauri::Emitter::emit_to(app, ui, "pw-suggest", json!({ "tab": tab, "site": site, "x": v["x"], "y": v["y"], "w": v["w"], "items": list }));
        }
        Some("blur") | Some("typing") => {
            let _ = tauri::Emitter::emit_to(app, ui, "pw-blur", json!({ "tab": tab }));
        }
        _ => {}
    }
}

/// a message from a page's passkey script (see passkeys::PAGE_JS)
pub fn pk_message(app: &AppHandle, b: &Browser, tab: u32, source: &str, msg: &str) {
    let Ok(v) = serde_json::from_str::<Value>(msg) else { return };
    if v["__eywa"] != "pk" {
        return;
    }
    let Ok(src) = Url::parse(source) else { return };
    let host = src.host_str().unwrap_or("").to_ascii_lowercase();
    // the site can only ask about itself (its own name or a parent of it), never another site's passkeys
    let rp = v["rp"].as_str().unwrap_or("").to_ascii_lowercase();
    let rp_ok = !rp.is_empty() && rp.contains('.') && (host == rp || host.ends_with(&format!(".{rp}")));
    let tab_wv = app.get_webview(&browser::label(tab));
    let ui = tauri::EventTarget::webview("ui");
    match v["t"].as_str() {
        // no list from windows: edge's own box after all
        Some("ready") if !passkeys::available() => {
            if let Some(t) = tab_wv {
                let _ = t.eval("window.__eywaPkNative&&window.__eywaPkNative()");
            }
        }
        Some("focus") if rp_ok => {
            let private = is_private_window() || b.is_private(tab);
            let Some(list) = passkeys::list(&rp, private) else { return };
            if list.is_empty() {
                return;
            }
            let items: Vec<Value> = list.into_iter().take(8).map(|p| json!({ "id": p.id, "user": if p.user.is_empty() { p.display.clone() } else { p.user }, "display": p.display })).collect();
            let site = shields::site_of(source).unwrap_or(host);
            let _ = tauri::Emitter::emit_to(app, ui, "pk-suggest", json!({ "tab": tab, "site": site, "x": v["x"], "y": v["y"], "w": v["w"], "items": items }));
        }
        Some("blur") => {
            let _ = tauri::Emitter::emit_to(app, ui, "pw-blur", json!({ "tab": tab }));
        }
        _ => {}
    }
}

/// a passkey picked from eywa's list: the page asks windows hello for exactly that one
#[tauri::command]
async fn pk_use(wv: Webview, app: AppHandle, tab: u32, id: String) -> R<()> {
    guard(&wv)?;
    if !passkeys::valid_id(&id) {
        return Err("bad passkey".into());
    }
    let t = app.get_webview(&browser::label(tab)).ok_or("tab gone")?;
    t.eval(format!("window.__eywaPk&&window.__eywaPk({})", serde_json::to_string(&id).unwrap_or_default())).map_err(|e| e.to_string())
}

/// "save password?" answered. user = the name as it was in the box (it can be changed there)
#[tauri::command]
async fn pw_answer(wv: Webview, id: u64, save: bool, never: bool, user: Option<String>) -> R<()> {
    guard(&wv)?;
    let Some((site, url, u0, pass)) = PW_ASK.lock().remove(&id) else { return Ok(()) };
    let v = vault()?;
    if never {
        v.never(&site);
    } else if save {
        v.save_login(&site, &url, user.as_deref().map(str::trim).unwrap_or(&u0), &pass)?;
    }
    Ok(())
}

/// fills a saved login into the tab (only into the site it belongs to)
#[tauri::command]
async fn pw_fill(wv: Webview, app: AppHandle, b: B<'_>, tab: u32, id: u64) -> R<()> {
    guard(&wv)?;
    let (site, user, pass) = vault()?.take(id)?;
    let here = b.inner.lock().tabs.iter().find(|t| t.id == tab).map(|t| t.url.clone()).unwrap_or_default();
    if shields::site_of(&here).as_deref() != Some(site.as_str()) {
        return Err("that login belongs to another site".into());
    }
    let t = app.get_webview(&browser::label(tab)).ok_or("tab gone")?;
    let js = format!("window.__eywaPwFill&&window.__eywaPwFill({},{})", serde_json::to_string(&user).unwrap_or_default(), serde_json::to_string(&pass).unwrap_or_default());
    t.eval(js).map_err(|e| e.to_string())
}

#[tauri::command]
async fn pw_list(wv: Webview) -> R<Value> {
    guard(&wv)?;
    Ok(vault()?.list())
}
#[tauri::command]
async fn pw_reveal(wv: Webview, id: u64) -> R<String> {
    guard(&wv)?;
    vault()?.reveal(id)
}
#[tauri::command]
async fn pw_edit(wv: Webview, id: u64, user: String, password: Option<String>) -> R<()> {
    guard(&wv)?;
    vault()?.edit(id, user.trim(), password.as_deref().filter(|p| !p.is_empty()))
}
#[tauri::command]
async fn pw_delete(wv: Webview, id: u64) -> R<()> {
    guard(&wv)?;
    vault()?.delete(id);
    Ok(())
}
#[tauri::command]
async fn pw_unnever(wv: Webview, site: String) -> R<()> {
    guard(&wv)?;
    vault()?.unnever(&site);
    Ok(())
}
/// a login typed in by hand (settings → passwords → add)
#[tauri::command]
async fn pw_add(wv: Webview, url: String, user: String, password: String) -> R<()> {
    guard(&wv)?;
    let full = if url.contains("://") { url.clone() } else { format!("https://{}", url.trim()) };
    let site = shields::site_of(&full).ok_or("That isn't a web address.")?;
    if password.is_empty() {
        return Err("The password is empty.".into());
    }
    vault()?.save_login(&site, &full, user.trim(), &password)
}

/// logins from another browser's password export (a csv file). returns (added, skipped)
#[tauri::command]
async fn pw_import_csv(wv: Webview, text: String) -> R<Value> {
    guard(&wv)?;
    if text.len() > 20_000_000 {
        return Err("That file is too big.".into());
    }
    let v = vault()?;
    let (mut added, mut skipped) = (0, 0);
    for (url, user, pass) in import::csv_logins(&text) {
        let full = if url.contains("://") { url.clone() } else { format!("https://{url}") };
        match shields::site_of(&full) {
            Some(site) if full.starts_with("http") && v.save_login(&site, &full, user.trim(), &pass).is_ok() => added += 1,
            _ => skipped += 1,
        }
    }
    if added == 0 && skipped == 0 {
        return Err("That doesn't look like a password export (it needs url and password columns).".into());
    }
    Ok(json!({ "added": added, "skipped": skipped }))
}

// ───────────── tab groups ─────────────

/// a new group with these tabs (they move next to the first one). returns its id
#[tauri::command]
async fn group_new(wv: Webview, app: AppHandle, b: B<'_>, tabs: Vec<u32>) -> R<u32> {
    guard(&wv)?;
    let id = {
        let mut g = b.inner.lock();
        let id = g.next_group.max(1);
        g.next_group = id + 1;
        let color = browser::GROUP_COLORS[(id as usize - 1) % browser::GROUP_COLORS.len()].to_string();
        g.groups.push(browser::Group { id, name: String::new(), color, collapsed: false });
        // the tabs sit together, where the first one was
        let first = g.tabs.iter().position(|t| tabs.contains(&t.id)).unwrap_or(g.tabs.len());
        let mut moved: Vec<browser::Tab> = vec![];
        let mut i = 0;
        while i < g.tabs.len() {
            if tabs.contains(&g.tabs[i].id) && !g.tabs[i].pinned {
                let mut t = g.tabs.remove(i);
                t.group = Some(id);
                moved.push(t);
            } else {
                i += 1;
            }
        }
        let at = first.min(g.tabs.len());
        for (k, t) in moved.into_iter().enumerate() {
            g.tabs.insert(at + k, t);
        }
        id
    };
    b.changed(&app);
    Ok(id)
}

/// name, colour, folded
#[tauri::command]
async fn group_set(wv: Webview, app: AppHandle, b: B<'_>, id: u32, name: Option<String>, color: Option<String>, collapsed: Option<bool>) -> R<()> {
    guard(&wv)?;
    {
        let mut g = b.inner.lock();
        let Some(x) = g.groups.iter_mut().find(|x| x.id == id) else { return Ok(()) };
        if let Some(n) = name {
            x.name = n.trim().chars().take(40).collect();
        }
        if let Some(c) = color.filter(|c| browser::GROUP_COLORS.contains(&c.as_str())) {
            x.color = c;
        }
        if let Some(c) = collapsed {
            x.collapsed = c;
        }
    }
    b.changed(&app);
    Ok(())
}

/// a tab into a group (it moves to the group's end) or out of it (None)
#[tauri::command]
async fn tab_group(wv: Webview, app: AppHandle, b: B<'_>, id: u32, group: Option<u32>) -> R<()> {
    guard(&wv)?;
    {
        let mut g = b.inner.lock();
        let Some(i) = g.tabs.iter().position(|t| t.id == id) else { return Ok(()) };
        let mut t = g.tabs.remove(i);
        t.group = group.filter(|gid| g.groups.iter().any(|x| x.id == *gid));
        let at = match t.group {
            Some(gid) => g.tabs.iter().rposition(|x| x.group == Some(gid)).map(|p| p + 1).unwrap_or(i.min(g.tabs.len())),
            None => i.min(g.tabs.len()),
        };
        g.tabs.insert(at, t);
    }
    b.changed(&app);
    Ok(())
}

/// the group goes, its tabs stay
#[tauri::command]
async fn group_ungroup(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    {
        let mut g = b.inner.lock();
        for t in g.tabs.iter_mut().filter(|t| t.group == Some(id)) {
            t.group = None;
        }
        g.groups.retain(|x| x.id != id);
    }
    b.changed(&app);
    Ok(())
}

/// the group and all its tabs close
#[tauri::command]
async fn group_close(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    let ids: Vec<u32> = b.inner.lock().tabs.iter().filter(|t| t.group == Some(id)).map(|t| t.id).collect();
    for t in ids {
        b.inner().close(&app, t);
    }
    Ok(())
}

/// a new tab inside a group
#[tauri::command]
async fn group_tab_new(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    let url = Url::parse("eywa://newtab").map_err(|e| e.to_string())?;
    let t = b.inner().open(&app, url, true)?;
    {
        let mut g = b.inner.lock();
        if let Some(x) = g.groups.iter_mut().find(|x| x.id == id) {
            x.collapsed = false;
        }
        if let Some(i) = g.tabs.iter().position(|x| x.id == t) {
            let mut tab = g.tabs.remove(i);
            tab.group = Some(id);
            let at = g.tabs.iter().rposition(|x| x.group == Some(id)).map(|p| p + 1).unwrap_or(g.tabs.len());
            g.tabs.insert(at, tab);
        }
    }
    b.changed(&app);
    Ok(())
}

/// the pdf viewer's file: eywa fetches it (a page of ours can't read other sites' files). only pdfs, at most 300 MB
#[tauri::command]
async fn pdf_fetch(wv: Webview, src: String) -> R<tauri::ipc::Response> {
    guard(&wv)?;
    const MAX: usize = 300 * 1024 * 1024;
    let u = Url::parse(&src).map_err(|e| e.to_string())?;
    let bytes: Vec<u8> = match u.scheme() {
        "http" | "https" => {
            let c = reqwest::Client::builder()
                .timeout(Duration::from_secs(120))
                .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36")
                .build()
                .map_err(|e| e.to_string())?;
            let r = c.get(u.clone()).send().await.map_err(|e| format!("Couldn't reach {} ({e})", u.host_str().unwrap_or("the site")))?;
            if !r.status().is_success() {
                return Err(format!("The site answered {} (it may need you to be signed in).", r.status().as_u16()));
            }
            if r.content_length().is_some_and(|n| n as usize > MAX) {
                return Err("This PDF is too big for Eywa's viewer.".into());
            }
            let b = r.bytes().await.map_err(|e| e.to_string())?;
            if b.len() > MAX {
                return Err("This PDF is too big for Eywa's viewer.".into());
            }
            b.to_vec()
        }
        "file" => {
            let path = u.to_file_path().map_err(|_| "not a file".to_string())?;
            if !path.extension().is_some_and(|e| e.eq_ignore_ascii_case("pdf")) {
                return Err("not a pdf".into());
            }
            if std::fs::metadata(&path).map(|m| m.len() as usize > MAX).unwrap_or(false) {
                return Err("This PDF is too big for Eywa's viewer.".into());
            }
            std::fs::read(&path).map_err(|e| e.to_string())?
        }
        _ => return Err("not a pdf".into()),
    };
    // only real pdfs (they start with %PDF, sometimes after a few bytes of junk)
    if !bytes.windows(4).take(1024).any(|w| w == b"%PDF") {
        return Err("That address didn't give back a PDF (it may need you to be signed in).".into());
    }
    Ok(tauri::ipc::Response::new(bytes))
}

/// a site's sign-in box answered (ok + user + password) or cancelled
#[tauri::command]
async fn auth_answer(wv: Webview, app: AppHandle, id: u64, ok: bool, user: String, password: String) -> R<()> {
    guard(&wv)?;
    let text = ok.then(|| format!("{user}\n{password}"));
    app.run_on_main_thread(move || win::answer(id, ok, text)).map_err(|e| e.to_string())
}

/// a notification eywa showed: clicked (the tab comes to front) or closed
#[tauri::command]
async fn note_answer(wv: Webview, app: AppHandle, b: B<'_>, id: u64, clicked: bool, tab: Option<u32>) -> R<()> {
    guard(&wv)?;
    if clicked {
        if let Some(t) = tab {
            b.activate(&app, t);
        }
    }
    app.run_on_main_thread(move || win::answer(id, clicked, None)).map_err(|e| e.to_string())
}

/// allow / block what a site asked for. remember = ask never again for this site
#[tauri::command]
async fn permission_answer(wv: Webview, app: AppHandle, b: B<'_>, id: u64, allow: bool, remember: bool, site: String, kind: String) -> R<()> {
    guard(&wv)?;
    if remember && !site.is_empty() {
        b.store.settings.lock().permissions.insert(format!("{site}|{kind}"), allow);
        b.store.save_settings();
        let s = b.store.settings.lock().clone();
        b.emit_all(&app, "settings", s);
    }
    app.run_on_main_thread(move || win::answer(id, allow, None)).map_err(|e| e.to_string())
}

/// reader mode on / off for a tab
#[tauri::command]
async fn reader(wv: Webview, app: AppHandle, b: B<'_>, id: Option<u32>) -> R<()> {
    guard(&wv)?;
    let id = tab_or_active(&b, id)?;
    let js = format!("{}\n{}", include_str!("../assets/Readability.js"), include_str!("../assets/reader.js"));
    tab_view(&app, id)?.eval(js).map_err(|e| e.to_string())
}

// ───────────── split view + workspaces ─────────────

#[tauri::command]
async fn tab_split(wv: Webview, app: AppHandle, b: B<'_>, other: Option<u32>) -> R<()> {
    guard(&wv)?;
    close_overlay(&app, &b);
    b.inner().split(&app, other)
}

#[tauri::command]
async fn tab_unsplit(wv: Webview, app: AppHandle, b: B<'_>) -> R<()> {
    guard(&wv)?;
    b.unsplit(&app);
    Ok(())
}

#[tauri::command]
async fn workspace_switch(wv: Webview, app: AppHandle, b: B<'_>, id: u32) -> R<()> {
    guard(&wv)?;
    close_overlay(&app, &b);
    b.inner().switch_workspace(&app, id);
    Ok(())
}

/// a workspace goes away: all its tabs move into another one in one step (the page used to move them one by one,
/// and every move re-sent the whole tab list to every window)
#[tauri::command]
async fn workspace_merge(wv: Webview, app: AppHandle, b: B<'_>, from: u32, into: u32) -> R<()> {
    guard(&wv)?;
    let was_open = {
        let mut g = b.inner.lock();
        let moving: std::collections::HashSet<u32> = g.tabs.iter().filter(|t| t.workspace == from).map(|t| t.id).collect();
        if let Some((l, r)) = g.split {
            if moving.contains(&l) || moving.contains(&r) {
                g.split = None;
            }
        }
        for t in g.tabs.iter_mut().filter(|t| t.workspace == from) {
            t.workspace = into;
        }
        g.workspace == from
    };
    if was_open {
        close_overlay(&app, &b);
        b.inner().switch_workspace(&app, into);
    } else {
        b.changed(&app);
    }
    Ok(())
}

/// move a tab into another workspace
#[tauri::command]
async fn tab_workspace(wv: Webview, app: AppHandle, b: B<'_>, id: u32, workspace: u32) -> R<()> {
    guard(&wv)?;
    let was_active = {
        let mut g = b.inner.lock();
        if let Some((l, r)) = g.split {
            if l == id || r == id {
                g.split = None;
            }
        }
        if let Some(t) = g.tabs.iter_mut().find(|t| t.id == id) {
            t.workspace = workspace;
        }
        g.active == Some(id)
    };
    if was_active {
        // the tab left the workspace you're looking at: show another one of it
        let ws = b.inner.lock().workspace;
        let next = b.inner.lock().tabs.iter().find(|t| t.workspace == ws).map(|t| t.id);
        match next {
            Some(n) => b.activate(&app, n),
            None => {
                b.inner().open(&app, Url::parse("eywa://newtab").unwrap(), true)?;
            }
        }
    } else {
        b.changed(&app);
    }
    Ok(())
}

// ───────────── shields ─────────────

#[tauri::command]
async fn shields_info(wv: Webview, b: B<'_>, url: Option<String>) -> R<Value> {
    guard(&wv)?;
    let (filters, updated) = *shields::INFO.read();
    let s = b.store.settings.lock().clone();
    let site = url.as_deref().filter(|u| u.starts_with("http")).and_then(shields::site_of);
    let site_on = site.as_ref().map(|h| !s.shields_off.contains(h)).unwrap_or(true);
    let blocked = {
        let g = b.inner.lock();
        g.active.and_then(|a| g.tabs.iter().find(|t| t.id == a).map(|t| t.blocked)).unwrap_or(0)
    };
    Ok(json!({
        "enabled": s.shields,
        "site": site,
        "siteOn": site_on,
        "filters": filters,
        "updated": updated,
        "ready": shields::ENGINE.read().is_some(),
        "blocked": blocked,
        "offSites": s.shields_off,
    }))
}

/// shields on/off for one site, then reload that tab so it takes effect
#[tauri::command]
async fn shields_site(wv: Webview, app: AppHandle, b: B<'_>, site: String, on: bool) -> R<()> {
    guard(&wv)?;
    {
        let mut s = b.store.settings.lock();
        if on {
            s.shields_off.remove(&site);
        } else {
            s.shields_off.insert(site.clone());
        }
    }
    b.store.save_settings();
    let settings = b.store.settings.lock().clone();
    b.emit_all(&app, "settings", settings);
    win::shields_changed(&app);
    let ids: Vec<u32> = b.inner.lock().tabs.iter().filter(|t| shields::site_of(&t.url).as_deref() == Some(site.as_str())).map(|t| t.id).collect();
    for id in ids {
        if let Some(t) = app.get_webview(&label(id)) {
            let _ = t.reload();
        }
    }
    Ok(())
}

#[tauri::command]
async fn shields_update(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    let dir = b.store.dir.clone();
    let lists = shields::Lists::of(&b.store.settings.lock());
    // the download runs on its own thread (tokio runtime of its own, the lists are big)
    let res = tauri::async_runtime::spawn_blocking(move || {
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().map_err(|e| e.to_string())?;
        rt.block_on(shields::refresh(&dir, lists))
    })
    .await
    .map_err(|e| e.to_string())?;
    res?;
    let (filters, updated) = *shields::INFO.read();
    Ok(json!({ "filters": filters, "updated": updated }))
}

// ───────────── history / bookmarks ─────────────

#[tauri::command]
async fn history(wv: Webview, b: B<'_>, q: Option<String>, limit: Option<i64>) -> R<Value> {
    guard(&wv)?;
    // the search runs on a worker thread, not on the threads that answer every other call (typing, tabs …)
    let store = b.store.clone();
    let q = q.unwrap_or_default();
    let limit = limit.unwrap_or(300).clamp(1, 2000);
    let list = tauri::async_runtime::spawn_blocking(move || store.history(&q, limit)).await.map_err(|e| e.to_string())?;
    Ok(json!(list))
}
#[tauri::command]
async fn history_delete(wv: Webview, b: B<'_>, id: Option<i64>) -> R<()> {
    guard(&wv)?;
    b.store.delete_history(id);
    Ok(())
}
#[tauri::command]
async fn top_sites(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(json!(b.store.top_sites(8)))
}
#[tauri::command]
async fn bookmarks(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(json!(b.store.bookmarks()))
}
#[tauri::command]
async fn bookmark_state(wv: Webview, b: B<'_>, url: String) -> R<bool> {
    guard(&wv)?;
    Ok(b.store.is_bookmarked(&url))
}
/// a bookmarks.html export (the format every browser saves) read here in one go: parsed, checked and written in one
/// database transaction, the list sent to the windows once. the page used to add them one by one, and every one
/// re-sent the whole, growing list to every window (thousands of bookmarks took minutes)
#[tauri::command]
async fn bookmarks_import_html(wv: Webview, app: AppHandle, b: B<'_>, html: String) -> R<usize> {
    guard(&wv)?;
    if html.len() > 40_000_000 {
        return Err("That file is too big.".into());
    }
    let store = b.store.clone();
    let n = tauri::async_runtime::spawn_blocking(move || {
        let have: std::collections::HashSet<String> = store.bookmarks().into_iter().map(|x| x.url).collect();
        let list: Vec<(String, String)> = parse_bookmarks_html(&html).into_iter().filter(|(u, _)| !have.contains(u)).collect();
        let n = store.add_bookmarks(&list);
        sync::added_bookmarks(&store, &list.iter().map(|(u, _)| u.clone()).collect::<Vec<_>>());
        n
    })
    .await
    .map_err(|e| e.to_string())?;
    if n > 0 {
        kick_sync();
        b.emit_all(&app, "bookmarks", b.store.bookmarks());
    }
    Ok(n)
}

/// every link in a bookmarks.html (http and https only, each address once, titles without tags and entities)
fn parse_bookmarks_html(html: &str) -> Vec<(String, String)> {
    static A: Lazy<regex::Regex> = Lazy::new(|| regex::Regex::new(r#"(?is)<a\s[^>]*?href\s*=\s*"([^"]*)"[^>]*>(.*?)</a>"#).unwrap());
    static TAG: Lazy<regex::Regex> = Lazy::new(|| regex::Regex::new(r"(?s)<[^>]*>").unwrap());
    let decode = |s: &str| s.replace("&quot;", "\"").replace("&#39;", "'").replace("&#x27;", "'").replace("&lt;", "<").replace("&gt;", ">").replace("&nbsp;", " ").replace("&amp;", "&");
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::new();
    for c in A.captures_iter(html).take(20_000) {
        let url = decode(c[1].trim());
        if !(url.starts_with("https://") || url.starts_with("http://")) || url.len() > 4000 || !seen.insert(url.clone()) {
            continue;
        }
        let title = decode(TAG.replace_all(&c[2], "").trim()).chars().take(200).collect::<String>();
        out.push((url, title));
    }
    out
}

#[tauri::command]
async fn bookmark_toggle(wv: Webview, app: AppHandle, b: B<'_>, url: String, title: String) -> R<bool> {
    guard(&wv)?;
    let on = b.store.toggle_bookmark(&url, &title);
    if on {
        sync::added_bookmark(&b.store, &url);
    } else {
        sync::removed_bookmark(&b.store, &url);
    }
    kick_sync();
    b.emit_all(&app, "bookmarks", b.store.bookmarks());
    Ok(on)
}
#[tauri::command]
async fn bookmark_edit(wv: Webview, app: AppHandle, b: B<'_>, id: i64, title: String, url: String) -> R<()> {
    guard(&wv)?;
    if let Some(old) = b.store.bookmark_url(id).filter(|u| *u != url) {
        sync::removed_bookmark(&b.store, &old);
    }
    b.store.edit_bookmark(id, &title, &url);
    kick_sync();
    b.emit_all(&app, "bookmarks", b.store.bookmarks());
    Ok(())
}
#[tauri::command]
async fn bookmark_delete(wv: Webview, app: AppHandle, b: B<'_>, id: i64) -> R<()> {
    guard(&wv)?;
    if let Some(u) = b.store.bookmark_url(id) {
        sync::removed_bookmark(&b.store, &u);
    }
    b.store.delete_bookmark(id);
    kick_sync();
    b.emit_all(&app, "bookmarks", b.store.bookmarks());
    Ok(())
}

// ───────────── downloads ─────────────

#[tauri::command]
async fn downloads(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(json!(*b.download_log.lock()))
}

/// open a finished download, or show it in explorer. only paths from this run's download list
#[tauri::command]
async fn download_open(wv: Webview, app: AppHandle, b: B<'_>, path: String, reveal: bool) -> R<()> {
    guard(&wv)?;
    let known = b.download_log.lock().iter().any(|e| e["path"] == path.as_str());
    if !known {
        return Err("unknown file".into());
    }
    if reveal {
        app.opener().reveal_item_in_dir(&path).map_err(|e| e.to_string())
    } else {
        app.opener().open_path(&path, None::<&str>).map_err(|e| e.to_string())
    }
}

#[tauri::command]
async fn downloads_clear(wv: Webview, app: AppHandle, b: B<'_>) -> R<()> {
    guard(&wv)?;
    b.download_log.lock().retain(|e| e["state"] == "running");
    b.emit_all(&app, "downloads", b.download_log.lock().clone());
    Ok(())
}

// ───────────── extensions ─────────────

#[tauri::command]
async fn ext_list(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(json!(ext::installed(&b.store.dir)))
}

fn any_tab(app: &AppHandle, b: &Browser) -> Option<Webview> {
    let id = b.inner.lock().tabs.first().map(|t| t.id)?;
    app.get_webview(&label(id))
}

#[tauri::command]
async fn ext_install(wv: Webview, app: AppHandle, b: B<'_>, input: String) -> R<Value> {
    guard(&wv)?;
    do_ext_install(&app, b.inner(), &input).await
}

/// developer mode: "load unpacked" (a folder with a manifest.json) or a .crx / .zip file from your pc
#[tauri::command]
async fn ext_load_local(wv: Webview, app: AppHandle, b: B<'_>, kind: String) -> R<Value> {
    guard(&wv)?;
    #[cfg(windows)]
    {
        let b = b.inner().clone();
        if kind == "folder" {
            let Some(folder) = tauri::async_runtime::spawn_blocking(|| rfd::FileDialog::new().set_title("Pick your extension's folder (the one with manifest.json)").pick_folder()).await.ok().flatten() else { return Err(CANCELLED.into()) };
            let (id, tmp) = ext::load_unpacked(&b.store.dir, &folder)?;
            return finish_install(&app, &b, &id, tmp, true).await;
        }
        let Some(file) = tauri::async_runtime::spawn_blocking(|| rfd::FileDialog::new().set_title("Pick an extension package").add_filter("Extension", &["crx", "zip"]).pick_file()).await.ok().flatten() else { return Err(CANCELLED.into()) };
        let bytes = std::fs::read(&file).map_err(|e| e.to_string())?;
        use sha2::Digest;
        let h = sha2::Sha256::digest(file.to_string_lossy().to_lowercase().as_bytes());
        let id: String = h.iter().take(16).flat_map(|x| [x >> 4, x & 15]).map(|n| (b'a' + n) as char).collect();
        let tmp = ext::unpack(&b.store.dir, &id, &bytes)?;
        return finish_install(&app, &b, &id, tmp, true).await;
    }
    #[cfg(not(windows))]
    {
        let _ = (app, b, kind);
        Err("only on windows".into())
    }
}

/// on = Some(bool) switch, None = remove
#[tauri::command]
async fn ext_set(wv: Webview, app: AppHandle, b: B<'_>, id: String, on: Option<bool>) -> R<Value> {
    guard(&wv)?;
    let base = b.store.dir.clone();
    let name = [ext::dir(&base).join(&id), base.join("extensions-off").join(&id)].iter().find_map(|f| ext::display_name(f));
    // tell WebView2 first (it keeps its own list), then move / delete the folder
    if let (Some(t), Some(name)) = (any_tab(&app, &b), name.clone()) {
        let (tx, rx) = std::sync::mpsc::channel();
        win::ext_set(&t, name, on, move |ok| {
            let _ = tx.send(ok);
        });
        let _ = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(10))).await;
    }
    match on {
        Some(v) => {
            ext::set_enabled(&base, &id, v)?;
        }
        None => ext::remove(&base, &id)?,
    }
    let list = ext::installed(&base);
    b.emit_all(&app, "extensions", &list);
    Ok(json!(list))
}

// ───────────── stats, privacy, default browser ─────────────

/// what shields did since eywa was installed. time + data saved are rough estimates (like other browsers show them)
#[tauri::command]
async fn stats(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    let s = b.store.stats.lock().clone();
    Ok(json!({ "blocked": s.blocked, "since": s.since, "bytes": s.blocked * 48_000, "seconds": s.blocked / 20 }))
}

/// delete cookies + site data and/or the cache (history has its own command)
#[tauri::command]
async fn clear_data(wv: Webview, app: AppHandle, b: B<'_>, cookies: bool, cache: bool) -> R<bool> {
    guard(&wv)?;
    let Some(t) = any_tab(&app, &b) else { return Ok(false) };
    let (tx, rx) = std::sync::mpsc::channel();
    win::clear_data(&t, cookies, cache, move |ok| {
        let _ = tx.send(ok);
    });
    Ok(tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(30)).unwrap_or(false)).await.unwrap_or(false))
}

/// windows doesn't let apps make themselves the default browser: this opens the right page in windows settings
#[tauri::command]
async fn make_default(wv: Webview, app: AppHandle) -> R<()> {
    guard(&wv)?;
    app.opener().open_url("ms-settings:defaultapps?registeredAppUser=eywa", None::<&str>).map_err(|e| e.to_string())
}

/// is eywa what opens links on this pc? windows keeps the pick per user. newer windows 11 writes it to
/// "UserChoiceLatest" and leaves the old "UserChoice" behind, so both are read (the newer one wins)
pub fn eywa_is_default() -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let pick = |scheme: &str, key: &str| -> Option<String> {
            let out = std::process::Command::new("reg")
                .args(["query", &format!(r"HKCU\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\{scheme}\{key}"), "/v", "ProgId"])
                .creation_flags(0x0800_0000)
                .output()
                .ok()?;
            let text = String::from_utf8_lossy(&out.stdout).to_string();
            let line = text.lines().find(|l| l.trim_start().starts_with("ProgId"))?;
            Some(line.split_whitespace().last()?.to_string())
        };
        for scheme in ["https", "http"] {
            if let Some(p) = pick(scheme, "UserChoiceLatest").or_else(|| pick(scheme, "UserChoice")) {
                return p.to_ascii_lowercase().starts_with("eywa");
            }
        }
        return false;
    }
    #[allow(unreachable_code)]
    true
}

#[tauri::command]
async fn is_default(wv: Webview) -> R<bool> {
    guard(&wv)?;
    Ok(tauri::async_runtime::spawn_blocking(eywa_is_default).await.unwrap_or(false))
}

// ───────────── import from other browsers ─────────────

#[tauri::command]
async fn import_sources(wv: Webview) -> R<Value> {
    guard(&wv)?;
    Ok(json!(tauri::async_runtime::spawn_blocking(import::sources).await.map_err(|e| e.to_string())?))
}

#[tauri::command]
async fn import_run(wv: Webview, app: AppHandle, b: B<'_>, id: String, bookmarks: bool, history: bool, extensions: bool) -> R<Value> {
    guard(&wv)?;
    let found = tauri::async_runtime::spawn_blocking(move || import::read(&id, bookmarks, history, extensions)).await.map_err(|e| e.to_string())??;
    let nb = b.store.add_bookmarks(&found.bookmarks);
    let nh = b.store.add_history(&found.history);
    // extensions: copy the other browser's copy (works offline, and for edge's own store too)
    let mut ne = 0;
    let base = b.store.dir.clone();
    let tab = any_tab(&app, &b);
    for (eid, folder) in &found.extensions {
        let to = ext::dir(&base).join(eid);
        if to.exists() || base.join("extensions-off").join(eid).exists() {
            continue;
        }
        if import::copy_dir(folder, &to).is_err() {
            let _ = std::fs::remove_dir_all(&to);
            continue;
        }
        ne += 1;
        if let Some(t) = &tab {
            let (tx, rx) = std::sync::mpsc::channel();
            win::ext_add(t, to.clone(), move |r| {
                let _ = tx.send(r);
            });
            let _ = rx.recv_timeout(Duration::from_secs(15));
        }
    }
    b.emit_all(&app, "bookmarks", b.store.bookmarks());
    if ne > 0 {
        b.emit_all(&app, "extensions", ext::installed(&base));
    }
    Ok(json!({ "bookmarks": nb, "history": nh, "extensions": ne }))
}

// ───────────── updates ─────────────

static UPDATE: Lazy<Mutex<Option<Value>>> = Lazy::new(|| Mutex::new(None));
/// a downloaded update, waiting for a restart
static READY: Lazy<Mutex<Option<(tauri_plugin_updater::Update, Vec<u8>)>>> = Lazy::new(|| Mutex::new(None));
static FETCHING: AtomicBool = AtomicBool::new(false);

fn tell_update(app: &AppHandle, info: &Value) {
    if let Some(b) = app.try_state::<Arc<Browser>>() {
        b.emit_all(app, "update", info.clone());
    }
}

/// ask eywa.lol for a newer version. if there is one, fetch it quietly in the background;
/// the toolbar then says "restart to update" (nothing is installed until you say so)
/// the updater, pointed at the right setup: installed for everyone gets the per-machine one
fn updater(app: &AppHandle) -> R<tauri_plugin_updater::Updater> {
    let mut b = app.updater_builder();
    if per_machine() {
        let u = Url::parse("https://eywa.lol/api/browser/update/windows-machine/{{arch}}/{{current_version}}").map_err(|e| e.to_string())?;
        b = b.endpoints(vec![u]).map_err(|e| e.to_string())?;
    }
    b.build().map_err(|e| e.to_string())
}

async fn check_update(app: &AppHandle) -> R<Option<Value>> {
    if portable_dir().is_some() {
        return Err("The portable version doesn't update itself. Get the newest one from eywa.lol/browser.".into());
    }
    if READY.lock().is_some() {
        return Ok(UPDATE.lock().clone());
    }
    let up = updater(app)?.check().await.map_err(|e| e.to_string())?;
    let Some(u) = up else {
        *UPDATE.lock() = None;
        return Ok(None);
    };
    let info = json!({ "version": u.version, "notes": u.body, "ready": false });
    *UPDATE.lock() = Some(info.clone());
    tell_update(app, &info);
    if !FETCHING.swap(true, Ordering::SeqCst) {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            // up to 3 tries: a dropped connection used to end it right there, silently, and the update never showed
            // up (the toolbar only shows it once it's downloaded). now a failed download says so, and the next
            // check (every hour) tries again
            let mut last = String::new();
            for attempt in 0..3u64 {
                if attempt > 0 {
                    tokio::time::sleep(Duration::from_secs(20 * attempt)).await;
                }
                let mut got = 0usize;
                let app2 = app.clone();
                let res = u
                    .download(
                        move |n, total| {
                            got += n;
                            if let (Some(t), Some(b)) = (total, app2.try_state::<Arc<Browser>>()) {
                                b.emit_all(&app2, "update-progress", (got as f64 / t as f64 * 100.0).round());
                            }
                        },
                        || {},
                    )
                    .await;
                match res {
                    Ok(bytes) => {
                        let info = json!({ "version": u.version, "notes": u.body, "ready": true });
                        *READY.lock() = Some((u, bytes));
                        *UPDATE.lock() = Some(info.clone());
                        FETCHING.store(false, Ordering::SeqCst);
                        tell_update(&app, &info);
                        return;
                    }
                    Err(e) => {
                        last = e.to_string();
                        eprintln!("update download (try {}): {last}", attempt + 1);
                    }
                }
            }
            FETCHING.store(false, Ordering::SeqCst);
            let info = json!({ "version": u.version, "notes": u.body, "ready": false, "error": update_error_text(&last) });
            *UPDATE.lock() = Some(info.clone());
            tell_update(&app, &info);
        });
    }
    Ok(Some(info))
}

/// what went wrong with an update, in words people get
fn update_error_text(e: &str) -> String {
    let l = e.to_lowercase();
    if l.contains("signature") {
        "The download didn't match Eywa's signature, so it wasn't installed. Get the newest version from eywa.lol/browser.".into()
    } else if l.contains("timed out") || l.contains("connect") || l.contains("dns") || l.contains("network") {
        "Couldn't download the update (no connection). Eywa tries again in a bit.".into()
    } else {
        format!("Couldn't download the update: {e}")
    }
}

/// what the ui asks: the known update, or a fresh check when `fresh` is set
#[tauri::command]
async fn update_check(wv: Webview, app: AppHandle, fresh: Option<bool>) -> R<Option<Value>> {
    guard(&wv)?;
    if !fresh.unwrap_or(false) {
        if let Some(v) = UPDATE.lock().clone() {
            return Ok(Some(v));
        }
    }
    check_update(&app).await
}

/// install the new version (eywa closes, the installer runs, eywa opens again with your tabs)
#[tauri::command]
async fn update_install(wv: Webview, app: AppHandle, b: B<'_>) -> R<()> {
    guard(&wv)?;
    b.save_session();
    let ready = READY.lock().take();
    let (u, bytes) = match ready {
        Some(r) => r,
        None => {
            let up = updater(&app)?.check().await.map_err(|e| update_error_text(&e.to_string()))?.ok_or("You already have the newest version.")?;
            let app2 = app.clone();
            let b2 = b.inner().clone();
            let mut got = 0usize;
            // download() checks the signature: what comes back is the real setup
            let bytes = up
                .download(
                    move |n, total| {
                        got += n;
                        if let Some(t) = total {
                            b2.emit_all(&app2, "update-progress", (got as f64 / t as f64 * 100.0).round());
                        }
                    },
                    || {},
                )
                .await
                .map_err(|e| update_error_text(&e.to_string()))?;
            (up, bytes)
        }
    };
    // eywa's own updater window (like the installer) puts it in and opens eywa again. without it (an older
    // build, linux): tauri's quiet install like before
    if let Some(()) = hand_to_updater(&app, &u.version, &bytes) {
        app.exit(0);
        return Ok(());
    }
    u.install(bytes).map_err(|e| update_error_text(&e.to_string()))?;
    app.restart();
}

/// windows: write the (signature-checked) setup and eywa's updater next to each other in %LOCALAPPDATA%\eywa-setup
/// (the updater can't run from eywa's own folder, the setup replaces that), start it, Some when it's running
fn hand_to_updater(app: &AppHandle, version: &str, setup: &[u8]) -> Option<()> {
    if !cfg!(windows) {
        return None;
    }
    let src = app.path().resource_dir().ok()?.join("updater").join("eywa-updater.exe");
    if !src.is_file() {
        return None;
    }
    let dir = dirs::data_local_dir()?.join("eywa-setup");
    std::fs::create_dir_all(&dir).ok()?;
    let up = dir.join("eywa-updater.exe");
    let file = dir.join(format!("eywa-update-{}.exe", version.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.').collect::<String>()));
    std::fs::copy(&src, &up).ok()?;
    std::fs::write(&file, setup).ok()?;
    let exe = std::env::current_exe().ok()?;
    let mut cmd = std::process::Command::new(&up);
    cmd.arg("--update").arg(&file).arg("--version").arg(version).arg("--app").arg(&exe);
    if per_machine() {
        cmd.arg("--machine");
    }
    cmd.spawn().ok().map(|_| ())
}

// ───────────── web panels + glance ─────────────

fn rect(x: f64, y: f64, w: f64, h: f64) -> tauri::Rect {
    tauri::Rect { position: LogicalPosition::new(x, y).into(), size: LogicalSize::new(w.max(1.0), h.max(1.0)).into() }
}

/// a site beside the page (the right-hand rail). same profile as the tabs, so you stay signed in
#[tauri::command]
async fn webpanel_show(wv: Webview, app: AppHandle, url: String, x: f64, y: f64, w: f64, h: f64) -> R<()> {
    guard(&wv)?;
    let u = Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("only websites".into());
    }
    static LAST: Lazy<Mutex<String>> = Lazy::new(|| Mutex::new(String::new()));
    let asked_new = {
        let mut l = LAST.lock();
        let n = *l != url;
        *l = url.clone();
        n
    };
    match app.get_webview("webpanel") {
        Some(p) => {
            // another site, or a new address asked for (a question from the address bar): go there.
            // the same address again (the panel re-shown): it stays where you clicked to inside it
            if asked_new || p.url().map(|cur| cur.host_str() != u.host_str()).unwrap_or(true) {
                let _ = p.navigate(u);
            }
            let _ = p.set_bounds(rect(x, y, w, h));
            let _ = p.show();
            win::round_corners(&p, 10.0);
        }
        None => {
            let window = app.get_window("main").ok_or("no window")?;
            let builder = WebviewBuilder::new("webpanel", WebviewUrl::External(u)).web_dir().browser_extensions_enabled(true).zoom_hotkeys_enabled(false).background_color(tauri::webview::Color(13, 13, 16, 255));
            let p = window.add_child(builder, LogicalPosition::new(x, y), LogicalSize::new(w.max(1.0), h.max(1.0))).map_err(|e| e.to_string())?;
            raise_layers(&app);
            win::hook_own(&p, &["eywa.lol"]);
            win::round_corners(&p, 10.0);
        }
    }
    Ok(())
}

/// tells 4how (eywa.lol/ask in the side panel) which page is open now. only when the panel is really on
/// eywa.lol, and the frame already left out private tabs and eywa:// pages
#[tauri::command]
async fn webpanel_page(wv: Webview, app: AppHandle, url: String, title: String) -> R<()> {
    guard(&wv)?;
    let Some(p) = app.get_webview("webpanel") else { return Ok(()) };
    let on_eywa = p.url().map(|u| u.scheme() == "https" && matches!(u.host_str(), Some("eywa.lol" | "www.eywa.lol"))).unwrap_or(false);
    if !on_eywa {
        return Ok(());
    }
    let web = url.starts_with("https://") || url.starts_with("http://");
    let data = serde_json::json!({
        "url": if web { url.chars().take(600).collect::<String>() } else { String::new() },
        "title": if web { title.chars().take(200).collect::<String>() } else { String::new() },
    });
    let _ = p.eval(&format!("window.__eywaPage && window.__eywaPage({data})"));
    Ok(())
}

/// the request for the open page's text (tab, one-time word, when). only an answer from that tab with that word,
/// within a few seconds, goes on to 4how
static PAGE_ASK: Lazy<Mutex<Option<(u32, String, std::time::Instant)>>> = Lazy::new(|| Mutex::new(None));

/// reads what the page you have open says (its text, what you selected, its headings and links) and hands it to
/// 4how in the side panel. that way he can also read pages behind a login or ones that build themselves with
/// javascript, which his server can't open. never for private tabs, and only when the panel is 4how on eywa.lol
#[tauri::command]
async fn webpanel_read(wv: Webview, app: AppHandle, b: B<'_>) -> R<()> {
    guard(&wv)?;
    let on_eywa = app.get_webview("webpanel").and_then(|p| p.url().ok()).map(|u| u.scheme() == "https" && matches!(u.host_str(), Some("eywa.lol" | "www.eywa.lol"))).unwrap_or(false);
    if !on_eywa {
        return Ok(());
    }
    let (id, private) = {
        let g = b.inner.lock();
        let Some(id) = g.active else { return Ok(()) };
        (id, g.tabs.iter().find(|t| t.id == id).map(|t| t.private).unwrap_or(true))
    };
    if private {
        return Ok(());
    }
    let Some(tab) = app.get_webview(&browser::label(id)) else { return Ok(()) };
    if !tab.url().map(|u| matches!(u.scheme(), "http" | "https")).unwrap_or(false) {
        return Ok(());
    }
    let mut raw = [0u8; 12];
    let _ = getrandom::getrandom(&mut raw);
    let word: String = raw.iter().map(|x| format!("{x:02x}")).collect();
    *PAGE_ASK.lock() = Some((id, word.clone(), std::time::Instant::now()));
    let _ = tab.eval(&PAGE_TEXT_JS.replace("__WORD__", &word));
    Ok(())
}

/// runs in the open page: the main text (without menus, footers and scripts), the selection, headings and links
const PAGE_TEXT_JS: &str = r#"(function(){try{var W=window.chrome&&chrome.webview;if(!W)return;
var root=document.querySelector('article,main,[role=main]')||document.body;var c=root.cloneNode(true);
c.querySelectorAll('script,style,noscript,svg,nav,footer,header,aside,iframe,form,[aria-hidden=true]').forEach(function(e){e.remove()});
var text=(c.innerText||c.textContent||'').replace(/
{3,}/g,'

').trim();if(text.length<400)text=(document.body.innerText||'').trim();
var heads=[].slice.call(document.querySelectorAll('h1,h2,h3')).slice(0,40).map(function(h){return h.tagName+': '+(h.innerText||'').trim().slice(0,140)}).filter(function(x){return x.length>4});
var links=[].slice.call(document.querySelectorAll('a[href]')).filter(function(a){var t=(a.innerText||'').trim();return t.length>3&&/^https?:/.test(a.href)}).slice(0,40).map(function(a){return (a.innerText||'').trim().slice(0,80)+' -> '+a.href.slice(0,200)});
var d=document.querySelector('meta[name=description]');
W.postMessage(JSON.stringify({__eywa:'pagetext',word:'__WORD__',url:location.href.slice(0,600),title:document.title.slice(0,200),desc:d?(d.content||'').slice(0,300):'',sel:String(getSelection()||'').slice(0,3000),heads:heads,links:links,text:text.slice(0,16000)}))}catch(e){}})();"#;

/// the page's answer to webpanel_read: on to 4how in the side panel
pub fn pagetext_message(app: &AppHandle, tab: u32, msg: &str) {
    let Ok(v) = serde_json::from_str::<Value>(msg) else { return };
    if v["__eywa"] != "pagetext" {
        return;
    }
    {
        let mut ask = PAGE_ASK.lock();
        let ok = ask.as_ref().is_some_and(|(t, w, at)| *t == tab && v["word"].as_str() == Some(w.as_str()) && at.elapsed().as_secs() < 8);
        if !ok {
            return;
        }
        *ask = None;
    }
    let Some(p) = app.get_webview("webpanel") else { return };
    let on_eywa = p.url().map(|u| u.scheme() == "https" && matches!(u.host_str(), Some("eywa.lol" | "www.eywa.lol"))).unwrap_or(false);
    if !on_eywa {
        return;
    }
    let s = |k: &str, n: usize| v[k].as_str().unwrap_or("").chars().take(n).collect::<String>();
    let list = |k: &str| v[k].as_array().map(|a| a.iter().filter_map(|x| x.as_str()).take(40).map(|x| x.chars().take(300).collect::<String>()).collect::<Vec<_>>()).unwrap_or_default();
    let data = serde_json::json!({ "url": s("url", 600), "title": s("title", 200), "desc": s("desc", 300), "sel": s("sel", 3000), "heads": list("heads"), "links": list("links"), "text": s("text", 16000) });
    let _ = p.eval(&format!("window.__eywaPageText && window.__eywaPageText({data})"));
}

#[tauri::command]
async fn webpanel_layout(wv: Webview, app: AppHandle, x: f64, y: f64, w: f64, h: f64) -> R<()> {
    guard(&wv)?;
    if let Some(p) = app.get_webview("webpanel") {
        let _ = p.set_bounds(rect(x, y, w, h));
        win::round_corners(&p, 10.0);
    }
    Ok(())
}

#[tauri::command]
async fn webpanel_hide(wv: Webview, app: AppHandle) -> R<()> {
    guard(&wv)?;
    if let Some(p) = app.get_webview("webpanel") {
        let _ = p.hide();
    }
    Ok(())
}

/// glance (zen style): a link opens in a floating card over the page instead of a new tab
#[tauri::command]
async fn glance_open(wv: Webview, app: AppHandle, b: B<'_>, url: String) -> R<()> {
    guard(&wv)?;
    let u = Url::parse(&url).map_err(|e| e.to_string())?;
    if !matches!(u.scheme(), "http" | "https") {
        return Err("only websites".into());
    }
    close_overlay(&app, &b);
    let (pos, size) = b.content_rect();
    let (w, h) = ((size.width * 0.82).min(1200.0), size.height * 0.84);
    let (x, y) = (pos.x + (size.width - w) / 2.0, pos.y + size.height * 0.11);
    match app.get_webview("glance") {
        Some(g) => {
            let _ = g.navigate(u.clone());
            let _ = g.set_bounds(rect(x, y, w, h));
            let _ = g.show();
            win::bring_to_front(&g);
            win::round_corners(&g, 12.0);
        }
        None => {
            let window = app.get_window("main").ok_or("no window")?;
            let builder = WebviewBuilder::new("glance", WebviewUrl::External(u.clone())).web_dir().browser_extensions_enabled(true).zoom_hotkeys_enabled(false).background_color(tauri::webview::Color(13, 13, 16, 255));
            let g = window.add_child(builder, LogicalPosition::new(x, y), LogicalSize::new(w, h)).map_err(|e| e.to_string())?;
            win::hook_own(&g, &[]);
            win::bring_to_front(&g);
            win::round_corners(&g, 12.0);
        }
    }
    GLANCE.store(true, std::sync::atomic::Ordering::Relaxed);
    // the bar above it (open as tab / close) lives in the popup layer
    b.emit_all(&app, "glance", json!({ "url": u.as_str(), "x": x, "y": y - 40.0, "w": w }));
    Ok(())
}

#[tauri::command]
async fn glance_close(wv: Webview, app: AppHandle, b: B<'_>, as_tab: bool) -> R<()> {
    guard(&wv)?;
    GLANCE.store(false, std::sync::atomic::Ordering::Relaxed);
    let Some(g) = app.get_webview("glance") else { return Ok(()) };
    let url = g.url().ok();
    let _ = g.hide();
    let _ = g.navigate(Url::parse("about:blank").unwrap());
    close_overlay(&app, &b);
    if as_tab {
        if let Some(u) = url.filter(|u| u.scheme().starts_with("http")) {
            b.inner().open(&app, u, true)?;
        }
    }
    Ok(())
}

/// open an extension's popup (under its toolbar button) or its settings page (in a tab)
#[tauri::command]
async fn ext_open(wv: Webview, app: AppHandle, b: B<'_>, id: String, page: String, x: f64, y: f64) -> R<()> {
    guard(&wv)?;
    let list = ext::installed(&b.store.dir);
    let e = list.iter().find(|e| e.id == id && e.enabled).ok_or("extension not found or switched off")?;
    let rel = if page == "options" { e.options.clone() } else { e.popup.clone() }.ok_or("this extension has no such page")?;
    // WebView2 gives unpacked extensions its own id: look it up by name
    let t = any_tab(&app, &b).ok_or("open a tab first")?;
    let (tx, rx) = std::sync::mpsc::channel();
    win::ext_list(&t, move |l| {
        let _ = tx.send(l);
    });
    // waiting for webview2 happens off the async threads (it used to hold one of them for up to 10 s)
    let live = tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(10)).unwrap_or_default()).await.unwrap_or_default();
    // WebView2 may name it in another language: match loosely, and if it really isn't there, load it now
    let norm = |s: &str| s.to_lowercase().chars().filter(|c| c.is_alphanumeric()).collect::<String>();
    let (want, first) = (norm(&e.name), norm(e.name.split([' ', '-', ':', '|']).next().unwrap_or("")));
    let found = live
        .iter()
        .find(|x| x.id == e.id || norm(&x.name) == want)
        .or_else(|| live.iter().find(|x| !first.is_empty() && first.len() >= 3 && norm(&x.name).starts_with(&first)))
        .map(|x| x.id.clone());
    let wid = match found {
        Some(w) => w,
        None => {
            let folder = ext::dir(&b.store.dir).join(&e.id);
            let (tx, rx) = std::sync::mpsc::channel();
            win::ext_add(&t, folder, move |r| {
                let _ = tx.send(r);
            });
            tauri::async_runtime::spawn_blocking(move || rx.recv_timeout(Duration::from_secs(15))).await.map_err(|e| e.to_string())?.map_err(|_| "the extension didn't load in time, try again".to_string())??
        }
    };
    let url = Url::parse(&format!("chrome-extension://{wid}/{rel}")).map_err(|e| e.to_string())?;
    if page == "options" {
        b.inner().open(&app, url, true)?;
        return Ok(());
    }
    // like chrome: the popup starts small and then takes the size its page wants (at most 800 × 600)
    let (w, h) = (360.0, 240.0);
    let pos = LogicalPosition::new((x - w).max(8.0), y);
    let size = LogicalSize::new(w, h);
    let p = match app.get_webview("extpopup") {
        Some(p) => {
            let _ = p.navigate(url);
            let _ = p.set_bounds(tauri::Rect { position: pos.into(), size: size.into() });
            let _ = p.show();
            win::bring_to_front(&p);
            let _ = p.set_focus();
            p
        }
        None => {
            let window = app.get_window("main").ok_or("no window")?;
            let builder = WebviewBuilder::new("extpopup", WebviewUrl::External(url))
                .web_dir()
                .browser_extensions_enabled(true)
                .zoom_hotkeys_enabled(false)
                .background_color(tauri::webview::Color(255, 255, 255, 255));
            let p = window.add_child(builder, pos, size).map_err(|e| e.to_string())?;
            win::hook_own(&p, &[]);
            win::bring_to_front(&p);
            let _ = p.set_focus();
            p
        }
    };
    // the menu it was picked from closes now and the page under it gets the focus back, which closes an open
    // popup (win.rs, GotFocus): not this one, it just opened. and it takes the focus once that has settled
    *EXT_SHOWN.lock() = Some(std::time::Instant::now());
    {
        let p2 = p.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(120));
            let _ = p2.set_focus();
        });
    }
    fit_ext_popup(p, x, y);
    Ok(())
}

/// when the extension popup was opened (a focus change right after that doesn't close it)
static EXT_SHOWN: Lazy<Mutex<Option<std::time::Instant>>> = Lazy::new(|| Mutex::new(None));
pub fn ext_popup_just_opened() -> bool {
    EXT_SHOWN.lock().map(|t| t.elapsed() < Duration::from_millis(900)).unwrap_or(false)
}

/// the size an extension popup's page wants: its content laid out at its natural width
const EXT_MEASURE_JS: &str = r#"(function(){var d=document.documentElement,b=document.body;if(!b||document.readyState==='loading')return '';var cs=getComputedStyle(b),ml=parseFloat(cs.marginLeft)||0,mr=parseFloat(cs.marginRight)||0,vw=d.clientWidth;var w0=b.getBoundingClientRect().width;var w;if(Math.abs(w0+ml+mr-vw)<2){var ow=b.style.width;b.style.width='max-content';w=b.getBoundingClientRect().width;b.style.width=ow;}else{w=w0;}w=Math.ceil(Math.max(25,Math.min(800,w+ml+mr)));var ow2=b.style.width,owd=d.style.width;d.style.width=w+'px';var h=Math.ceil(Math.max(d.scrollHeight,b.scrollHeight+(parseFloat(cs.marginTop)||0)+(parseFloat(cs.marginBottom)||0)));d.style.width=owd;b.style.width=ow2;return JSON.stringify([w,Math.max(25,Math.min(600,h))])})()"#;

/// measure the popup a few times while it loads (many draw their ui after a moment) and resize it,
/// keeping its right edge under the toolbar button
fn fit_ext_popup(p: tauri::Webview, x: f64, y: f64) {
    std::thread::spawn(move || {
        for wait in [180u64, 320, 600, 1200] {
            std::thread::sleep(Duration::from_millis(wait));
            let p2 = p.clone();
            let _ = p.eval_with_callback(EXT_MEASURE_JS, move |res| {
                let raw: String = serde_json::from_str(&res).unwrap_or(res);
                let Ok([w, h]) = serde_json::from_str::<[f64; 2]>(&raw) else { return };
                let pos = LogicalPosition::new((x - w).max(8.0), y);
                let _ = p2.set_bounds(tauri::Rect { position: pos.into(), size: LogicalSize::new(w, h).into() });
            });
        }
    });
}

#[tauri::command]
async fn ext_popup_close(wv: Webview, app: AppHandle) -> R<()> {
    guard(&wv)?;
    if let Some(p) = app.get_webview("extpopup") {
        let _ = p.hide();
    }
    Ok(())
}

// ───────────── window ─────────────

#[tauri::command]
async fn window_action(wv: Webview, app: AppHandle, action: String) -> R<bool> {
    guard(&wv)?;
    let w = app.get_window("main").ok_or("no window")?;
    match action.as_str() {
        "minimize" => w.minimize().map_err(|e| e.to_string())?,
        "maximize" => {
            if w.is_maximized().unwrap_or(false) {
                w.unmaximize().map_err(|e| e.to_string())?
            } else {
                w.maximize().map_err(|e| e.to_string())?
            }
        }
        "fullscreen" => {
            let f = w.is_fullscreen().unwrap_or(false);
            w.set_fullscreen(!f).map_err(|e| e.to_string())?
        }
        "close" => w.close().map_err(|e| e.to_string())?,
        "drag" => w.start_dragging().map_err(|e| e.to_string())?,
        _ => {}
    }
    Ok(w.is_maximized().unwrap_or(false))
}

#[tauri::command]
async fn app_info(wv: Webview, app: AppHandle, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    Ok(json!({ "version": app.package_info().version.to_string(), "os": std::env::consts::OS, "portable": portable_dir().is_some(), "everyone": per_machine(), "downloads": b.downloads.display().to_string(), "privateWindow": is_private_window() }))
}

/// eywa://switch: which eywa opens (this one or eywa chromium, the beta) and whether eywa chromium is installed
#[tauri::command]
async fn switch_state(wv: Webview) -> R<Value> {
    guard(&wv)?;
    let v = switch::read();
    Ok(json!({ "engine": "classic", "use": switch::using(), "chromium": switch::chromium_exe().is_some(), "classic": true, "chromiumVersion": v["chromiumVersion"].as_str() }))
}

#[tauri::command]
async fn switch_set(wv: Webview, to: String) -> R<bool> {
    guard(&wv)?;
    Ok(switch::set_use(&to))
}

/// opens eywa chromium now; this eywa closes when it's the one switched away from
#[tauri::command]
async fn switch_launch(wv: Webview, app: AppHandle) -> R<bool> {
    guard(&wv)?;
    if !switch::launch_chromium(&[]) {
        return Err("Eywa Chromium isn't installed yet".into());
    }
    if switch::using() == "chromium" {
        let a = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(600));
            a.exit(0);
        });
    }
    Ok(true)
}

/// open urls given on the command line (a link clicked in another app, an .html file double-clicked)
fn urls_from_args(args: &[String]) -> Vec<Url> {
    args.iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .filter_map(|a| {
            if let Ok(u) = Url::parse(a) {
                if matches!(u.scheme(), "http" | "https") {
                    return Some(u);
                }
            }
            let p = std::path::Path::new(a);
            if p.is_absolute() && p.is_file() {
                return Url::from_file_path(p).ok();
            }
            None
        })
        .collect()
}

/// what the graphics card does for eywa right now (settings → performance)
static GPU_STATE: Lazy<parking_lot::Mutex<&'static str>> = Lazy::new(|| parking_lot::Mutex::new("on"));

#[tauri::command]
fn gpu_status(wv: Webview, b: B<'_>) -> R<Value> {
    guard(&wv)?;
    let want = b.store.settings.lock().hw_accel;
    Ok(serde_json::json!({ "state": *GPU_STATE.lock(), "want": want, "os": std::env::consts::OS }))
}

/// linux: webkitgtk's newer gpu path (dma-buf) shows a white / black window or crashes on a lot of setups, mostly
/// fedora-based ones like nobara and on nvidia cards: that one stays off. the graphics card itself (compositing) is
/// used unless settings → performance → gpu acceleration is off, or eywa runs in a virtual machine (no real card
/// there, the gpu path is what draws grey windows). before, compositing was always off: every page, every video
/// frame was drawn by the processor, which is why eywa felt heavy on linux. anything set by hand (env vars) wins,
/// EYWA_GPU=1 keeps all of webkit's defaults, EYWA_GPU=0 forces everything onto the processor
#[cfg(target_os = "linux")]
fn linux_render_fixes() {
    let forced = std::env::var("EYWA_GPU").ok();
    if forced.as_deref() == Some("1") {
        *GPU_STATE.lock() = "on";
        return;
    }
    let set = |k: &str, v: &str| {
        if std::env::var_os(k).is_none() {
            // SAFETY: called first thing in run(), before any other thread exists
            unsafe { std::env::set_var(k, v) };
        }
    };
    // the settings file, read early (the engine reads these switches when it starts)
    let dir = portable_dir().or_else(|| dirs::data_dir().map(|d| d.join("lol.eywa.browser")));
    let want = dir
        .and_then(|d| std::fs::read(d.join("settings.json")).ok())
        .and_then(|b| serde_json::from_slice::<Value>(&b).ok())
        .and_then(|v| v["hw_accel"].as_bool())
        .unwrap_or(true);
    let vm = std::fs::read_to_string("/sys/class/dmi/id/product_name")
        .map(|p| {
            let p = p.to_lowercase();
            ["virtualbox", "vmware", "qemu", "kvm", "virtual machine", "bochs", "hyper-v"].iter().any(|v| p.contains(v))
        })
        .unwrap_or(false);
    set("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    if !want || vm || forced.as_deref() == Some("0") {
        set("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
        *GPU_STATE.lock() = if vm && want { "vm" } else { "off" };
    } else {
        *GPU_STATE.lock() = "on";
    }
    // nvidia: explicit sync on wayland breaks webkit windows (flicker / freezes)
    if std::path::Path::new("/proc/driver/nvidia/version").exists() {
        set("__NV_DISABLE_EXPLICIT_SYNC", "1");
    }
    // the appimage brings its own libraries: tell gtk to prefer x11 under wayland only when the session can do it
    // (XWayland). fixes empty windows on some wayland compositors, keeps pure wayland where there is no x11
    if std::env::var_os("APPIMAGE").is_some() && std::env::var_os("DISPLAY").is_some() {
        set("GDK_BACKEND", "x11");
    }
}

/// the last things eywa did (tabs opened / closed / switched, popups), newest last. when eywa freezes, these go into
/// freeze.log next to crash.log, so the freeze can be found: a freeze writes nothing on its own
pub static CRUMBS: Lazy<parking_lot::Mutex<std::collections::VecDeque<String>>> = Lazy::new(Default::default);
pub fn crumb(what: impl Into<String>) {
    let when = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis()).unwrap_or(0);
    let thread = std::thread::current().name().unwrap_or("?").to_string();
    let mut c = CRUMBS.lock();
    c.push_back(format!("[{when}] {thread}: {}", what.into()));
    while c.len() > 60 {
        c.pop_front();
    }
}

/// a watchdog: every 2 s it asks the window's thread for a sign of life. no answer for 8 s = eywa hangs: what it did
/// last is written to freeze.log (and when it comes back, how long it was stuck)
fn freeze_watch(app: AppHandle) {
    use std::sync::atomic::{AtomicU64, Ordering};
    static ALIVE: AtomicU64 = AtomicU64::new(0);
    let now = || std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    ALIVE.store(now(), Ordering::Relaxed);
    std::thread::Builder::new()
        .name("freeze-watch".into())
        .spawn(move || {
            let mut stuck_since: Option<u64> = None;
            loop {
                std::thread::sleep(std::time::Duration::from_secs(2));
                let _ = app.run_on_main_thread(move || ALIVE.store(now(), Ordering::Relaxed));
                let last = ALIVE.load(Ordering::Relaxed);
                let t = now();
                let write = |text: String| {
                    if let Some(dir) = dirs::data_local_dir() {
                        let path = dir.join("eywa").join("freeze.log");
                        let _ = std::fs::create_dir_all(dir.join("eywa"));
                        if std::fs::metadata(&path).map(|m| m.len() > 200_000).unwrap_or(false) {
                            let _ = std::fs::remove_file(&path);
                        }
                        use std::io::Write;
                        if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
                            let _ = f.write_all(text.as_bytes());
                        }
                    }
                };
                if t.saturating_sub(last) >= 8 {
                    if stuck_since.is_none() {
                        stuck_since = Some(last);
                        let crumbs: Vec<String> = CRUMBS.lock().iter().cloned().collect();
                        write(format!("[{t}] v{} eywa hangs (window thread silent since {last})\n  {}\n", env!("CARGO_PKG_VERSION"), crumbs.join("\n  ")));
                    }
                } else if let Some(since) = stuck_since.take() {
                    write(format!("[{t}] back after {} s\n", t.saturating_sub(since)));
                }
            }
        })
        .ok();
}

/// when something does go wrong, it's written down (in the eywa data folder, crash.log, newest last, at most
/// ~200 KB) so it can be found and fixed, instead of eywa just being gone
fn crash_log() {
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        if let Some(dir) = dirs::data_local_dir() {
            let path = dir.join("eywa").join("crash.log");
            let _ = std::fs::create_dir_all(path.parent().unwrap_or(&dir));
            if std::fs::metadata(&path).map(|m| m.len() > 200_000).unwrap_or(false) {
                let _ = std::fs::remove_file(&path);
            }
            let when = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
            let thread = std::thread::current().name().unwrap_or("?").to_string();
            let line = format!("[{when}] v{} thread {thread}: {info}\n", env!("CARGO_PKG_VERSION"));
            use std::io::Write;
            if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&path) {
                let _ = f.write_all(line.as_bytes());
            }
        }
        prev(info);
    }));
}

pub fn run() {
    crash_log();
    #[cfg(target_os = "linux")]
    linux_render_fixes();
    let args: Vec<String> = std::env::args().collect();
    if let Some(i) = args.iter().position(|a| a == "--uninstall") {
        let rest = &args[i + 1..];
        if rest.iter().any(|a| a.starts_with("_?=") || a == "/S" || a == "/P" || a == "/UPDATE") {
            std::process::exit(uninstall_passthrough(rest));
        }
        UNINSTALL.store(true, std::sync::atomic::Ordering::SeqCst);
    }
    if args.iter().any(|a| a == "--private-window") {
        PRIVATE_WINDOW.store(true, std::sync::atomic::Ordering::SeqCst);
        if args.iter().any(|a| a == "--tor") {
            TOR_WINDOW.store(true, std::sync::atomic::Ordering::SeqCst);
        }
    }
    let uninstalling = UNINSTALL.load(std::sync::atomic::Ordering::SeqCst);
    // switched to eywa chromium (eywa://switch): it opens instead, with the same links
    if !uninstalling && !is_private_window() {
        // eywa runs on its own chromium now: installed and never picked = it opens instead
        switch::adopt_chromium();
        if switch::hand_over(&args) {
            std::process::exit(0);
        }
        switch::note_classic();
    }
    let builder = tauri::Builder::default();
    // the uninstall window and private windows run on their own, next to an open eywa
    let builder = if uninstalling || is_private_window() { builder } else { builder.plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            let b = app.state::<Arc<Browser>>().inner().clone();
            let app = app.clone();
            let urls = urls_from_args(&args);
            off_main(move || {
                for u in urls {
                    let _ = b.open(&app, u, true);
                }
            });
        })) };
    builder
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            freeze_watch(app.handle().clone());
            // windows: eywa chromium isn't installed yet (and you never picked) → install it in the background, then
            // eywa offers to switch (the next start switches by itself)
            #[cfg(windows)]
            if !is_private_window() && !UNINSTALL.load(std::sync::atomic::Ordering::SeqCst) && !switch::picked() && switch::chromium_exe().is_none() && portable_dir().is_none() {
                let h = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(std::time::Duration::from_secs(45));
                    let Ok(rt) = tokio::runtime::Builder::new_current_thread().enable_all().build() else { return };
                    if rt.block_on(switch::install_chromium()).is_ok() {
                        let _ = tauri::Emitter::emit(&h, "migrate", json!({ "ready": true }));
                    }
                });
            }
            #[cfg(target_os = "linux")]
            {
                let h = app.handle().clone();
                let _ = shields::ON_REFRESH.set(Box::new(move || win::shields_changed(&h)));
            }
            if UNINSTALL.load(std::sync::atomic::Ordering::SeqCst) {
                tauri::WebviewWindowBuilder::new(app, "uninstall", WebviewUrl::App("index.html#/uninstall".into()))
                    .title("Uninstall Eywa")
                    .inner_size(560.0, 440.0)
                    .resizable(false)
                    .decorations(false)
                    .transparent(true)
                    .center()
                    .build()?;
                return Ok(());
            }
            let handle = app.handle().clone();
            let data = match portable_dir() {
                Some(d) => d,
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&data)?;
            let downloads = dirs::download_dir().unwrap_or_else(|| data.join("downloads"));
            let _ = std::fs::create_dir_all(&downloads);
            let store = Arc::new(Store::open(data.clone()));
            let _ = START_ARGS.set(start_args(&store.settings.lock()));
            // settings → privacy → keep history for: older visits go
            if let Some(days) = store.settings.lock().custom["historyDays"].as_u64().filter(|d| *d > 0) {
                store.prune_history(days);
            }
            shields::start(data.clone(), shields::Lists::of(&store.settings.lock()));
            let browser = Arc::new(Browser::new(store.clone(), downloads));
            app.manage(browser.clone());
            let _ = VAULT.set(passwords::Vault::new(&store));
            let private_window = is_private_window();
            // tor tabs leave nothing behind: their profile from last time goes
            if let Some(d) = tor::profile_dir(app.handle()) {
                let _ = std::fs::remove_dir_all(d);
            }
            if !private_window {
                start_sync_loop(app.handle().clone(), browser.clone());
            }

            let window = tauri::window::WindowBuilder::new(app, "main")
                .title(if private_window { "Eywa (Private)" } else { "Eywa" })
                .inner_size(1320.0, 840.0)
                .min_inner_size(720.0, 480.0)
                .decorations(false)
                .center()
                .build()?;
            // your app icon (the window and taskbar take it right away; shortcuts were set when you picked it)
            {
                let icon = browser.store.settings.lock().app_icon.clone();
                if icon != "comet" {
                    apply_app_icon(app.handle(), &browser.store.dir, &icon, false);
                }
            }
            let size = window.inner_size()?.to_logical::<f64>(window.scale_factor()?);
            browser.inner.lock().window_size = (size.width, size.height);

            // every webview must use the same WebView2 settings, or they can't share one browser process
            let ui = WebviewBuilder::new("ui", WebviewUrl::App("index.html#/shell".into())).web_dir()
                .devtools(cfg!(debug_assertions))
                .browser_extensions_enabled(true)
                .zoom_hotkeys_enabled(false)
                .background_color(tauri::webview::Color(10, 10, 14, 255))
                .auto_resize();
            let uiv = window.add_child(ui, LogicalPosition::new(0.0, 0.0), size)?;
            win::hook_own(&uiv, &[]);
            let overlay = WebviewBuilder::new("overlay", WebviewUrl::App("index.html#/overlay".into())).web_dir()
                .devtools(cfg!(debug_assertions))
                .browser_extensions_enabled(true)
                .zoom_hotkeys_enabled(false)
                .transparent(true)
                .background_color(tauri::webview::Color(0, 0, 0, 0));
            let ov = window.add_child(overlay, LogicalPosition::new(0.0, 0.0), LogicalSize::new(10.0, 10.0))?;
            win::hook_own(&ov, &[]);
            let _ = ov.hide();
            // the link preview bubble (bottom-left of the page)
            let status = WebviewBuilder::new("status", WebviewUrl::App("index.html#/status".into())).web_dir()
                .devtools(cfg!(debug_assertions))
                .browser_extensions_enabled(true)
                .zoom_hotkeys_enabled(false)
                .transparent(true)
                .background_color(tauri::webview::Color(0, 0, 0, 0));
            let sv = window.add_child(status, LogicalPosition::new(0.0, 0.0), LogicalSize::new(10.0, 10.0))?;
            win::hook_own(&sv, &[]);
            let _ = sv.hide();

            // tabs from last time (or a new tab)
            let first_urls = urls_from_args(&std::env::args().collect::<Vec<_>>());
            let b = browser.clone();
            let h = handle.clone();
            off_main(move || {
                // give the ui a moment to report the content area first
                std::thread::sleep(Duration::from_millis(250));
                let session = b.store.load_session();
                let restore = b.store.settings.lock().restore_session && !is_private_window();
                let mut opened = 0;
                if restore {
                    // known workspaces only (one may have been deleted)
                    let known: Vec<u32> = b.store.settings.lock().workspaces.iter().map(|w| w.id).collect();
                    let ws_of = |i: usize| session.workspaces.get(i).copied().filter(|w| known.contains(w)).unwrap_or(known[0]);
                    for (i, u) in session.tabs.iter().take(40).enumerate() {
                        if let Ok(u) = Url::parse(u) {
                            b.inner.lock().workspace = ws_of(i);
                            if let Ok(id) = b.open(&h, u, i == session.active) {
                                opened += 1;
                                // its tab group comes back too
                                if let Some(gid) = session.tab_groups.get(i).copied().flatten() {
                                    b.update(id, |t| t.group = Some(gid));
                                }
                            }
                        }
                    }
                    {
                        let mut g = b.inner.lock();
                        g.groups = session.groups.clone();
                        g.next_group = g.groups.iter().map(|x| x.id).max().unwrap_or(0) + 1;
                    }
                    {
                        let mut g = b.inner.lock();
                        let active_ws = g.active.and_then(|a| g.tabs.iter().find(|t| t.id == a).map(|t| t.workspace)).unwrap_or(known[0]);
                        g.workspace = active_ws;
                    }
                    b.changed(&h);
                }
                for u in first_urls {
                    let _ = b.open(&h, u, true);
                    opened += 1;
                }
                let mut whats_new = false;
                // after an update: what's new (not on the very first start, that's the welcome page)
                if !is_private_window() {
                    let now = h.package_info().version.to_string();
                    let file = b.store.dir.join("seen-version");
                    let seen = std::fs::read_to_string(&file).unwrap_or_default();
                    if seen.trim() != now {
                        let _ = std::fs::write(&file, &now);
                        if b.store.settings.lock().welcomed {
                            whats_new = true;
                        }
                    }
                }
                if !b.store.settings.lock().welcomed && !is_private_window() {
                    let _ = b.open(&h, Url::parse("eywa://welcome").unwrap(), true);
                } else if whats_new {
                    // a what's new tab from an older version, still open from before: closed, the new one replaces it
                    let old: Vec<u32> = b.inner.lock().tabs.iter().filter(|t| t.url.starts_with("eywa://whats-new")).map(|t| t.id).collect();
                    for id in old {
                        b.close(&h, id);
                    }
                    // what's new comes first: the very front of the tab bar (right after pinned tabs), and shown
                    if let Ok(id) = b.open(&h, Url::parse("eywa://whats-new").unwrap(), true) {
                        let mut g = b.inner.lock();
                        if let Some(i) = g.tabs.iter().position(|t| t.id == id) {
                            let t = g.tabs.remove(i);
                            let at = g.tabs.iter().take_while(|x| x.pinned).count();
                            g.tabs.insert(at, t);
                        }
                        drop(g);
                        b.changed(&h);
                    }
                } else if opened == 0 && TOR_WINDOW.load(std::sync::atomic::Ordering::SeqCst) && tor::start(&h).is_ok() {
                    let _ = b.open_full(&h, Url::parse("eywa://tor").unwrap(), true, true, true);
                } else if opened == 0 {
                    let _ = b.open(&h, Url::parse("eywa://newtab").unwrap(), true);
                }
            });

            // changes to the tab list that came in a burst go out together every 50 ms; the session is written,
            // blocked-counters counted and the ambient colour read every 400 / 800 ms
            let b = browser.clone();
            let h = handle.clone();
            std::thread::spawn(move || {
                let mut n = 0u32;
                let mut tick = 0u32;
                let mut last = b.store.stats.lock().blocked;
                loop {
                    std::thread::sleep(Duration::from_millis(50));
                    b.flush_dirty(&h);
                    tick += 1;
                    if tick % 8 != 0 {
                        continue;
                    }
                    b.flush_session();
                    n += 1;
                    // ambient mode: the frame takes the colour of the video in the active tab
                    if n % 2 == 0 && ambient::is_on(&b.store.settings.lock().custom) {
                        let active = b.inner.lock().active;
                        if let Some(id) = active {
                            if let Some(t) = h.get_webview(&label(id)) {
                                let b2 = b.clone();
                                let h2 = h.clone();
                                let _ = t.eval_with_callback("window.__eywaTint||''", move |res| {
                                    let c: String = serde_json::from_str(&res).unwrap_or_default();
                                    let c = Some(c).filter(|c| !c.is_empty() && c.len() < 40 && c.chars().all(|ch| ch.is_ascii_digit() || "rgb(),".contains(ch)));
                                    let same = b2.inner.lock().tabs.iter().any(|t| t.id == id && t.vtint == c);
                                    if !same {
                                        b2.update(id, |t| t.vtint = c);
                                        b2.changed(&h2);
                                    }
                                });
                            }
                        }
                    }
                    // the all-time counter is written to disk every ~15 s when it changed
                    if n % 38 == 0 {
                        let now = b.store.stats.lock().blocked;
                        if now != last {
                            last = now;
                            b.store.save_stats();
                        }
                    }
                }
            });

            // "clear on exit" from last time: cookies and cache go once a tab is up
            // sites to forget from the last time: their cookies, storage and cache, once a page can do it
            if !private_window && browser.store.dir.join("forget-pending").exists() {
                let b = browser.clone();
                let h = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(3));
                    let file = b.store.dir.join("forget-pending");
                    let sites: Vec<String> = std::fs::read_to_string(&file).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default();
                    let Some(t) = any_tab(&h, &b) else { return };
                    let mut all_ok = true;
                    for s in sites.iter().filter(|s| s.len() < 200 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '.' || c == '-')) {
                        for origin in [format!("https://{s}"), format!("https://www.{s}"), format!("http://{s}")] {
                            let params = serde_json::json!({ "origin": origin, "storageTypes": "all" }).to_string();
                            let (tx, rx) = std::sync::mpsc::channel();
                            win::devtools_call(&t, "Storage.clearDataForOrigin", params, move |r| {
                                let _ = tx.send(r.is_ok());
                            });
                            all_ok &= rx.recv_timeout(Duration::from_secs(10)).unwrap_or(false);
                        }
                    }
                    if all_ok {
                        let _ = std::fs::remove_file(&file);
                    }
                });
            }
            if !private_window && browser.store.dir.join("clear-pending").exists() {
                let b = browser.clone();
                let h = handle.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(2));
                    if let Some(t) = any_tab(&h, &b) {
                        let (tx, rx) = std::sync::mpsc::channel();
                        win::clear_data(&t, true, true, move |ok| {
                            let _ = tx.send(ok);
                        });
                        if rx.recv_timeout(Duration::from_secs(30)).unwrap_or(false) {
                            let _ = std::fs::remove_file(b.store.dir.join("clear-pending"));
                        }
                    }
                });
            }

            // memory saver: tabs nobody looked at for 15 minutes go to sleep (not playing sound, not on screen)
            let b = browser.clone();
            let h = handle.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_secs(60));
                let (on, after, keep) = {
                    let s = b.store.settings.lock();
                    let mins = match s.memory_level.as_str() {
                        "moderate" => 60,
                        "maximum" => 5,
                        _ => 10,
                    };
                    (s.memory_saver, Duration::from_secs(mins * 60), s.keep_active.clone())
                };
                if !on {
                    continue;
                }
                // "always keep these sites active"
                let kept = |url: &str| {
                    let host = Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string())).unwrap_or_default();
                    keep.iter().any(|k| {
                        let k = k.trim().trim_start_matches("www.");
                        !k.is_empty() && (host == k || host.ends_with(&format!(".{k}")))
                    })
                };
                let sleepy: Vec<u32> = {
                    let g = b.inner.lock();
                    let seen = b.last_seen.lock();
                    g.tabs
                        .iter()
                        .filter(|t| !t.asleep && !t.audible && t.url.starts_with("http") && !g.tab_rects.contains_key(&t.id) && !kept(&t.url))
                        .filter(|t| seen.get(&t.id).map(|s| s.elapsed() > after).unwrap_or(false))
                        .map(|t| t.id)
                        .collect()
                };
                for id in sleepy {
                    if let Some(wv) = h.get_webview(&label(id)) {
                        let b2 = b.clone();
                        win::suspend(&wv, move |ok| {
                            if ok {
                                b2.update(id, |t| t.asleep = true);
                                b2.mark_dirty();
                            }
                        });
                    }
                }
            });

            // updates: every time eywa opens (as soon as the window is up), then every hour. not from a private
            // window (that's a second eywa: the main one already checks)
            if !cfg!(debug_assertions) && portable_dir().is_none() && !is_private_window() {
                let h = handle.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_secs(2)).await;
                    loop {
                        if let Err(e) = check_update(&h).await {
                            eprintln!("update check: {e}");
                        }
                        tokio::time::sleep(Duration::from_secs(3600)).await;
                    }
                });
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            if let WindowEvent::CloseRequested { .. } = event {
                tor::stop();
                let app = window.app_handle();
                if is_private_window() {
                    return;
                }
                if let Some(b) = app.try_state::<Arc<Browser>>() {
                    b.save_session();
                    // clear on exit: history now, cookies + cache right after the next start (they need a running webview)
                    if b.store.settings.lock().clear_on_exit {
                        b.store.delete_history(None);
                        let _ = std::fs::write(b.store.dir.join("clear-pending"), b"1");
                    }
                    // sites set to "forget me when eywa closes" (the shields panel): their history now, their
                    // cookies and storage at the next start
                    let sites: Vec<String> = b.store.settings.lock().custom["forgetSites"].as_array().map(|a| a.iter().filter_map(|v| v.as_str().map(str::to_string)).collect()).unwrap_or_default();
                    if !sites.is_empty() {
                        for s in &sites {
                            b.store.delete_history_site(s);
                        }
                        let _ = std::fs::write(b.store.dir.join("forget-pending"), serde_json::to_string(&sites).unwrap_or_default());
                    }
                }
                return;
            }
            if let WindowEvent::Resized(size) = event {
                let app = window.app_handle();
                let Some(b) = app.try_state::<Arc<Browser>>() else { return };
                let sf = window.scale_factor().unwrap_or(1.0);
                let l = size.to_logical::<f64>(sf);
                b.inner.lock().window_size = (l.width, l.height);
                b.apply_layout(app);
                let max = window.is_maximized().unwrap_or(false);
                b.emit_all(app, "maximized", max);
            }
        })
        .invoke_handler(tauri::generate_handler![
            switch_state,
            switch_set,
            switch_launch,
            file_icon,
            state,
            whoami,
            layout,
            tab_new,
            tab_close,
            tab_close_others,
            tab_activate,
            tab_close_right,
            tab_cycle,
            tab_reopen,
            tabs_closed,
            tab_new_tor,
            tor_status,
            tor_take_next,
            save_url,
            uninstall_go,
            is_default,
            uninstall_cancel,
            tab_duplicate,
            tab_pin,
            tab_move,
            tab_mute,
            go,
            nav,
            zoom,
            find,
            overlay_open,
            overlay_fit,
            overlay_ready,
            overlay_panel,
            overlay_close,
            overlay_msg,
            suggest,
            suggest_web,
            site_icons,
            settings_get,
            settings_set,
            shields_info,
            shields_site,
            shields_update,
            history,
            history_delete,
            top_sites,
            bookmarks,
            bookmark_state,
            bookmark_toggle,
            bookmark_edit,
            bookmark_delete,
            downloads,
            download_open,
            downloads_clear,
            ext_list,
            ext_install,
            ext_set,
            window_action,
            app_info,
            stats,
            clear_data,
            make_default,
            update_check,
            theme_sync,
            settings_reset,
            tab_memory,
            window_private,
            translate_never,
            ext_confirm,
            copy_image,
            set_app_icon,
            ext_load_local,
            open_proxy_settings,
            is_pinned,
            import_sources,
            import_run,
            pw_import_csv,
            update_install,
            page_key,
            dialog_answer,
            permission_answer,
            external_answer,
            popup_answer,
            adwall_never,
            cdp,
            cdp_listen,
            eq_apply,
            auth_answer,
            pdf_fetch,
            group_new,
            group_set,
            tab_group,
            group_ungroup,
            group_close,
            group_tab_new,
            pw_answer,
            pk_use,
            pw_fill,
            pw_list,
            pw_reveal,
            pw_edit,
            pw_delete,
            pw_unnever,
            pw_add,
            note_answer,
            reader,
            tab_split,
            tab_unsplit,
            workspace_switch,
            tab_workspace,
            ext_open,
            ext_popup_close,
            media_list,
            media_act,
            media_boost,
            gpu_status,
            webpanel_show,
            webpanel_layout,
            webpanel_page,
            webpanel_read,
            bookmarks_import_html,
            workspace_merge,
            webpanel_hide,
            glance_open,
            glance_close,
            clean_link,
            screenshot,
            news,
            site_clear,
            sync_status,
            sync_devices,
            sync_new_code,
            sync_start,
            sync_now,
            sync_code,
            sync_stop,
            account_get,
            account_refresh,
            account_signup,
            account_login,
            account_login_2fa,
            account_2fa,
            account_link,
            account_link_cancel,
            account_logout,
        ])
        .run(tauri::generate_context!())
        .expect("eywa failed to start");
}
