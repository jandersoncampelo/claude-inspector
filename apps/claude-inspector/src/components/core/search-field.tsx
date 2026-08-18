interface SearchFieldProps {
  placeholder?: string;
  /** Keyboard cap rendered on the right. */
  shortcut?: string;
  onClick?: () => void;
}

/** Header-wide global search trigger with a ⌘K cap. Opens the search palette on click. */
export function SearchField({ placeholder = 'Buscar tudo…', shortcut = '⌘K', onClick }: SearchFieldProps) {
  return (
    <div
      onClick={onClick}
      className="w-[280px] h-[30px] shrink-0 flex items-center gap-2 px-2.5 rounded-md bg-slate-900 border border-slate-800 text-slate-500 cursor-pointer"
    >
      <span className="text-xs">⌕</span>
      <span className="flex-1 text-xs">{placeholder}</span>
      <span className="font-mono text-[10px] border border-slate-700 rounded px-1 py-px">{shortcut}</span>
    </div>
  );
}
