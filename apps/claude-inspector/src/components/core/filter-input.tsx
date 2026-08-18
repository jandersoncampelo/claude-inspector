interface FilterInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

/** 26px inset text filter that sits directly under a PanelHeader. */
export function FilterInput({ value, onChange, placeholder = 'Filtrar…' }: FilterInputProps) {
  return (
    <div className="px-3 py-2 border-b border-slate-800 shrink-0">
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-[26px] rounded-md bg-slate-950/60 border border-slate-800 px-2.5 text-[11.5px] text-slate-200 placeholder-slate-600 focus:outline-none focus:border-blue-600"
      />
    </div>
  );
}
