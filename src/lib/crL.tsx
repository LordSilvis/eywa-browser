// lucide's icons, or in eywa chromium chromium's own icon for the same thing (from chromium's vector icons, see
// crIcons.tsx). used like `import { L } from "@/lib/crL"` in place of `import * as L from "lucide-react"`: every
// L.X, L.Search, L.Trash2 … that chromium has an icon for shows chromium's in eywa chromium, lucide's in eywa.
// icons chromium has no match for stay lucide's everywhere
import * as Lu from "lucide-react";
import { forwardRef, type CSSProperties, type ReactNode } from "react";
import { crLook } from "./api";
import { CrIcon } from "./crIcons";

const MAP: Record<string, string> = {
  X: "v:close",
  ChevronRight: "v:chevron_right",
  ChevronDown: "arrowDown",
  ChevronUp: "arrowUp",
  Check: "check",
  Search: "v:search",
  KeyRound: "v:password_manager",
  Key: "v:password_manager",
  Trash2: "delete",
  Trash: "delete",
  Plus: "v:add",
  Link: "v:link",
  Link2: "v:link",
  Download: "v:download",
  SquareArrowOutUpRight: "v:open_in_new",
  ExternalLink: "v:open_in_new",
  History: "v:history",
  VenetianMask: "v:incognito",
  RefreshCw: "v:refresh",
  RotateCw: "v:refresh",
  Lock: "v:lock",
  FolderOpen: "v:folder_open",
  Folder: "v:folder_open",
  EllipsisVertical: "v:more_vert",
  Ellipsis: "v:more_horiz",
  Bookmark: "bookmark",
  Star: "v:star",
  Printer: "v:print",
  QrCode: "v:qr_code",
  ZoomIn: "v:zoom_in",
  ZoomOut: "v:zoom_out",
  Play: "v:play_arrow",
  Pause: "v:pause",
  Globe: "globe",
  Columns2: "v:split_scene",
  VolumeX: "v:volume_off",
  Volume2: "v:volume_up",
  User: "person",
  UserPlus: "v:person_add",
  TriangleAlert: "v:warning",
  Pin: "v:keep",
  PinOff: "v:keep_off",
  PictureInPicture2: "v:picture_in_picture_alt",
  Pencil: "v:edit",
  PencilLine: "v:edit",
  Info: "v:info",
  ArrowRight: "v:arrow_forward",
  ArrowLeft: "v:arrow_back",
  AppWindow: "v:new_window",
  Settings: "v:settings",
  Settings2: "v:tune",
  SlidersHorizontal: "v:tune",
  SkipForward: "v:skip_next",
  SkipBack: "v:skip_previous",
  Cookie: "v:cookie",
  Gauge: "v:speedometer",
  Fingerprint: "v:fingerprint",
  ShieldCheck: "v:shield",
  Shield: "v:shield",
  Copy: "v:content_copy",
  Eye: "v:visibility",
  EyeOff: "v:visibility_off",
  Minus: "v:remove",
  House: "v:home",
  Home: "v:home",
  Image: "v:image",
  ImagePlus: "v:image",
  Code: "v:code",
  Braces: "v:code",
  Mail: "v:mail",
  Undo2: "v:undo",
  Languages: "v:translate",
  Mic: "v:mic",
  Bell: "v:notifications",
  MapPin: "v:location_on",
  Video: "v:videocam",
  Puzzle: "v:extension",
  Monitor: "devices",
  MonitorSmartphone: "v:devices",
  Smartphone: "v:devices",
  Maximize: "fullscreen",
  Maximize2: "fullscreen",
  LayoutGrid: "v:tab_groups",
  Rows3: "v:tab",
  PanelRight: "v:select_window",
  ScreenShare: "v:screen_share",
  Keyboard: "keyboard",
  Accessibility: "accessibility",
  Power: "power",
  Palette: "palette",
  Wrench: "build",
  Hammer: "build",
  Sparkles: "v:text_analysis",
  Library: "v:reading_list",
  LibraryBig: "v:bookmarks",
  BookOpen: "v:reading_list",
  CircleCheck: "v:check_circle",
  CircleX: "v:cancel",
  Ban: "v:cancel",
  LogOut: "logout",
  RotateCcw: "v:replay_10",
};

type P = { size?: number | string; className?: string; style?: CSSProperties; strokeWidth?: number | string; [k: string]: unknown };
const made = new Map<string, unknown>();

function wrap(name: string, Orig: Lu.LucideIcon) {
  const cr = MAP[name];
  const C = forwardRef<SVGSVGElement, P>(function Ic(props, ref) {
    if (!crLook()) return <Orig ref={ref} {...(props as Lu.LucideProps)} />;
    // chromium's icons are drawn with room around them: a little bigger to look the same size
    const size = Math.round(Number(props.size ?? 20) * 1.15);
    const icon = <CrIcon name={cr} size={size} className={typeof props.className === "string" ? props.className : undefined} />;
    return props.style ? <span style={{ display: "inline-flex", ...props.style }}>{icon as ReactNode}</span> : icon;
  });
  C.displayName = `Cr${name}`;
  return C;
}

/** lucide-react, with chromium's icon in eywa chromium where chromium has one */
export const L = new Proxy(Lu, {
  get(t, k: string) {
    const v = (t as Record<string, unknown>)[k];
    if (typeof k !== "string" || !MAP[k] || !v) return v;
    if (!made.has(k)) made.set(k, wrap(k, v as Lu.LucideIcon));
    return made.get(k);
  },
}) as typeof Lu;
