import { CrIcon } from "./crIcons";
// the toolbar's icons: thin, round, quiet (the way chrome and firefox draw theirs). lucide underneath,
// except the shield which carries eywa's comet
import {
  ArrowLeft,
  ArrowRight,
  RotateCw,
  X,
  House,
  ShieldOff,
  Columns2,
  Puzzle,
  Download,
  Star,
  EllipsisVertical,
  BookOpenText,
  Plus,
  ChevronDown,
  PanelLeft,
  PanelRight,
  CircleArrowUp,
  Menu as LMenu,
  Languages,
  Music2,
} from "lucide-react";
import { useSyncExternalStore } from "react";
import { MdArrowBack, MdArrowForward, MdRefresh, MdClose, MdOutlineHome, MdStarBorder, MdStar, MdMoreVert, MdMenu, MdOutlineFileDownload, MdAdd } from "react-icons/md";
import { VscArrowLeft, VscArrowRight, VscRefresh, VscClose, VscHome, VscStarEmpty, VscStarFull, VscEllipsis, VscDesktopDownload, VscAdd, VscExtensions } from "react-icons/vsc";
import { TbArrowLeft, TbArrowRight, TbReload, TbX, TbHome, TbBookmark, TbBookmarkFilled, TbMenu2, TbDownload, TbPlus } from "react-icons/tb";
import { RiArrowLeftSLine, RiArrowRightSLine, RiRefreshLine, RiCloseLine, RiHome5Line, RiHeart3Line, RiHeart3Fill, RiEqualizerLine, RiDownloadLine, RiAddLine } from "react-icons/ri";
import { IoChevronBack, IoChevronForward, IoRefresh, IoClose, IoHomeOutline, IoBookmarkOutline, IoBookmark, IoEllipsisHorizontal, IoArrowDownCircleOutline, IoAdd } from "react-icons/io5";
import type { IconType } from "react-icons";

// every browser style brings the icons that browser really has: chrome / vivaldi material, edge fluent-ish
// (codicons), brave and duckduckgo leo-ish (tabler), opera its chevrons, heart and easy-setup sliders, safari sf-ish
// (ionicons). eywa, comet, zen, arc and the firefox family keep the thin round set. read from <html data-motion>
type SetId = "thin" | "firefox" | "material" | "fluent" | "leo" | "opera" | "sf";
const SET_OF: Record<string, SetId> = {
  chrome: "material", vivaldi: "material", edge: "fluent", brave: "leo", duckduckgo: "leo", opera: "opera", safari: "sf",
  firefox: "firefox", librewolf: "firefox", floorp: "firefox", tor: "firefox",
};
function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
  return () => mo.disconnect();
}
export function useIconSet(): SetId {
  const m = useSyncExternalStore(subscribe, () => document.documentElement.dataset.motion ?? "eywa", () => "eywa");
  return SET_OF[m] ?? "thin";
}
type Pick = Partial<Record<Exclude<SetId, "thin">, IconType>>;
/** a lucide icon in the thin look, or the matching one of the style's own set */
function pick(set: SetId, map: Pick, size: number, p: Omit<P, "size" | "filled">, thin: () => React.ReactElement) {
  const I = set === "thin" ? undefined : map[set];
  if (!I) return thin();
  return <I size={size + 1} className={p.className} style={p.style} aria-hidden />;
}

type P = { size?: number; className?: string; style?: React.CSSProperties; filled?: boolean };
const W = 1.75;


// eywa chromium: the frame's buttons use chromium's own toolbar icons (lib/crIcons, from chromium's vector icons)
const isCr = () => typeof document !== "undefined" && document.documentElement.dataset.engine === "chromium";
const cr = (name: string, size: number, p: { className?: string; style?: React.CSSProperties }) => (
  <span className={p.className} style={{ display: "inline-grid", placeItems: "center", ...p.style }}>
    <CrIcon name={name} size={size + 2} />
  </span>
);
export const IBack = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:arrow_back", size, p) : pick(useIconSet(), { material: MdArrowBack, fluent: VscArrowLeft, leo: TbArrowLeft, opera: RiArrowLeftSLine, sf: IoChevronBack }, size, p, () => <ArrowLeft size={size} strokeWidth={W} {...p} />);
export const IForward = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:arrow_forward", size, p) : pick(useIconSet(), { material: MdArrowForward, fluent: VscArrowRight, leo: TbArrowRight, opera: RiArrowRightSLine, sf: IoChevronForward }, size, p, () => <ArrowRight size={size} strokeWidth={W} {...p} />);
export const IReload = ({ size = 17, filled: _f, ...p }: P) => isCr() ? cr("v:refresh", size, p) : pick(useIconSet(), { material: MdRefresh, fluent: VscRefresh, leo: TbReload, opera: RiRefreshLine, sf: IoRefresh }, size, p, () => <RotateCw size={size} strokeWidth={W} {...p} />);
export const IStop = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:close", size, p) : pick(useIconSet(), { material: MdClose, fluent: VscClose, leo: TbX, opera: RiCloseLine, sf: IoClose }, size, p, () => <X size={size} strokeWidth={W} {...p} />);
export const IHome = ({ size = 18, filled: _f, ...p }: P) => pick(useIconSet(), { material: MdOutlineHome, fluent: VscHome, leo: TbHome, opera: RiHome5Line, sf: IoHomeOutline }, size, p, () => <House size={size} strokeWidth={W} {...p} />);

/** shield with a little comet inside */
// eywa's shield: a soft shield with the comet's four-point star in it (filled on sites where shields are working)
const SHIELD = "M12 2.9c2.5 1.4 4.9 2 7.4 2.2.4 0 .7.4.7.8v5c0 4.9-3.2 8.5-7.7 10.2a1 1 0 0 1-.8 0C7.1 19.4 3.9 15.8 3.9 10.9v-5c0-.4.3-.8.7-.8 2.5-.2 4.9-.8 7.4-2.2z";
const SHIELD_STAR = "M12 7.3c.33 2.15 1.12 2.94 3.27 3.27-2.15.33-2.94 1.12-3.27 3.27-.33-2.15-1.12-2.94-3.27-3.27 2.15-.33 2.94-1.12 3.27-3.27z";
export const IShield = ({ filled, size = 18, className, style }: P) => isCr() ? cr(filled ? "v:shield" : "v:shield", size, { className, style }) : (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={W} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden>
    <path d={SHIELD} fill={filled ? "currentColor" : "none"} />
    <path d={SHIELD_STAR} fill={filled ? "var(--page, #000)" : "currentColor"} stroke="none" />
  </svg>
);
export const IShieldOff = ({ size = 18, className, style }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={W} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden>
    <path d={SHIELD} />
    <path d="M4 4 20 20" />
  </svg>
);
/** ambient mode: a screen with its light spreading round it in a soft halo */
export const IAmbient = ({ filled, size = 18, className, style }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={W} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden>
    <rect x="3" y="4.5" width="18" height="15" rx="5" strokeDasharray="1.6 2.7" opacity={0.7} />
    <rect x="7" y="8.2" width="10" height="7.6" rx="2" fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.3 : 0} />
  </svg>
);
export const ISplit = ({ filled, size = 18, ...p }: P) => isCr() ? cr("v:split_scene", size, p) : <Columns2 size={size} strokeWidth={W} fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.25 : 0} {...p} />;
/** the puzzle piece everybody knows for extensions (material icons' "extension", apache 2.0) */
export const IPuzzle = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:extension", size, p) : useIconSet() === "fluent" ? <VscExtensions size={size} className={p.className} style={p.style} aria-hidden /> : (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...(p as React.SVGProps<SVGSVGElement>)}>
    <path d="M10.5 4.5c.28 0 .5.22.5.5v2h6v6h2c.28 0 .5.22.5.5s-.22.5-.5.5h-2v6h-2.12c-.68-1.75-2.39-3-4.38-3s-3.7 1.25-4.38 3H4v-2.12c1.75-.68 3-2.39 3-4.38 0-1.99-1.24-3.7-2.99-4.38L4 7h6V5c0-.28.22-.5.5-.5m0-2C9.12 2.5 8 3.62 8 5H4c-1.1 0-1.99.9-1.99 2v3.8h.29c1.49 0 2.7 1.21 2.7 2.7s-1.21 2.7-2.7 2.7H2V20c0 1.1.9 2 2 2h3.8v-.3c0-1.49 1.21-2.7 2.7-2.7s2.7 1.21 2.7 2.7v.3H17c1.1 0 2-.9 2-2v-4c1.38 0 2.5-1.12 2.5-2.5S20.38 11 19 11V7c0-1.1-.9-2-2-2h-4c0-1.38-1.12-2.5-2.5-2.5z" />
  </svg>
);
export const IDownload = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:download", size, p) : pick(useIconSet(), { material: MdOutlineFileDownload, fluent: VscDesktopDownload, leo: TbDownload, opera: RiDownloadLine, sf: IoArrowDownCircleOutline }, size, p, () => <Download size={size} strokeWidth={W} {...p} />);
export const IStar = ({ filled, size = 17, ...p }: P) => {
  const set = useIconSet();
  if (isCr()) return cr(filled ? "v:star_filled" : "v:star", size, p);
  // brave and safari keep bookmarks with a ribbon, opera with a heart
  const map: Pick = filled ? { material: MdStar, fluent: VscStarFull, leo: TbBookmarkFilled, opera: RiHeart3Fill, sf: IoBookmark } : { material: MdStarBorder, fluent: VscStarEmpty, leo: TbBookmark, opera: RiHeart3Line, sf: IoBookmarkOutline };
  return pick(set, map, size, p, () => <Star size={size} strokeWidth={W} fill={filled ? "currentColor" : "none"} {...p} />);
};
export const IMenu = ({ size = 18, filled: _f, ...p }: P) => {
  const set = useIconSet();
  if (isCr()) return cr("v:more_vert", size, p);
  // chrome ⋮, edge ⋯, brave and firefox ☰, opera its easy-setup sliders, safari ⋯
  if (set === "firefox") return <LMenu size={size} strokeWidth={W} {...p} />;
  return pick(set, { material: document.documentElement.dataset.motion === "vivaldi" ? MdMenu : MdMoreVert, fluent: VscEllipsis, leo: TbMenu2, opera: RiEqualizerLine, sf: IoEllipsisHorizontal }, size, p, () => <EllipsisVertical size={size} strokeWidth={W} {...p} />);
};
export const IReader = ({ size = 17, filled: _f, ...p }: P) => <BookOpenText size={size} strokeWidth={W} {...p} />;
export const IPlus = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:add", size, p) : pick(useIconSet(), { material: MdAdd, fluent: VscAdd, leo: TbPlus, opera: RiAddLine, sf: IoAdd }, size, p, () => <Plus size={size} strokeWidth={W} {...p} />);
export const IClose = ({ size = 14, filled: _f, ...p }: P) => isCr() ? cr("v:close", size, p) : pick(useIconSet(), { material: MdClose, fluent: VscClose, leo: TbX, opera: RiCloseLine, sf: IoClose }, size - 1, p, () => <X size={size} strokeWidth={2} {...p} />);
/** chromium's own toolbar icons for media, translate and tab search (eywa chromium only; lucide elsewhere) */
export const IMedia = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:media", size, p) : <Music2 size={size - 1} strokeWidth={1.8} {...p} />;
export const ITranslate = ({ size = 18, filled: _f, ...p }: P) => isCr() ? cr("v:translate", size, p) : <Languages size={size - 1} strokeWidth={1.8} {...p} />;
export const IChevronDown = ({ size = 14, filled: _f, ...p }: P) => <ChevronDown size={size} strokeWidth={W} {...p} />;
export const ISidebar = ({ filled, size = 18, ...p }: P) => <PanelLeft size={size} strokeWidth={W} fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.25 : 0} {...p} />;
export const IPanel = ({ size = 18, filled: _f, ...p }: P) => <PanelRight size={size} strokeWidth={W} {...p} />;
export const IUpdate = ({ size = 16, filled: _f, ...p }: P) => <CircleArrowUp size={size} strokeWidth={W} {...p} />;
