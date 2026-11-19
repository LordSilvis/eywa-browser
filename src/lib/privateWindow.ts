// is this eywa a private window (a second app window where every tab is private)?
import { inTauri, invoke } from "./api";

export const privateWindow: Promise<boolean> = inTauri
  ? invoke<{ privateWindow?: boolean }>("app_info").then((i) => !!i.privateWindow).catch(() => false)
  : Promise.resolve(new URLSearchParams(location.search).get("pw") === "1");

privateWindow.then((pw) => {
  if (pw) document.documentElement.dataset.privateWindow = "";
});
