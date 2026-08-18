interface PanelProps {
  children?: React.ReactNode;
  /** Fill remaining column height instead of hugging content. */
  grow?: boolean;
  maxHeight?: string;
  /** Floor so a `grow` panel never gets squeezed to nothing on a short viewport
   *  — it keeps this much room and scrolls internally below it. */
  minHeight?: string;
  /** Pad the panel itself — for chart panels with no PanelHeader row. */
  padded?: boolean;
  className?: string;
}

/** Flat 1px-bordered card. Every region of the console lives in one. */
export function Panel({
  children,
  grow = false,
  maxHeight,
  minHeight,
  padded = false,
  className = '',
}: PanelProps) {
  return (
    <div
      className={`flex flex-col min-h-0 overflow-hidden bg-slate-900 border border-slate-800 rounded-lg ${
        grow ? 'flex-1' : 'flex-none'
      } ${padded ? 'p-3.5' : ''} ${className}`}
      style={{ maxHeight, minHeight }}
    >
      {children}
    </div>
  );
}
