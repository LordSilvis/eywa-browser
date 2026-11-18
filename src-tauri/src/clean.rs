//! tracking bits in links (utm_source, fbclid, gclid …): taken off before a page loads, and off a link you copy.
//! the same idea as brave's query filtering and firefox's "copy clean link"
use url::Url;

/// parameters that only exist to follow you around, on every site
const ANYWHERE: &[&str] = &[
    "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "yclid", "twclid", "ttclid", "li_fat_id", "igshid", "igsh", "mc_eid", "mc_cid", "_hsenc", "_hsmi", "__hssc", "__hstc", "__hsfp", "hsctatracking", "mkt_tok", "oly_anon_id", "oly_enc_id", "vero_id", "vero_conv", "rb_clickid", "s_cid", "ml_subscriber", "ml_subscriber_hash", "wickedid", "epik", "_openstat", "srsltid", "ck_subscriber_id", "ss_email_id", "bbeml", "irclickid", "_kx", "guccounter", "guce_referrer", "guce_referrer_sig",
];

/// only on these sites, where the name means tracking there (on other sites it could be real)
const PER_SITE: &[(&str, &[&str])] = &[
    ("youtube.com", &["si", "pp", "feature"]),
    ("youtu.be", &["si", "feature"]),
    ("open.spotify.com", &["si", "context", "nd"]),
    ("instagram.com", &["igshid", "igsh", "img_index"]),
    ("twitter.com", &["s", "t", "ref_src", "ref_url"]),
    ("x.com", &["s", "t", "ref_src", "ref_url"]),
    ("tiktok.com", &["is_from_webapp", "sender_device", "_r", "_t"]),
    ("amazon.de", &["ref", "ref_", "pd_rd_r", "pd_rd_w", "pd_rd_wg", "pf_rd_p", "pf_rd_r", "pd_rd_i", "content-id", "psc", "smid", "spla", "sprefix", "crid", "dib", "dib_tag", "linkCode"]),
    ("amazon.com", &["ref", "ref_", "pd_rd_r", "pd_rd_w", "pd_rd_wg", "pf_rd_p", "pf_rd_r", "pd_rd_i", "content-id", "psc", "smid", "spla", "sprefix", "crid", "dib", "dib_tag", "linkCode"]),
    ("reddit.com", &["share_id", "utm_name", "rdt"]),
    ("linkedin.com", &["trk", "trackingId", "lipi", "refId"]),
];

fn tracks(host: &str, key: &str) -> bool {
    let k = key.to_ascii_lowercase();
    if k.starts_with("utm_") || ANYWHERE.contains(&k.as_str()) {
        return true;
    }
    let h = host.trim_start_matches("www.").trim_start_matches("m.");
    PER_SITE.iter().any(|(site, keys)| (h == *site || h.ends_with(&format!(".{site}"))) && keys.iter().any(|x| x.eq_ignore_ascii_case(key)))
}

/// the link without its tracking parameters. None when there was nothing to take off
pub fn clean(u: &Url) -> Option<Url> {
    if !matches!(u.scheme(), "http" | "https") || u.query().is_none() {
        return None;
    }
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    let pairs: Vec<(String, String)> = u.query_pairs().map(|(k, v)| (k.into_owned(), v.into_owned())).collect();
    let kept: Vec<&(String, String)> = pairs.iter().filter(|(k, _)| !tracks(&host, k)).collect();
    if kept.len() == pairs.len() {
        return None;
    }
    let mut out = u.clone();
    if kept.is_empty() {
        out.set_query(None);
    } else {
        out.query_pairs_mut().clear().extend_pairs(kept.iter().map(|(k, v)| (k.as_str(), v.as_str())));
    }
    Some(out)
}

/// clean() for a string (what "copy clean link" uses); gives back the same text when there's nothing to clean
pub fn clean_str(s: &str) -> String {
    Url::parse(s).ok().and_then(|u| clean(&u)).map(|u| u.to_string()).unwrap_or_else(|| s.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn strips() {
        assert_eq!(clean_str("https://example.com/a?utm_source=x&utm_medium=y"), "https://example.com/a");
        assert_eq!(clean_str("https://example.com/a?id=5&fbclid=abc"), "https://example.com/a?id=5");
        assert_eq!(clean_str("https://www.youtube.com/watch?v=dQw&si=xyz"), "https://www.youtube.com/watch?v=dQw");
        assert_eq!(clean_str("https://youtu.be/dQw?si=xyz&t=42"), "https://youtu.be/dQw?t=42");
        // "si" on other sites is left alone
        assert_eq!(clean_str("https://example.com/?si=1"), "https://example.com/?si=1");
        assert_eq!(clean_str("https://example.com/?q=hi"), "https://example.com/?q=hi");
        assert!(clean(&Url::parse("https://example.com/").unwrap()).is_none());
        assert_eq!(clean_str("eywa://newtab"), "eywa://newtab");
    }
}
