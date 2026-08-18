interface PanelHeaderProps {
  title: string;
  /** Right-aligned mono metadata, e.g. a count or "todos os projetos". */
  meta?: React.ReactNode;
  /** Right-aligned controls (pill row, segmented toggle) instead of meta. */
  children?: React.ReactNode;
}

/** 14x10 header strip: title left, meta or controls right. */
export function PanelHeader({ title, meta, children }: PanelHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2 shrink-0 px-3.5 py-2.5 border-b border-slate-800">
      <span className="text-[12.5px] font-semibold text-white">{title}</span>
      {meta != null && <span className="font-mono text-[10.5px] text-slate-500">{meta}</span>}
      {children}
    </div>
  );
}
