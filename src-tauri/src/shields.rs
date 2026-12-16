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
    // ublock moves newer rules into yearly files (youtube's live there)
    ("uBlock filters 2025", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters-2025.txt"),
    ("uBlock filters 2026", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/filters-2026.txt"),
    ("Peter Lowe", "https://pgl.yoyo.org/adservers/serverlist.php?hostformat=adblockplus&showintro=0&mimetype=plaintext"),
    ("Brave unbreak", "https://raw.githubusercontent.com/brave/adblock-lists/master/brave-unbreak.txt"),
];
/// more of what brave and ublock have on the "aggressive" level
const AGGRESSIVE_LISTS: &[(&str, &str)] = &[
    ("AdGuard Base", "https://filters.adtidy.org/extension/ublock/filters/2_without_easylist.txt"),
    ("AdGuard Tracking Protection", "https://filters.adtidy.org/extension/ublock/filters/3.txt"),
    ("AdGuard URL Tracking", "https://filters.adtidy.org/extension/ublock/filters/17.txt"),
    ("uBlock resource abuse", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/resource-abuse.txt"),
    ("Online Malicious URL Blocklist", "https://malware-filter.gitlab.io/malware-filter/urlhaus-filter-ag-online.txt"),
    ("Phishing URL Blocklist", "https://malware-filter.gitlab.io/malware-filter/phishing-filter-ag.txt"),
];
/// share buttons and embeds that follow you from site to site
const SOCIAL_LISTS: &[(&str, &str)] = &[("Fanboy Social", "https://easylist.to/easylist/fanboy-social.txt")];
/// "open in app", newsletter boxes, chat bubbles, notification asks
const ANNOYANCE_LISTS: &[(&str, &str)] = &[
    ("uBlock annoyances", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/annoyances-others.txt"),
    ("Fanboy Annoyances", "https://secure.fanboy.co.nz/fanboy-annoyance.txt"),
];
/// which extra lists are in (from the settings). the engine cache is per combination
#[derive(Clone, Copy, Default, PartialEq)]
pub struct Lists {
    pub cookies: bool,
    pub aggressive: bool,
    pub social: bool,
    pub annoyances: bool,
}
impl Lists {
    pub fn of(s: &crate::store::Settings) -> Self {
        Lists { cookies: s.block_cookie_banners, aggressive: s.shields_level == "aggressive", social: s.block_social, annoyances: s.block_annoyances }
    }
    fn key(&self) -> String {
        [(self.cookies, 'c'), (self.aggressive, 'a'), (self.social, 's'), (self.annoyances, 'n')].iter().filter(|(on, _)| *on).map(|(_, c)| *c).collect()
    }
}
/// against "we use cookies" popups (on when "block cookie banners" is on)
const COOKIE_LISTS: &[(&str, &str)] = &[
    ("EasyList Cookie", "https://secure.fanboy.co.nz/fanboy-cookiemonster.txt"),
    ("uBlock cookie notices", "https://raw.githubusercontent.com/uBlockOrigin/uAssets/master/filters/annoyances-cookies.txt"),
];
/// brave's scriptlets (small scripts that remove ads that can't be blocked by url, e.g. on video sites)
const RESOURCES: &str = "https://raw.githubusercontent.com/brave/adblock-resources/master/dist/resources.json";
/// eywa's own few rules on top: ad servers of video / music sites, and youtube's ad fields emptied before the
/// player reads them (brave's scriptlets, in the syntax adblock-rust understands)
const EYWA_RULES: &str = r#"
||pubads.g.doubleclick.net^
||googleads.g.doubleclick.net^
||securepubads.g.doubleclick.net^
||imasdk.googleapis.com/js/sdkloader/ima3.js$domain=~youtube.com
||youtube.com/api/stats/ads^
||youtube.com/pagead/
||youtube.com/get_midroll_
||spclient.wg.spotify.com/ads/
||spclient.wg.spotify.com/ad-logic/
youtube.com##+js(set-constant, ytInitialPlayerResponse.playerAds, undefined)
youtube.com##+js(set-constant, ytInitialPlayerResponse.adPlacements, undefined)
youtube.com##+js(set-constant, ytInitialPlayerResponse.adSlots, undefined)
youtube.com##+js(json-prune, playerResponse.adPlacements playerResponse.playerAds playerResponse.adSlots adPlacements playerAds adSlots)
youtube.com###player-ads
youtube.com##ytd-ad-slot-renderer
youtube.com##ytd-in-feed-ad-layout-renderer
youtube.com##ytd-banner-promo-renderer
youtube.com##ytd-promoted-sparkles-web-renderer
youtube.com##.ytd-merch-shelf-renderer
"#;

/// sites whose scriptlets must run before the page's own scripts (they read their ad settings right away).
/// these get their scriptlets at document start instead of after loading
const EARLY_SITES: &[&str] = &["youtube.com", "youtube-nocookie.com", "open.spotify.com", "twitch.tv", "reddit.com", "x.com", "twitter.com", "facebook.com", "instagram.com", "tiktok.com", "dailymotion.com", "vimeo.com", "soundcloud.com", "kick.com"];

/// youtube: if an ad still gets through, skip it (jump to its end, press "skip") and hide the overlays
const YT_SKIP: &str = r#"(function(){if(!/(^|\.)youtube\.com$/.test(location.hostname))return;var t=function(){try{var p=document.querySelector('#movie_player');if(p&&(p.classList.contains('ad-showing')||p.classList.contains('ad-interrupting'))){var v=p.querySelector('video');if(v&&isFinite(v.duration)&&v.duration>0){v.muted=true;v.currentTime=v.duration}var b=document.querySelector('.ytp-ad-skip-button,.ytp-ad-skip-button-modern,.ytp-skip-ad-button,button[class*="skip"]');if(b)b.click()}}catch(e){}};setInterval(t,300);document.addEventListener('DOMContentLoaded',t)})();"#;

/// the start-of-page script: the scriptlets of EARLY_SITES (each only runs on its own site) + the youtube skipper.
/// built once per engine (computing scriptlets is a bit of work)
static EARLY: Lazy<RwLock<Option<(usize, String)>>> = Lazy::new(|| RwLock::new(None));
pub fn early_script<'a>(off: impl IntoIterator<Item = &'a String>) -> Option<String> {
    let e = engine()?;
    let key = Arc::as_ptr(&e) as usize;
    let cached = EARLY.read().as_ref().filter(|(k, _)| *k == key).map(|(_, s)| s.clone());
    let body = match cached {
        Some(b) => b,
        None => {
            // plain code per site (no eval: youtube's trusted types would refuse that)
            let mut b = String::new();
            for site in EARLY_SITES {
                let r = e.url_cosmetic_resources(&format!("https://{site}/"));
                if !r.injected_script.is_empty() {
                    let k = serde_json::to_string(site).unwrap_or_default();
                    b.push_str(&format!("if(h==={k}||h.endsWith('.'+{k})){{try{{(function(){{\n{}\n}})()}}catch(e){{}}}}\n", r.injected_script));
                }
            }
            *EARLY.write() = Some((key, b.clone()));
            b
        }
    };
    let off = serde_json::to_string(&off.into_iter().collect::<Vec<_>>()).unwrap_or_else(|_| "[]".into());
    Some(format!(
        "(function(){{if(window.__eywaEarly)return;window.__eywaEarly=1;var h=location.hostname.replace(/^www\\./,'');var off={off};if(off.some(function(s){{return h===s||h.endsWith('.'+s)}}))return;{body}{YT_SKIP}}})();"
    ))
}

const MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);

pub static ENGINE: Lazy<RwLock<Option<Arc<Engine>>>> = Lazy::new(|| RwLock::new(None));
/// how many filters are in the engine right now (for the settings page)
pub static INFO: Lazy<RwLock<(usize, u64)>> = Lazy::new(|| RwLock::new((0, 0)));

fn cache_file(dir: &Path, l: Lists) -> PathBuf {
    // the name changes when the lists change (new lists / eywa's own rules): a fresh download then
    dir.join("shields").join(format!("engine-4-{}.dat", l.key()))
}

/// load the cached engine right away, then refresh the lists in the background when they're old
pub fn start(dir: PathBuf, lists: Lists) {
    std::thread::spawn(move || {
        let cache = cache_file(&dir, lists);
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
            if let Err(e) = refresh(&dir, lists).await {
                eprintln!("shields: list update failed: {e}");
            }
        });
    });
}

/// download every list (a failed one is skipped, the old cache stays if all fail), build + cache the engine
pub async fn refresh(dir: &Path, lists: Lists) -> Result<(), String> {
    let client = reqwest::Client::builder().timeout(Duration::from_secs(40)).user_agent("eywa-browser").build().map_err(|e| e.to_string())?;
    let mut set = FilterSet::new(false);
    let mut count = 0usize;
    let pick = |on: bool, l: &'static [(&'static str, &'static str)]| if on { l } else { &[][..] };
    let all = LISTS.iter().chain(pick(lists.cookies, COOKIE_LISTS)).chain(pick(lists.aggressive, AGGRESSIVE_LISTS)).chain(pick(lists.social, SOCIAL_LISTS)).chain(pick(lists.annoyances, ANNOYANCE_LISTS));
    for (name, url) in all {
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
    set.add_filter_list(EYWA_RULES.to_string(), Default::default());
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
    // only the newest combination is kept (old ones are big)
    if let Ok(rd) = fs::read_dir(dir.join("shields")) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if n.starts_with("engine-") && n.ends_with(".dat") {
                let _ = fs::remove_file(e.path());
            }
        }
    }
    let _ = fs::write(cache_file(dir, lists), engine.serialize());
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
