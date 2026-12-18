import { useEffect, useState } from "react";
// is this eywa a private window (a second app window where every tab is private)?
import { inTauri, invoke } from "./api";

export const privateWindow: Promise<boolean> = inTauri
  ? invoke<{ privateWindow?: boolean }>("app_info").then((i) => !!i.privateWindow).catch(() => false)
  : Promise.resolve(new URLSearchParams(location.search).get("pw") === "1");

privateWindow.then((pw) => {
  if (pw) document.documentElement.dataset.privateWindow = "";
});

/** for components: true in a private window */
export function usePrivateWindow() {
  const [pw, setPw] = useState(false);
  useEffect(() => {
    privateWindow.then(setPw);
  }, []);
  return pw;
}

/** a private window with tor (eywa chromium) */
export const torWindow: Promise<boolean> = inTauri ? invoke<{ torWindow?: boolean }>("app_info").then((i) => !!i.torWindow).catch(() => false) : Promise.resolve(false);
export function useTorWindow() {
  const [t, setT] = useState(false);
  useEffect(() => {
    torWindow.then(setT);
  }, []);
  return t;
}
