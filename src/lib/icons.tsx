// eywa's own toolbar icons: one stroke width, round ends, a bit chunkier than the usual icon sets.
// all drawn here on a 24×24 grid
type P = { size?: number; className?: string; style?: React.CSSProperties; filled?: boolean };

function Svg({ size = 18, className, style, children }: P & { children: React.ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} style={style} aria-hidden>
      {children}
    </svg>
  );
}

export const IBack = (p: P) => (
  <Svg {...p}>
    <path d="M19 12H5.5M11 5.5 4.5 12l6.5 6.5" />
  </Svg>
);
export const IForward = (p: P) => (
  <Svg {...p}>
    <path d="M5 12h13.5M13 5.5l6.5 6.5-6.5 6.5" />
  </Svg>
);
export const IReload = (p: P) => (
  <Svg {...p}>
    <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
    <path d="M19.6 4.2v4.6H15" />
  </Svg>
);
export const IStop = (p: P) => (
  <Svg {...p}>
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </Svg>
);
export const IHome = (p: P) => (
  <Svg {...p}>
    <path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />
  </Svg>
);
/** shield with a little comet inside */
export const IShield = ({ filled, ...p }: P) => (
  <Svg {...p}>
    <path d="M12 3.2 19 6v5.6c0 4.3-2.9 7.6-7 9.2-4.1-1.6-7-4.9-7-9.2V6z" fill={filled ? "currentColor" : "none"} />
    <path d="M9 15.2 13.6 10.6" stroke={filled ? "var(--page, #000)" : "currentColor"} strokeWidth={1.8} />
    <circle cx="14.6" cy="9.6" r="1.6" fill={filled ? "var(--page, #000)" : "currentColor"} stroke="none" />
  </Svg>
);
export const IShieldOff = (p: P) => (
  <Svg {...p}>
    <path d="M12 3.2 19 6v5.6c0 4.3-2.9 7.6-7 9.2-4.1-1.6-7-4.9-7-9.2V6z" />
    <path d="M4 4l16 16" />
  </Svg>
);
export const ISplit = ({ filled, ...p }: P) => (
  <Svg {...p}>
    <rect x="3.5" y="5" width="7.5" height="14" rx="2" fill={filled ? "currentColor" : "none"} />
    <rect x="13" y="5" width="7.5" height="14" rx="2" />
  </Svg>
);
export const IPuzzle = (p: P) => (
  <Svg {...p}>
    <path d="M9 4.5a2 2 0 0 1 4 0V6h3.5A1.5 1.5 0 0 1 18 7.5V11h1.5a2 2 0 0 1 0 4H18v3.5a1.5 1.5 0 0 1-1.5 1.5H13v-1.5a2 2 0 0 0-4 0V20H5.5A1.5 1.5 0 0 1 4 18.5V15h1.5a2 2 0 0 0 0-4H4V7.5A1.5 1.5 0 0 1 5.5 6H9z" />
  </Svg>
);
export const IDownload = (p: P) => (
  <Svg {...p}>
    <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />
  </Svg>
);
export const IStar = ({ filled, ...p }: P) => (
  <Svg {...p}>
    <path d="m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6L12 16.6l-5 2.7.9-5.6-4-4 5.6-.8z" fill={filled ? "currentColor" : "none"} />
  </Svg>
);
export const IMenu = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="5.5" r="1.2" fill="currentColor" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    <circle cx="12" cy="18.5" r="1.2" fill="currentColor" />
  </Svg>
);
export const IReader = (p: P) => (
  <Svg {...p}>
    <path d="M12 6.5C10 5 7 4.6 4 5v13c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5zM12 6.5v13" />
  </Svg>
);
export const IPlus = (p: P) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IClose = (p: P) => (
  <Svg {...p}>
    <path d="M7 7l10 10M17 7 7 17" />
  </Svg>
);
export const IChevronDown = (p: P) => (
  <Svg {...p}>
    <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />
  </Svg>
);
export const ISidebar = ({ filled, ...p }: P) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M9.5 4.5v15" />
    {filled && <rect x="3.5" y="4.5" width="6" height="15" rx="2.5" fill="currentColor" />}
  </Svg>
);
export const IPanel = (p: P) => (
  <Svg {...p}>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
    <path d="M14.5 4.5v15" />
  </Svg>
);
export const IUpdate = (p: P) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 16.5v-8M8.5 11.5 12 8l3.5 3.5" />
  </Svg>
);
