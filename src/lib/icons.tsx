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
} from "lucide-react";

type P = { size?: number; className?: string; style?: React.CSSProperties; filled?: boolean };
const W = 1.75;

export const IBack = ({ size = 18, filled: _f, ...p }: P) => <ArrowLeft size={size} strokeWidth={W} {...p} />;
export const IForward = ({ size = 18, filled: _f, ...p }: P) => <ArrowRight size={size} strokeWidth={W} {...p} />;
export const IReload = ({ size = 17, filled: _f, ...p }: P) => <RotateCw size={size} strokeWidth={W} {...p} />;
export const IStop = ({ size = 18, filled: _f, ...p }: P) => <X size={size} strokeWidth={W} {...p} />;
export const IHome = ({ size = 18, filled: _f, ...p }: P) => <House size={size} strokeWidth={W} {...p} />;

/** shield with a little comet inside */
// eywa's shield: a soft shield with the comet's four-point star in it (filled on sites where shields are working)
const SHIELD = "M12 2.9c2.5 1.4 4.9 2 7.4 2.2.4 0 .7.4.7.8v5c0 4.9-3.2 8.5-7.7 10.2a1 1 0 0 1-.8 0C7.1 19.4 3.9 15.8 3.9 10.9v-5c0-.4.3-.8.7-.8 2.5-.2 4.9-.8 7.4-2.2z";
const SHIELD_STAR = "M12 7.3c.33 2.15 1.12 2.94 3.27 3.27-2.15.33-2.94 1.12-3.27 3.27-.33-2.15-1.12-2.94-3.27-3.27 2.15-.33 2.94-1.12 3.27-3.27z";
export const IShield = ({ filled, size = 18, className, style }: P) => (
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
export const ISplit = ({ filled, size = 18, ...p }: P) => <Columns2 size={size} strokeWidth={W} fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.25 : 0} {...p} />;
/** the puzzle piece everybody knows for extensions (material icons' "extension", apache 2.0) */
export const IPuzzle = ({ size = 18, filled: _f, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...(p as React.SVGProps<SVGSVGElement>)}>
    <path d="M10.5 4.5c.28 0 .5.22.5.5v2h6v6h2c.28 0 .5.22.5.5s-.22.5-.5.5h-2v6h-2.12c-.68-1.75-2.39-3-4.38-3s-3.7 1.25-4.38 3H4v-2.12c1.75-.68 3-2.39 3-4.38 0-1.99-1.24-3.7-2.99-4.38L4 7h6V5c0-.28.22-.5.5-.5m0-2C9.12 2.5 8 3.62 8 5H4c-1.1 0-1.99.9-1.99 2v3.8h.29c1.49 0 2.7 1.21 2.7 2.7s-1.21 2.7-2.7 2.7H2V20c0 1.1.9 2 2 2h3.8v-.3c0-1.49 1.21-2.7 2.7-2.7s2.7 1.21 2.7 2.7v.3H17c1.1 0 2-.9 2-2v-4c1.38 0 2.5-1.12 2.5-2.5S20.38 11 19 11V7c0-1.1-.9-2-2-2h-4c0-1.38-1.12-2.5-2.5-2.5z" />
  </svg>
);
export const IDownload = ({ size = 18, filled: _f, ...p }: P) => <Download size={size} strokeWidth={W} {...p} />;
export const IStar = ({ filled, size = 17, ...p }: P) => <Star size={size} strokeWidth={W} fill={filled ? "currentColor" : "none"} {...p} />;
export const IMenu = ({ size = 18, filled: _f, ...p }: P) => <EllipsisVertical size={size} strokeWidth={W} {...p} />;
export const IReader = ({ size = 17, filled: _f, ...p }: P) => <BookOpenText size={size} strokeWidth={W} {...p} />;
export const IPlus = ({ size = 18, filled: _f, ...p }: P) => <Plus size={size} strokeWidth={W} {...p} />;
export const IClose = ({ size = 14, filled: _f, ...p }: P) => <X size={size} strokeWidth={2} {...p} />;
export const IChevronDown = ({ size = 14, filled: _f, ...p }: P) => <ChevronDown size={size} strokeWidth={W} {...p} />;
export const ISidebar = ({ filled, size = 18, ...p }: P) => <PanelLeft size={size} strokeWidth={W} fill={filled ? "currentColor" : "none"} fillOpacity={filled ? 0.25 : 0} {...p} />;
export const IPanel = ({ size = 18, filled: _f, ...p }: P) => <PanelRight size={size} strokeWidth={W} {...p} />;
export const IUpdate = ({ size = 16, filled: _f, ...p }: P) => <CircleArrowUp size={size} strokeWidth={W} {...p} />;
