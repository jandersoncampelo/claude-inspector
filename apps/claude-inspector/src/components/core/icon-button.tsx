interface IconButtonProps {
  /** Unicode glyph — the app uses ✕, ▲, ▼, ▶. */
  glyph: string;
  onClick?: () => void;
  title?: string;
}

/** 26px square bordered button. Glyph-only. */
export function IconButton({ glyph, onClick, title }: IconButtonProps) {
  return (
    <button
      onClick={onClick}
      title={title}
      className="w-[26px] h-[26px] flex items-center justify-center rounded-md border border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200 text-[13px] transition-colors"
    >
      {glyph}
    </button>
  );
}
