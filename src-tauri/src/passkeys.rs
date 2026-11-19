//! passkeys: the ones windows keeps (windows hello) for a site, listed in eywa's own comet list instead of
//! edge's box under the login field. signing in still goes through windows hello, eywa only picks which one.
//! the list comes from webauthn.dll (windows 11 / newer windows 10), loaded when needed: on older windows
//! there's no list and edge's own box shows up as before
use base64::Engine as _;

pub struct Passkey {
    /// the credential id, base64url
    pub id: String,
    pub user: String,
    pub display: String,
}

#[cfg(windows)]
mod imp {
    use super::Passkey;
    use base64::Engine as _;
    use windows::core::{s, w, PCWSTR};
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryW};

    #[repr(C)]
    struct Opts {
        version: u32,
        rp_id: *const u16,
        private: i32,
    }
    #[repr(C)]
    struct User {
        version: u32,
        cb_id: u32,
        pb_id: *mut u8,
        name: *const u16,
        icon: *const u16,
        display: *const u16,
    }
    #[repr(C)]
    struct Details {
        version: u32,
        cb_id: u32,
        pb_id: *mut u8,
        rp: *mut core::ffi::c_void,
        user: *mut User,
        removable: i32,
        backed_up: i32,
    }
    #[repr(C)]
    struct List {
        count: u32,
        items: *mut *mut Details,
    }
    type GetFn = unsafe extern "system" fn(*const Opts, *mut *mut List) -> i32;
    type FreeFn = unsafe extern "system" fn(*const List);

    fn fns() -> Option<(GetFn, FreeFn)> {
        unsafe {
            let lib = LoadLibraryW(w!("webauthn.dll")).ok()?;
            let get = GetProcAddress(lib, s!("WebAuthNGetPlatformCredentialList"))?;
            let free = GetProcAddress(lib, s!("WebAuthNFreePlatformCredentialList"))?;
            Some((std::mem::transmute::<_, GetFn>(get), std::mem::transmute::<_, FreeFn>(free)))
        }
    }
    pub fn available() -> bool {
        fns().is_some()
    }
    fn wide(p: *const u16) -> String {
        if p.is_null() {
            return String::new();
        }
        unsafe { PCWSTR(p).to_string().unwrap_or_default() }
    }
    pub fn list(rp: &str, private: bool) -> Option<Vec<Passkey>> {
        let (get, free) = fns()?;
        let rp_w: Vec<u16> = rp.encode_utf16().chain(Some(0)).collect();
        let opts = Opts { version: 1, rp_id: rp_w.as_ptr(), private: private as i32 };
        let mut out: *mut List = std::ptr::null_mut();
        let hr = unsafe { get(&opts, &mut out) };
        if hr < 0 || out.is_null() {
            // "nothing found" is an error code too: an empty list
            return Some(vec![]);
        }
        let mut v = vec![];
        unsafe {
            let l = &*out;
            for i in 0..l.count as usize {
                let d = *l.items.add(i);
                if d.is_null() {
                    continue;
                }
                let d = &*d;
                let id = std::slice::from_raw_parts(d.pb_id, d.cb_id as usize);
                let (user, display) = if d.user.is_null() { (String::new(), String::new()) } else { (wide((*d.user).name), wide((*d.user).display)) };
                v.push(Passkey { id: base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(id), user, display });
            }
            free(out);
        }
        Some(v)
    }
}

#[cfg(not(windows))]
mod imp {
    use super::Passkey;
    pub fn available() -> bool {
        false
    }
    pub fn list(_rp: &str, _private: bool) -> Option<Vec<Passkey>> {
        None
    }
}

pub use imp::{available, list};

/// a passkey id coming back from our page (base64url, nothing else)
pub fn valid_id(id: &str) -> bool {
    id.len() < 1400 && base64::engine::general_purpose::URL_SAFE_NO_PAD.decode(id).is_ok()
}

/// in the page: a site's "passkey suggestions under the field" request (conditional mediation) is held here
/// instead of going to edge. eywa shows the list; the chosen one goes to windows hello as a normal request
pub const PAGE_JS: &str = r#"(function(){
if(window.top!==window||window.__eywaPk)return;
var W=window.chrome&&window.chrome.webview;var C=navigator.credentials;if(!W||!C||!window.PublicKeyCredential)return;
var G=C.get.bind(C);var pending=null;
function send(o){o.__eywa='pk';try{W.postMessage(JSON.stringify(o))}catch(e){}}
function rp(o){return (o.publicKey&&o.publicKey.rpId)||location.hostname}
C.get=function(o){
 if(o&&o.mediation==='conditional'&&o.publicKey){
  return new Promise(function(res,rej){pending={o:o,res:res,rej:rej};
   if(o.signal)o.signal.addEventListener('abort',function(){if(pending&&pending.o===o){pending=null;rej(new DOMException('The operation was aborted.','AbortError'))}});
   send({t:'ready',rp:rp(o)})})}
 return G(o)};
function buf(s){s=s.replace(/-/g,'+').replace(/_/g,'/');while(s.length%4)s+='=';var b=atob(s),a=new Uint8Array(b.length);for(var i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a.buffer}
document.addEventListener('focusin',function(e){var el=e.target;if(!pending||!el||el.tagName!=='INPUT')return;
 var ac=(el.getAttribute('autocomplete')||'').toLowerCase();var t=(el.type||'').toLowerCase();
 if(ac.indexOf('webauthn')<0&&t!=='password'&&t!=='email'&&ac.indexOf('username')<0)return;
 var r=el.getBoundingClientRect();send({t:'focus',rp:rp(pending.o),x:r.left,y:r.bottom,w:r.width})},true);
document.addEventListener('focusout',function(){if(pending)send({t:'blur'})},true);
window.__eywaPk=function(id){if(!pending)return;var p=pending;pending=null;
 var pk=Object.assign({},p.o.publicKey,{allowCredentials:[{type:'public-key',id:buf(id)}]});G({publicKey:pk}).then(p.res,p.rej)};
// no list from windows (older windows): edge's own box after all
window.__eywaPkNative=function(){if(!pending)return;var p=pending;pending=null;G(p.o).then(p.res,p.rej)};
})();"#;
