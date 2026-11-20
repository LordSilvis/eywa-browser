//! eywa accounts: sign the browser in with an eywa.lol account, or an account made only for the browser.
//! signed in, bookmarks and settings sync with every other eywa signed in to the same account
//! (the same encrypted sync as the code words, its key comes from the account).
//! account.json keeps the login token and what to show (name, email, picture)
use crate::store::Store;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, time::Duration};

const API: &str = "https://eywa.lol/api/browser/account";
pub const CONNECT: &str = "https://eywa.lol/browser/connect";

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct Account {
    pub token: String,
    /// "eywa" = an eywa.lol account, "browser" = one only for the browser
    pub kind: String,
    pub name: String,
    pub email: String,
    pub username: Option<String>,
    pub avatar: Option<String>,
    /// eywa accounts: two-step login on, has a password, signs in with google / discord
    pub two_factor: bool,
    pub password: bool,
    pub google: bool,
    pub discord: bool,
}

impl Account {
    /// what the pages get (never the token)
    pub fn public(&self) -> Value {
        json!({ "kind": self.kind, "name": self.name, "email": self.email, "username": self.username, "avatar": self.avatar, "twoFactor": self.two_factor, "password": self.password, "google": self.google, "discord": self.discord })
    }
}

fn path(store: &Store) -> std::path::PathBuf {
    store.dir.join("account.json")
}
pub fn load(store: &Store) -> Option<Account> {
    fs::read(path(store)).ok().and_then(|b| serde_json::from_slice::<Account>(&b).ok()).filter(|a| !a.token.is_empty())
}
fn save(store: &Store, a: &Account) {
    let _ = fs::write(path(store), serde_json::to_vec_pretty(a).unwrap_or_default());
}
pub fn forget(store: &Store) {
    let _ = fs::remove_file(path(store));
}

fn client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder().timeout(Duration::from_secs(25)).user_agent(concat!("eywa-browser/", env!("CARGO_PKG_VERSION"))).build().map_err(|e| e.to_string())
}

fn device() -> String {
    let os = match std::env::consts::OS {
        "windows" => "Windows",
        "linux" => "Linux",
        "macos" => "macOS",
        o => o,
    };
    format!("Eywa on {os}")
}

/// the account from the server's answer ({ token?, account: {kind,name,email,username,avatar,sync} }) → saved, + its sync key
fn take(store: &Store, token: String, acc: &Value) -> Result<(Account, String), String> {
    let a = Account {
        token,
        kind: acc["kind"].as_str().unwrap_or("browser").to_string(),
        name: acc["name"].as_str().unwrap_or("").to_string(),
        email: acc["email"].as_str().unwrap_or("").to_string(),
        username: acc["username"].as_str().map(String::from),
        avatar: acc["avatar"].as_str().filter(|u| u.starts_with("https://")).map(String::from),
        two_factor: acc["twoFactor"].as_bool().unwrap_or(false),
        password: acc["password"].as_bool().unwrap_or(true),
        google: acc["google"].as_bool().unwrap_or(false),
        discord: acc["discord"].as_bool().unwrap_or(false),
    };
    let sync = acc["sync"].as_str().filter(|s| s.len() == 64 && s.chars().all(|c| c.is_ascii_hexdigit())).ok_or("eywa.lol sent no sync key")?.to_string();
    save(store, &a);
    Ok((a, sync))
}

async fn error_of(r: reqwest::Response) -> (String, bool) {
    let status = r.status().as_u16();
    let v: Value = r.json().await.unwrap_or(Value::Null);
    let msg = v["error"].as_str().map(String::from).unwrap_or_else(|| match status {
        429 => "Too many tries. Wait a few minutes.".into(),
        // the site doesn't know these addresses yet: the update with eywa accounts isn't live
        404 | 405 => "Eywa accounts aren't live on eywa.lol yet.".into(),
        _ => format!("eywa.lol answered {status}"),
    });
    (msg, v["link"].as_bool().unwrap_or(false))
}

pub async fn signup(store: &Store, name: &str, email: &str, password: &str) -> Result<(Account, String), String> {
    let r = client()?.post(format!("{API}/signup")).json(&json!({ "name": name, "email": email, "password": password, "device": device() })).send().await.map_err(|e| format!("eywa.lol didn't answer ({e})"))?;
    if !r.status().is_success() {
        return Err(error_of(r).await.0);
    }
    let v: Value = r.json().await.map_err(|e| e.to_string())?;
    take(store, v["token"].as_str().unwrap_or("").to_string(), &v["account"])
}

pub enum Login {
    Done(Account, String),
    /// the password was right, now the app code (ticket for the second step)
    TwoFactor(String),
}

/// Err((message, use "continue with eywa.lol" instead))
pub async fn login(store: &Store, identifier: &str, password: &str) -> Result<Login, (String, bool)> {
    let r = client().map_err(|e| (e, false))?.post(format!("{API}/login")).json(&json!({ "identifier": identifier, "password": password, "device": device() })).send().await.map_err(|e| (format!("eywa.lol didn't answer ({e})"), false))?;
    if !r.status().is_success() {
        return Err(error_of(r).await);
    }
    let v: Value = r.json().await.map_err(|e| (e.to_string(), false))?;
    if v["twoFactor"].as_bool() == Some(true) {
        return Ok(Login::TwoFactor(v["ticket"].as_str().unwrap_or("").to_string()));
    }
    let (a, s) = take(store, v["token"].as_str().unwrap_or("").to_string(), &v["account"]).map_err(|e| (e, false))?;
    Ok(Login::Done(a, s))
}

/// the second step: the code from the authenticator app (or a recovery code)
pub async fn login_2fa(store: &Store, ticket: &str, code: &str) -> Result<(Account, String), String> {
    let r = client()?.post(format!("{API}/login/2fa")).json(&json!({ "ticket": ticket, "code": code, "device": device() })).send().await.map_err(|e| format!("eywa.lol didn't answer ({e})"))?;
    if !r.status().is_success() {
        return Err(error_of(r).await.0);
    }
    let v: Value = r.json().await.map_err(|e| e.to_string())?;
    take(store, v["token"].as_str().unwrap_or("").to_string(), &v["account"])
}

/// two-step login settings (setup / enable / disable), answered as eywa.lol sends it
pub async fn two_factor(store: &Store, action: &str, code: &str) -> Result<Value, String> {
    let a = load(store).ok_or("You're signed out.")?;
    let r = client()?.post(format!("{API}/2fa")).bearer_auth(&a.token).json(&json!({ "action": action, "code": code })).send().await.map_err(|e| format!("eywa.lol didn't answer ({e})"))?;
    if !r.status().is_success() {
        return Err(error_of(r).await.0);
    }
    r.json().await.map_err(|e| e.to_string())
}

/// where the tab goes for "continue with …": eywa.lol's own page, or straight to google / discord
pub fn link_url(provider: Option<&str>, code: &str) -> String {
    match provider {
        Some(p @ ("google" | "discord")) => format!("{API}/oauth/{p}?code={code}"),
        _ => format!("{CONNECT}?code={code}"),
    }
}

/// a code to confirm on eywa.lol: (code, secret to ask with)
pub async fn link_start() -> Result<(String, String), String> {
    let r = client()?.post(format!("{API}/link")).json(&json!({ "device": device() })).send().await.map_err(|e| format!("eywa.lol didn't answer ({e})"))?;
    if !r.status().is_success() {
        return Err(error_of(r).await.0);
    }
    let v: Value = r.json().await.map_err(|e| e.to_string())?;
    Ok((v["code"].as_str().unwrap_or("").to_string(), v["secret"].as_str().unwrap_or("").to_string()))
}

pub enum Poll {
    Waiting,
    Done(Account, String),
    Gone,
}
pub async fn link_poll(store: &Store, secret: &str) -> Result<Poll, String> {
    let r = client()?.get(format!("{API}/link?s={secret}")).send().await.map_err(|e| e.to_string())?;
    match r.status().as_u16() {
        202 => Ok(Poll::Waiting),
        200 => {
            let v: Value = r.json().await.map_err(|e| e.to_string())?;
            let (a, s) = take(store, v["token"].as_str().unwrap_or("").to_string(), &v["account"])?;
            Ok(Poll::Done(a, s))
        }
        410 => Ok(Poll::Gone),
        s => Err(format!("eywa.lol answered {s}")),
    }
}

/// what refresh found out
pub enum Fresh {
    Ok(Account, String),
    /// eywa.lol says this login isn't valid anymore, and why (only then eywa signs out)
    SignedOut(&'static str),
}

/// the newest name / picture. an Err (offline, eywa.lol busy, a 401 without a reason) changes nothing:
/// only a clear "this login is gone" from eywa.lol signs the browser out
pub async fn refresh(store: &Store) -> Result<Option<Fresh>, String> {
    let Some(cur) = load(store) else { return Ok(None) };
    let r = client()?.get(format!("{API}/me")).bearer_auth(&cur.token).send().await.map_err(|e| e.to_string())?;
    match r.status().as_u16() {
        401 => {
            let v: Value = r.json().await.unwrap_or(Value::Null);
            let note = match v["reason"].as_str() {
                Some("password") => "Your eywa.lol password changed, so Eywa signed out. Sign in again to keep syncing.",
                Some("suspended") => "This account was suspended, so Eywa signed out.",
                Some("deleted") => "This account doesn't exist anymore, so Eywa signed out.",
                Some("unknown") => "You were signed out (from another device or on eywa.lol). Sign in again to keep syncing.",
                _ => return Err("eywa.lol couldn't check the login".into()),
            };
            Ok(Some(Fresh::SignedOut(note)))
        }
        200 => {
            let v: Value = r.json().await.map_err(|e| e.to_string())?;
            take(store, cur.token, &v).map(|(a, s)| Some(Fresh::Ok(a, s)))
        }
        s => Err(format!("eywa.lol answered {s}")),
    }
}

pub async fn logout(store: &Store) {
    if let Some(a) = load(store) {
        if let Ok(c) = client() {
            let _ = c.post(format!("{API}/logout")).bearer_auth(&a.token).send().await;
        }
    }
    forget(store);
}
