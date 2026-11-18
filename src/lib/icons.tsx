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
export const IShield = ({ filled, size = 18, className, style }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={W} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden>
    <path d="M12 3 19.5 5.8v5.6c0 4.4-3 7.8-7.5 9.6-4.5-1.8-7.5-5.2-7.5-9.6V5.8z" fill={filled ? "currentColor" : "none"} />
    <path d="M8.8 15.4 13.4 10.8" stroke={filled ? "var(--page, #000)" : "currentColor"} />
    <circle cx="14.5" cy="9.7" r="1.5" fill={filled ? "var(--page, #000)" : "currentColor"} stroke="none" />
  </svg>
);
export const IShieldOff = ({ size = 18, filled: _f, ...p }: P) => <ShieldOff size={size} strokeWidth={W} {...p} />;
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
