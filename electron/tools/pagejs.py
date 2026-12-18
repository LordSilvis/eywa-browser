# copies the scripts eywa puts into every page from the tauri version (src-tauri/src) into main/pagejs.json,
# so both versions run the very same page code. run again after changing them there
import json, re, pathlib
src = pathlib.Path(__file__).resolve().parents[2] / "src-tauri" / "src"
lib = (src / "lib.rs").read_text()
amb = (src / "ambient.rs").read_text()
pw = (src / "passwords.rs").read_text()
def const(text, name):
    m = re.search(r'(?:pub )?const ' + name + r': &str = r(#+)"(.*?)"\1;', text, re.S)
    if m: return m.group(2)
    m = re.search(r'(?:pub )?const ' + name + r': &str = "(.*?)";', text, re.S)
    return json.loads('"' + m.group(1) + '"')
out = {n: const(lib, n) for n in ["OPEN_FIX_JS", "EQ_JS", "POPUP_JS", "DL_JS", "MEDIA_JS", "ADWALL_JS", "FARBLE_JS", "CURSOR_COMET", "CURSOR_COMET_HAND", "PAGE_TEXT_JS"]}
out["AMBIENT_JS"] = const(amb, "JS")
out["PW_JS"] = const(pw, "PAGE_JS")
# webview2's channel to the app (chrome.webview) is window.__eywaW in electron (set by the preload)
for k, v in out.items():
    out[k] = v.replace("window.chrome&&window.chrome.webview", "window.__eywaW").replace("window.chrome&&chrome.webview", "window.__eywaW").replace("chrome.webview", "window.__eywaW")
pathlib.Path(__file__).resolve().parents[1].joinpath("main", "pagejs.json").write_text(json.dumps(out, indent=0))
print({k: len(v) for k, v in out.items()})
