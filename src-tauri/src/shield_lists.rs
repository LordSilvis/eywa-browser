// the filter lists of eywa's shields, shared by eywa (src-tauri/src/shields.rs) and eywa chromium
// (electron/native, through include!), so both browsers block the same things. one place to change them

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
