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
export const IPuzzle = ({ size = 18, filled: _f, ...p }: P) => <Puzzle size={size} strokeWidth={W} {...p} />;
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
