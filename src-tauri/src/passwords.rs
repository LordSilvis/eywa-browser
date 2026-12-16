//! eywa's own password manager (instead of edge's "save password?" box and its fill-in list).
//! logins live in passwords.json next to the settings, every password encrypted (xchacha20-poly1305).
//! the key is in passwords.key, itself locked to your windows account (dpapi), so a copied file is useless
//! on another account or pc. nothing here ever leaves this pc, not even with sync
use crate::store::Store;
use base64::Engine as _;
use chacha20poly1305::{aead::Aead, KeyInit, XChaCha20Poly1305, XNonce};
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    fs,
    path::PathBuf,
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Serialize, Deserialize)]
pub struct Login {
    pub id: u64,
    /// example.com (no www.)
    pub site: String,
    /// where it was saved (for the list)
    pub url: String,
    pub user: String,
    /// encrypted, base64 (nonce + text)
    pub secret: String,
    pub created: u64,
    pub used: u64,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(default)]
struct File {
    logins: Vec<Login>,
    /// sites you said "never" for
    never: Vec<String>,
    next: u64,
}

pub struct Vault {
    path: PathBuf,
    key_path: PathBuf,
    data: Mutex<Option<File>>,
}

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[cfg(windows)]
fn lock(plain: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptProtectData, CRYPT_INTEGER_BLOB};
    unsafe {
        let input = CRYPT_INTEGER_BLOB { cbData: plain.len() as u32, pbData: plain.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB::default();
        CryptProtectData(&input, windows::core::w!("eywa passwords"), None, None, None, 0, &mut out).ok()?;
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData as *mut _)));
        Some(v)
    }
}
#[cfg(windows)]
fn unlock(locked: &[u8]) -> Option<Vec<u8>> {
    use windows::Win32::Foundation::{LocalFree, HLOCAL};
    use windows::Win32::Security::Cryptography::{CryptUnprotectData, CRYPT_INTEGER_BLOB};
    unsafe {
        let input = CRYPT_INTEGER_BLOB { cbData: locked.len() as u32, pbData: locked.as_ptr() as *mut u8 };
        let mut out = CRYPT_INTEGER_BLOB::default();
        CryptUnprotectData(&input, None, None, None, None, 0, &mut out).ok()?;
        let v = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(out.pbData as *mut _)));
        Some(v)
    }
}
// linux: the key file is only readable by you (there's no dpapi)
#[cfg(not(windows))]
fn lock(plain: &[u8]) -> Option<Vec<u8>> {
    Some(plain.to_vec())
}
#[cfg(not(windows))]
fn unlock(locked: &[u8]) -> Option<Vec<u8>> {
    Some(locked.to_vec())
}

impl Vault {
    pub fn new(store: &Store) -> Self {
        Vault { path: store.dir.join("passwords.json"), key_path: store.dir.join("passwords.key"), data: Mutex::new(None) }
    }

    fn key(&self) -> Result<[u8; 32], String> {
        if let Ok(b) = fs::read(&self.key_path) {
            let k = unlock(&b).ok_or("Eywa couldn't open your passwords (another Windows account?)")?;
            return k.try_into().map_err(|_| "the password key is broken".to_string());
        }
        let mut k = [0u8; 32];
        getrandom::getrandom(&mut k).map_err(|e| e.to_string())?;
        let locked = lock(&k).ok_or("Windows didn't lock the password key")?;
        fs::write(&self.key_path, locked).map_err(|e| e.to_string())?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&self.key_path, fs::Permissions::from_mode(0o600));
        }
        Ok(k)
    }

    fn with<T>(&self, f: impl FnOnce(&mut File) -> T) -> T {
        let mut g = self.data.lock();
        if g.is_none() {
            *g = Some(fs::read(&self.path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default());
        }
        f(g.get_or_insert_with(File::default))
    }
    fn save(&self) {
        let g = self.data.lock();
        if let Some(d) = g.as_ref() {
            let _ = fs::write(&self.path, serde_json::to_vec_pretty(d).unwrap_or_default());
        }
    }

    fn seal(&self, pass: &str) -> Result<String, String> {
        let k = self.key()?;
        let mut nonce = [0u8; 24];
        getrandom::getrandom(&mut nonce).map_err(|e| e.to_string())?;
        let ct = XChaCha20Poly1305::new((&k).into()).encrypt(XNonce::from_slice(&nonce), pass.as_bytes()).map_err(|_| "couldn't lock the password".to_string())?;
        let mut out = nonce.to_vec();
        out.extend(ct);
        Ok(base64::engine::general_purpose::STANDARD.encode(out))
    }
    fn open(&self, secret: &str) -> Result<String, String> {
        let k = self.key()?;
        let raw = base64::engine::general_purpose::STANDARD.decode(secret).map_err(|e| e.to_string())?;
        if raw.len() < 25 {
            return Err("broken entry".into());
        }
        let p = XChaCha20Poly1305::new((&k).into()).decrypt(XNonce::from_slice(&raw[..24]), &raw[24..]).map_err(|_| "couldn't open the password".to_string())?;
        String::from_utf8(p).map_err(|e| e.to_string())
    }

    /// the logins of a site (user names only)
    pub fn for_site(&self, site: &str) -> Vec<(u64, String)> {
        self.with(|d| {
            let mut v: Vec<&Login> = d.logins.iter().filter(|l| l.site == site).collect();
            v.sort_by(|a, b| b.used.cmp(&a.used));
            v.into_iter().map(|l| (l.id, l.user.clone())).collect()
        })
    }
    pub fn is_never(&self, site: &str) -> bool {
        self.with(|d| d.never.iter().any(|s| s == site))
    }

    /// what a sign-in on a site means: None = known already, Some(false) = new, Some(true) = new password for a known user
    pub fn check(&self, site: &str, user: &str, pass: &str) -> Option<bool> {
        let same = self.with(|d| d.logins.iter().filter(|l| l.site == site && l.user == user).map(|l| l.secret.clone()).collect::<Vec<_>>());
        if same.is_empty() {
            return Some(false);
        }
        if same.iter().any(|s| self.open(s).ok().as_deref() == Some(pass)) {
            return None;
        }
        Some(true)
    }

    pub fn save_login(&self, site: &str, url: &str, user: &str, pass: &str) -> Result<(), String> {
        let secret = self.seal(pass)?;
        self.with(|d| {
            let t = now();
            if let Some(l) = d.logins.iter_mut().find(|l| l.site == site && l.user == user) {
                l.secret = secret;
                l.used = t;
            } else {
                d.next += 1;
                let id = d.next;
                d.logins.push(Login { id, site: site.into(), url: url.chars().take(500).collect(), user: user.chars().take(200).collect(), secret, created: t, used: t });
            }
            d.never.retain(|s| s != site);
        });
        self.save();
        Ok(())
    }

    pub fn never(&self, site: &str) {
        self.with(|d| {
            if !d.never.iter().any(|s| s == site) {
                d.never.push(site.into());
            }
        });
        self.save();
    }

    /// (site, user, password) of one login, and it counts as used now
    pub fn take(&self, id: u64) -> Result<(String, String, String), String> {
        let l = self.with(|d| {
            let l = d.logins.iter_mut().find(|l| l.id == id)?;
            l.used = now();
            Some(l.clone())
        });
        let l = l.ok_or("that login is gone")?;
        self.save();
        Ok((l.site.clone(), l.user.clone(), self.open(&l.secret)?))
    }

    pub fn list(&self) -> Value {
        self.with(|d| {
            let mut v = d.logins.clone();
            v.sort_by(|a, b| a.site.cmp(&b.site).then(a.user.cmp(&b.user)));
            json!({
                "logins": v.iter().map(|l| json!({ "id": l.id, "site": l.site, "url": l.url, "user": l.user, "created": l.created, "used": l.used })).collect::<Vec<_>>(),
                "never": d.never,
            })
        })
    }
    pub fn reveal(&self, id: u64) -> Result<String, String> {
        let s = self.with(|d| d.logins.iter().find(|l| l.id == id).map(|l| l.secret.clone())).ok_or("that login is gone")?;
        self.open(&s)
    }
    pub fn edit(&self, id: u64, user: &str, pass: Option<&str>) -> Result<(), String> {
        let secret = match pass {
            Some(p) => Some(self.seal(p)?),
            None => None,
        };
        self.with(|d| {
            if let Some(l) = d.logins.iter_mut().find(|l| l.id == id) {
                l.user = user.chars().take(200).collect();
                if let Some(s) = secret {
                    l.secret = s;
                }
            }
        });
        self.save();
        Ok(())
    }
    pub fn delete(&self, id: u64) {
        self.with(|d| d.logins.retain(|l| l.id != id));
        self.save();
    }
    pub fn unnever(&self, site: &str) {
        self.with(|d| d.never.retain(|s| s != site));
        self.save();
    }
}

/// what every page gets (while saving passwords is on): it reports sign-ins and focus on login fields,
/// and eywa can fill a login in. talks to eywa through the webview's own message channel
pub const PAGE_JS: &str = r#"(function(){
if(window.top!==window||window.__eywaPw)return;window.__eywaPw=1;
var W=window.chrome&&window.chrome.webview;if(!W)return;
function send(o){o.__eywa='pw';try{W.postMessage(JSON.stringify(o))}catch(e){}}
function vis(el){if(!el||el.disabled||el.readOnly)return false;var r=el.getBoundingClientRect();return r.width>0&&r.height>0}
function pws(root){return Array.prototype.filter.call((root||document).querySelectorAll('input[type=password]'),vis)}
function userFor(pw){var root=pw.form||document;var all=Array.prototype.slice.call(root.querySelectorAll('input'));var i=all.indexOf(pw);
 for(var j=i-1;j>=0;j--){var t=(all[j].type||'text').toLowerCase();if((t==='text'||t==='email'||t==='tel'||t==='')&&vis(all[j]))return all[j]}
 return document.querySelector('input[autocomplete~=username],input[type=email]')}
var last=0;
function capture(root){var list=pws(root).filter(function(p){return p.value});if(!list.length)return;
 var now=Date.now();if(now-last<1500)return;last=now;
 var pw=list.length>1?list[list.length-1]:list[0];var u=userFor(list[0]);
 send({t:'save',user:u?u.value:'',pass:pw.value})}
document.addEventListener('submit',function(e){capture(e.target)},true);
document.addEventListener('click',function(e){var b=e.target&&e.target.closest&&e.target.closest('button,input[type=submit],[role=button],a');if(!b)return;
 var f=b.form||(b.closest&&b.closest('form'))||document;if(pws(f).some(function(p){return p.value}))setTimeout(function(){capture(f)},0)},true);
document.addEventListener('keydown',function(e){var t=e.target;if(e.key==='Enter'&&t&&t.tagName==='INPUT'){var f=t.form||document;if(pws(f).some(function(p){return p.value}))capture(f)}},true);
var field=null;
document.addEventListener('focusin',function(e){var el=e.target;if(!el||el.tagName!=='INPUT')return;
 var isPw=el.type==='password';var list=pws(el.form||document);var isUser=!isPw&&list.length&&userFor(list[0])===el;if(!isPw&&!isUser)return;
 field=el;var r=el.getBoundingClientRect();send({t:'focus',x:r.left,y:r.bottom,w:r.width})},true);
document.addEventListener('focusout',function(){send({t:'blur'})},true);
document.addEventListener('input',function(e){if(e.target===field)send({t:'typing'})},true);
function put(el,v){if(!el||v==null)return;var d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');d.set.call(el,v);
 el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}))}
window.__eywaPwFill=function(u,p){var el=field;var root=el?(el.form||document):document;var pw=el&&el.type==='password'?el:pws(root)[0];
 var uf=pw?userFor(pw):(el&&el.type!=='password'?el:null);put(uf,u);put(pw,p);if(pw)pw.focus()};
})();"#;
