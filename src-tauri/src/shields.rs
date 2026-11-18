//! shields: brave's own ad block engine (adblock-rust) with the same public filter lists.
//!
//! - on start the engine is read from a cache file (fast), lists are downloaded again when older than a day
//! - network: every request a tab makes is checked here (windows: from the WebResourceRequested hook in win.rs)
//! - cosmetic: after a page loads we hide the page-specific selectors + the generic ones that match class/id names
//!   on the page, and run brave's scriptlets for that site
use adblock::{lists::FilterSet, request::Request, resources::Resource, Engine};
use once_cell::sync::Lazy;
use parking_lot::RwLock;
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    sync::Arc,
    time::{Duration, SystemTime},
};

/// the lists brave uses by default (easylist, easyprivacy, ublock's lists, peter lowe's, brave's unbreak list).
/// all public, downloaded straight from their authors
const LISTS: &[(&str, &str)] = &[
    ("EasyList", "https://easylist.to/easylist/easylist.txt"),
    ("EasyPrivacy", "https://easylist.to/easylist/easyprivacy.txt"),
    ("uBlock filters", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters.txt"),
    ("uBlock privacy", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/privacy.txt"),
    ("uBlock badware", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/badware.txt"),
    ("uBlock unbreak", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/unbreak.txt"),
    ("uBlock quick fixes", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/quick-fixes.txt"),
    ("Peter Lowe", "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext"),
    ("Brave unbreak", "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-unbreak.txt"),
];
/// against "we use cookies" popups (on when "block cookie banners" is on)
const COOKIE_LISTS: &[(&str, &str)] = &[
    ("EasyList Cookie", "https://secure.fanboy.co.nz/fanboy-cookiemonster.txt"),
    ("uBlock cookie notices", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/annoyances-cookies.txt"),
];
/// brave's scriptlets (small scripts that remove ads that can't be blocked by url, e.g. on video sites)
const RESOURCES: &str = "https://raw.githubusercontent.com/brave/adblock-resources/master/dist/resources.json";
const MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);

pub static ENGINE: Lazy<RwLock<Option<Arc<Engine>>>> = Lazy::new(|| RwLock::new(None));
/// how many filters are in the engine right now (for the settings page)
pub static INFO: Lazy<RwLock<(usize, u64)>> = Lazy::new(|| RwLock::new((0, 0)));

fn cache_file(dir: &Path) -> PathBuf {
    dir.join("shields").join("engine.dat")
}

/// load the cached engine right away, then refresh the lists in the background when they're old
pub fn start(dir: PathBuf, cookies: bool) {
    std::thread::spawn(move || {
        let cache = cache_file(&dir);
        let fresh = fs::metadata(&cache).and_then(|m| m.modified()).map(|t| SystemTime::now().duration_since(t).unwrap_or_default() < MAX_AGE).unwrap_or(false);
        if let Ok(bytes) = fs::read(&cache) {
            let mut e = Engine::default();
            if e.deserialize(&bytes).is_ok() {
                if let Some(list) = fs::read(dir.join("shields").join("resources.json")).ok().and_then(|b| serde_json::from_slice::<Vec<Resource>>(&b).ok()) {
                    e.use_resources(list);
                }
                *ENGINE.write() = Some(Arc::new(e));
            }
        }
        let info_file = dir.join("shields").join("info.json");
        if let Some((n, t)) = fs::read(&info_file).ok().and_then(|b| serde_json::from_slice::<(usize, u64)>(&b).ok()) {
            *INFO.write() = (n, t);
        }
        if fresh && ENGINE.read().is_some() {
            return;
        }
        let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().expect("runtime");
        rt.block_on(async {
            if let Err(e) = refresh(&dir, cookies).await {
                eprintln!("shields: list update failed: {e}");
            }
        });
    });
}

/// download every list (a failed one is skipped, the old cache stays if all fail), build + cache the engine
pub async fn refresh(dir: &Path, cookies: bool) -> Result<(), String> {
    let client = reqwest::Client::builder().timeout(Duration::from_secs(40)).user_agent("eywa-browser").build().map_err(|e| e.to_string())?;
    let mut set = FilterSet::new(false);
    let mut count = 0usize;
    let extra: &[(&str, &str)] = if cookies { COOKIE_LISTS } else { &[] };
    for (name, url) in LISTS.iter().chain(extra.iter()) {
        match client.get(*url).send().await.and_then(|r| r.error_for_status()) {
            Ok(r) => match r.text().await {
                Ok(text) => {
                    count += text.lines().count();
                    set.add_filter_list(text, Default::default());
                }
                Err(e) => eprintln!("shields: {name}: {e}"),
            },
            Err(e) => eprintln!("shields: {name}: {e}"),
        }
    }
    if count == 0 {
        return Err("no list could be downloaded".into());
    }
    let mut engine = Engine::new_with_filter_set(set);
    let _ = fs::create_dir_all(dir.join("shields"));
    if let Ok(r) = client.get(RESOURCES).send().await {
        if let Ok(text) = r.text().await {
            if let Ok(list) = serde_json::from_str::<Vec<Resource>>(&text) {
                engine.use_resources(list);
                // the engine file doesn't carry these, so keep them next to it
                let _ = fs::write(dir.join("shields").join("resources.json"), text);
            }
        }
    }
    let _ = fs::write(cache_file(dir), engine.serialize());
    let now = SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    *INFO.write() = (count, now);
    let _ = fs::write(dir.join("shields").join("info.json"), serde_json::to_vec(&(count, now)).unwrap_or_default());
    *ENGINE.write() = Some(Arc::new(engine));
    Ok(())
}

fn engine() -> Option<Arc<Engine>> {
    // never wait here: this runs for every request on the ui thread. while the engine is being swapped, let it through
    ENGINE.try_read().and_then(|g| g.clone())
}

/// should this request be blocked? `kind` uses adblock's names (script, image, xmlhttprequest, sub_frame …)
pub fn should_block(url: &str, page: &str, kind: &str) -> bool {
    if !url.starts_with("http") || !page.starts_with("http") {
        return false;
    }
    let Some(e) = engine() else { return false };
    match Request::new(url, page, kind, "GET") {
        Ok(req) => e.check_network_request(&req).should_block(),
        Err(_) => false,
    }
}

/// the host of a url without "www." (what shields on/off is remembered by)
pub fn site_of(url: &str) -> Option<String> {
    url::Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string()))
}

/// step 1 of cosmetic filtering, run right after a page loaded: css for the selectors listed for this exact site,
/// plus the site's scriptlets. returns (script to run, exceptions, generichide)
pub fn page_script(url: &str) -> Option<(String, HashSet<String>, bool)> {
    let e = engine()?;
    let r = e.url_cosmetic_resources(url);
    let mut js = String::new();
    if !r.hide_selectors.is_empty() {
        js.push_str(&style_js(&r.hide_selectors.iter().cloned().collect::<Vec<_>>()));
    }
    if !r.injected_script.is_empty() {
        js.push_str("\ntry{(function(){");
        js.push_str(&r.injected_script);
        js.push_str("})()}catch(e){}");
    }
    Some((js, r.exceptions, r.generichide))
}

/// step 2: generic rules ("##.ad-banner") only for class / id names that really are on the page
pub fn generic_css(classes: Vec<String>, ids: Vec<String>, exceptions: &HashSet<String>) -> String {
    let Some(e) = engine() else { return String::new() };
    let sel = e.hidden_class_id_selectors(classes, ids, exceptions);
    if sel.is_empty() {
        String::new()
    } else {
        style_js(&sel)
    }
}

/// a script that adds one <style> hiding these selectors (in chunks, so one bad selector can't break the rest)
fn style_js(selectors: &[String]) -> String {
    let css: Vec<String> = selectors.chunks(200).map(|c| format!("{}{{display:none!important}}", c.join(","))).collect();
    format!(
        "(function(){{var s=document.createElement('style');s.setAttribute('data-eywa-shields','');s.textContent={};(document.head||document.documentElement).appendChild(s);}})();",
        serde_json::to_string(&css.join("\n")).unwrap_or_else(|_| "\"\"".into())
    )
}

/// collects the class and id names on the page (max 3000) as json: {"c":[…],"i":[…]}
pub const COLLECT_JS: &str = r#"(function(){var c=new Set(),i=new Set();var all=document.querySelectorAll('[class],[id]');for(var k=0;k<all.length&&c.size<3000;k++){var el=all[k];if(el.id)i.add(el.id);var cl=el.classList;if(cl)for(var j=0;j<cl.length;j++)c.add(cl[j]);}return JSON.stringify({c:Array.from(c),i:Array.from(i)});})()"#;

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn blocks() {
        let mut set = FilterSet::new(false);
        set.add_filter_list("||ads.example.com^\n@@||ads.example.com/ok.js\nexample.org##.ad-box".to_string(), Default::default());
        *ENGINE.write() = Some(Arc::new(Engine::new_with_filter_set(set)));
        assert!(should_block("https://ads.example.com/x.js", "https://news.site/", "script"));
        assert!(!should_block("https://ads.example.com/ok.js", "https://news.site/", "script"));
        assert!(!should_block("https://cdn.site/app.js", "https://news.site/", "script"));
        assert!(!should_block("https://ads.example.com/x.js", "eywa://newtab", "script"));
        let (js, _, _) = page_script("https://example.org/").unwrap();
        assert!(js.contains(".ad-box"));
        assert_eq!(site_of("https://www.youtube.com/watch?v=1").as_deref(), Some("youtube.com"));
    }
}
