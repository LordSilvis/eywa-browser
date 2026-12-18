// eywa reader mode: Readability (assets/Readability.js, Apache-2.0) finds the article, this shows it
// in a calm page. a second click (or reload) gives the normal page back.
(function () {
  if (window.__eywaReader) {
    location.reload();
    return;
  }
  var article;
  try {
    article = new Readability(document.cloneNode(true)).parse();
  } catch (e) {
    article = null;
  }
  if (!article || !article.content || (article.textContent || "").length < 200) {
    var n = document.createElement("div");
    n.textContent = "Reader mode: no article found on this page";
    n.style.cssText = "position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;background:#171b25;color:#e9ecf2;font:13px 'Segoe UI',system-ui,sans-serif;padding:9px 14px;border-radius:9px;box-shadow:0 8px 24px rgba(0,0,0,.4)";
    document.documentElement.appendChild(n);
    setTimeout(function () { n.remove(); }, 2500);
    return;
  }
  window.__eywaReader = true;
  var dark = matchMedia("(prefers-color-scheme: dark)").matches;
  var css =
    "html,body{margin:0;background:" + (dark ? "#121417" : "#f7f3ea") + ";color:" + (dark ? "#d9dce1" : "#2b2722") + "}" +
    "body{font:19px/1.75 Georgia,'Iowan Old Style',serif;padding:56px 24px 120px}" +
    "main{max-width:680px;margin:0 auto}" +
    "h1.t{font:600 34px/1.25 'Segoe UI Variable Display','Segoe UI',system-ui,sans-serif;margin:0 0 10px}" +
    ".m{font:14px 'Segoe UI',system-ui,sans-serif;opacity:.6;margin-bottom:36px}" +
    "img,video,figure{max-width:100%;height:auto;border-radius:6px}" +
    "a{color:" + (dark ? "#a5c8ff" : "#2c5ea8") + "}" +
    "pre,code{font-size:15px;background:" + (dark ? "#1d2026" : "#ece6d8") + ";border-radius:6px}pre{padding:14px;overflow:auto}" +
    "blockquote{margin:0;padding-left:18px;border-left:3px solid " + (dark ? "#3a3f48" : "#d6ccb8") + ";opacity:.85}";
  var meta = [article.byline, article.siteName].filter(Boolean).join(" · ");
  var html =
    "<!doctype html><html><head><meta charset='utf-8'><title></title><style>" + css + "</style></head><body><main>" +
    "<h1 class='t'></h1><div class='m'></div><div class='c'></div></main></body></html>";
  document.open();
  document.write(html);
  document.close();
  document.title = article.title || document.title;
  document.querySelector("h1.t").textContent = article.title || "";
  document.querySelector(".m").textContent = meta;
  // Readability already removed scripts and event handlers from the article
  document.querySelector(".c").innerHTML = article.content;
  window.__eywaReader = true;
  scrollTo(0, 0);
})();
