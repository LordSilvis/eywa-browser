// the sidebar's web panels in eywa chromium (4how, websites, an extension's side panel): one chromium view docked
// where the frame says, in the normal profile (logins and extensions work inside), above the tabs, below popups
const { WebContentsView } = require("electron");

const OWN = /^https:\/\/(www\.)?eywa\.lol(\/|$)/;

class WebPanel {
  constructor({ win, ses, onRaise }) {
    this.win = win;
    this.ses = ses;
    this.onRaise = onRaise;
    this.view = null;
    this.last = "";
  }
  allowed(url) {
    if (/^https?:\/\//i.test(url)) return true;
    // an extension's side panel page: only of an extension that's installed
    const m = /^chrome-extension:\/\/([a-p]{32})\//.exec(url);
    return !!m && !!this.ses.extensions.getExtension(m[1]);
  }
  show({ url, x, y, w, h }) {
    if (!this.allowed(String(url))) throw new Error("only websites and extension panels");
    const askedNew = this.last !== url;
    this.last = url;
    if (!this.view) {
      this.view = new WebContentsView({ webPreferences: { session: this.ses, sandbox: true, contextIsolation: true } });
      this.view.setBackgroundColor("#1f2020");
      this.view.setBorderRadius?.(10);
      // links that want a new window open as tabs
      this.view.webContents.setWindowOpenHandler(({ url: u }) => {
        if (/^https?:/.test(u)) this.onOpen?.(u);
        return { action: "deny" };
      });
      this.win.contentView.addChildView(this.view);
      this.view.webContents.loadURL(url).catch(() => {});
    } else {
      const cur = this.view.webContents.getURL();
      let sameSite = false;
      try {
        sameSite = new URL(cur).host === new URL(url).host;
      } catch {
        /* nothing loaded yet */
      }
      // another site, or a new address asked for: go there. the same one re-shown: stays where you clicked to
      if (askedNew || !sameSite) this.view.webContents.loadURL(url).catch(() => {});
    }
    this.layout({ x, y, w, h });
    this.view.setVisible(true);
    this.onRaise?.();
  }
  layout({ x, y, w, h }) {
    if (!this.view) return;
    this.view.setBounds({ x: Math.round(x), y: Math.round(y), width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
  }
  hide() {
    this.view?.setVisible(false);
  }
  visible() {
    return !!this.view?.getVisible();
  }
  raise() {
    if (this.view && this.view.getVisible()) this.win.contentView.addChildView(this.view);
  }
  onEywa() {
    return !!this.view && OWN.test(this.view.webContents.getURL());
  }
  /** 4how in the panel hears which page is open (only on eywa.lol, never private tabs or eywa:// pages) */
  page({ url, title }) {
    if (!this.onEywa()) return;
    const web = /^https?:\/\//.test(url ?? "");
    const data = { url: web ? String(url).slice(0, 600) : "", title: web ? String(title ?? "").slice(0, 200) : "" };
    this.view.webContents.executeJavaScript(`window.__eywaPage && window.__eywaPage(${JSON.stringify(data)})`).catch(() => {});
  }
  /** 4how asks for the open page's text: read it from the tab, hand it to the panel */
  async read(tabWc) {
    if (!this.onEywa() || !tabWc || !/^https?:/.test(tabWc.getURL())) return;
    const data = await tabWc
      .executeJavaScript(
        `(() => { try { const root = document.querySelector('article,main,[role=main]') || document.body; const c = root.cloneNode(true);
        c.querySelectorAll('script,style,noscript,svg,nav,footer,header,aside,iframe,form,[aria-hidden=true]').forEach((e) => e.remove());
        let text = (c.innerText || c.textContent || '').replace(/\\n{3,}/g, '\\n\\n').trim(); if (text.length < 400) text = (document.body.innerText || '').trim();
        const heads = [...document.querySelectorAll('h1,h2,h3')].slice(0, 40).map((h) => h.tagName + ': ' + (h.innerText || '').trim().slice(0, 140)).filter((x) => x.length > 4);
        const links = [...document.querySelectorAll('a[href]')].filter((a) => (a.innerText || '').trim().length > 3 && /^https?:/.test(a.href)).slice(0, 40).map((a) => (a.innerText || '').trim().slice(0, 80) + ' -> ' + a.href.slice(0, 200));
        const d = document.querySelector('meta[name=description]');
        return { url: location.href.slice(0, 600), title: document.title.slice(0, 200), desc: d ? (d.content || '').slice(0, 300) : '', sel: String(getSelection() || '').slice(0, 3000), heads, links, text: text.slice(0, 16000) }; } catch (e) { return null } })()`,
        true,
      )
      .catch(() => null);
    if (data && this.onEywa()) this.view.webContents.executeJavaScript(`window.__eywaPageText && window.__eywaPageText(${JSON.stringify(data)})`).catch(() => {});
  }
}

module.exports = { WebPanel };
