//! news cards on the new tab: plain rss / atom feeds you pick, read on this pc. no news service in between
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use regex::Regex;
use serde::Serialize;
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

#[derive(Clone, Serialize)]
pub struct Item {
    pub title: String,
    pub link: String,
    pub image: Option<String>,
    pub source: String,
    pub at: Option<String>,
}

static CACHE: Lazy<Mutex<HashMap<String, (Instant, Vec<Item>)>>> = Lazy::new(|| Mutex::new(HashMap::new()));

fn re(p: &str) -> Regex {
    Regex::new(p).unwrap()
}
static ITEM: Lazy<Regex> = Lazy::new(|| re(r"(?is)<(item|entry)\b.*?</(item|entry)>"));
static TITLE: Lazy<Regex> = Lazy::new(|| re(r"(?is)<title\b[^>]*>(.*?)</title>"));
static LINK_TEXT: Lazy<Regex> = Lazy::new(|| re(r"(?is)<link\b[^>]*>([^<]+)</link>"));
static LINK_HREF: Lazy<Regex> = Lazy::new(|| re(r#"(?is)<link\b[^>]*?href="([^"]+)"[^>]*?/?>"#));
static IMAGES: Lazy<[Regex; 4]> = Lazy::new(|| {
    [
        re(r#"(?is)<media:(?:thumbnail|content)\b[^>]*?url="([^"]+)""#),
        re(r#"(?is)<enclosure\b[^>]*?url="([^"]+)"[^>]*?type="image"#),
        re(r#"(?is)<enclosure\b[^>]*?type="image[^"]*"[^>]*?url="([^"]+)""#),
        re(r#"(?is)<img\b[^>]*?src=(?:"|&quot;)([^"&]+)"#),
    ]
});
static DATE: Lazy<Regex> = Lazy::new(|| re(r"(?is)<(pubDate|published|updated|dc:date)>(.*?)</(pubDate|published|updated|dc:date)>"));
static TAGS: Lazy<Regex> = Lazy::new(|| re(r"(?s)<[^>]+>"));

/// the text inside a tag: no cdata, no html, entities turned back
fn text(s: &str) -> String {
    let s = s.trim();
    let s = s.strip_prefix("<![CDATA[").and_then(|x| x.strip_suffix("]]>")).unwrap_or(s);
    let s = TAGS.replace_all(s, "");
    s.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&apos;", "'").replace("&#8217;", "’").replace("&#8220;", "“").replace("&#8221;", "”").replace("&nbsp;", " ").trim().to_string()
}

pub fn parse(xml: &str, fallback_source: &str) -> Vec<Item> {
    // the channel's own name: the first <title> before any item
    let head = ITEM.find(xml).map(|m| &xml[..m.start()]).unwrap_or(xml);
    let source = TITLE.captures(head).map(|c| text(&c[1])).filter(|s| !s.is_empty()).unwrap_or_else(|| fallback_source.to_string());
    let source: String = source.split([':', '|', '-']).next().unwrap_or(&source).trim().chars().take(40).collect();
    ITEM.find_iter(xml)
        .filter_map(|m| {
            let it = m.as_str();
            let title = TITLE.captures(it).map(|c| text(&c[1]))?;
            let link = LINK_TEXT.captures(it).map(|c| text(&c[1])).filter(|l| l.starts_with("http")).or_else(|| LINK_HREF.captures(it).map(|c| c[1].replace("&amp;", "&")))?;
            if title.is_empty() || !link.starts_with("http") {
                return None;
            }
            let image = IMAGES.iter().find_map(|r| r.captures(it).map(|c| c[1].replace("&amp;", "&"))).filter(|u| u.starts_with("https://"));
            let at = DATE.captures(it).map(|c| text(&c[2]));
            Some(Item { title, link, image, source: source.clone(), at })
        })
        .take(12)
        .collect()
}

async fn one(c: &reqwest::Client, url: &str) -> Vec<Item> {
    if let Some((t, v)) = CACHE.lock().get(url) {
        if t.elapsed() < Duration::from_secs(30 * 60) {
            return v.clone();
        }
    }
    let host = url::Url::parse(url).ok().and_then(|u| u.host_str().map(|h| h.trim_start_matches("www.").to_string())).unwrap_or_default();
    let Ok(r) = c.get(url).send().await else { return vec![] };
    let Ok(body) = r.text().await else { return vec![] };
    let items = parse(&body, &host);
    CACHE.lock().insert(url.to_string(), (Instant::now(), items.clone()));
    items
}

/// the newest from every feed, taking turns so one feed doesn't fill the page
pub async fn fetch(feeds: &[String]) -> Vec<Item> {
    let Ok(c) = reqwest::Client::builder().timeout(Duration::from_secs(12)).user_agent("eywa-browser").build() else { return vec![] };
    let mut lists = vec![];
    for f in feeds.iter().filter(|f| f.starts_with("https://") || f.starts_with("http://")).take(8) {
        lists.push(one(&c, f).await);
    }
    let mut out = vec![];
    for i in 0..12 {
        for l in &lists {
            if let Some(it) = l.get(i) {
                out.push(it.clone());
            }
        }
    }
    out.truncate(24);
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn rss_and_atom() {
        let rss = r#"<rss><channel><title>Example News</title><item><title><![CDATA[Big &amp; thing]]></title><link>https://example.com/a</link><media:thumbnail url="https://example.com/a.jpg"/><pubDate>Wed, 18 Nov 2026 10:00:00 GMT</pubDate></item></channel></rss>"#;
        let v = parse(rss, "x");
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].title, "Big & thing");
        assert_eq!(v[0].image.as_deref(), Some("https://example.com/a.jpg"));
        assert_eq!(v[0].source, "Example News");
        let atom = r#"<feed><title>Blog</title><entry><title>Post</title><link href="https://blog.example/p"/></entry></feed>"#;
        let v = parse(atom, "x");
        assert_eq!(v[0].link, "https://blog.example/p");
    }
}
