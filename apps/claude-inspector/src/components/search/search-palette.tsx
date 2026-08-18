import { useState, useEffect, useRef } from 'react';
import { useSearch } from '../../hooks/use-search';
import type { SearchResult } from '../../types/ipc';

interface SearchPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectSession: (projectRawName: string, sessionFile: string) => void;
  onSelectProject: (projectRawName: string) => void;
  onSelectPlan: (planFile: string) => void;
}

const TYPE_LABEL: Record<SearchResult['type'], string> = {
  session: 'Sessão',
  plan: 'Plano',
  project: 'Projeto',
};

const TYPE_COLOR: Record<SearchResult['type'], string> = {
  session: 'text-cyan-400 bg-cyan-950',
  plan: 'text-amber-400 bg-amber-950',
  project: 'text-violet-400 bg-violet-950',
};

export function SearchPalette({
  open, onClose, onSelectSession, onSelectProject, onSelectPlan,
}: SearchPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const { results, loading } = useSearch(query);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [results]);

  const pick = (r: SearchResult) => {
    if (r.type === 'session' && r.projectRawName && r.sessionFile) {
      onSelectSession(r.projectRawName, r.sessionFile);
    } else if (r.type === 'project' && r.projectRawName) {
      onSelectProject(r.projectRawName);
    } else if (r.type === 'plan' && r.planFile) {
      onSelectPlan(r.planFile);
    }
    onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && results[activeIndex]) {
      e.preventDefault();
      pick(results[activeIndex]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] bg-black/60"
      onClick={onClose}
    >
      <div
        className="w-[640px] max-w-[90vw] max-h-[60vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-800">
          <span className="text-slate-500 text-sm">⌕</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Buscar sessões, planos, projetos…"
            className="flex-1 bg-transparent text-slate-200 text-sm outline-none placeholder:text-slate-600"
          />
          {loading && <span className="text-xs text-slate-500">…</span>}
          <span className="font-mono text-[10px] text-slate-600 border border-slate-700 rounded px-1 py-px">ESC</span>
        </div>

        <div className="flex-1 overflow-y-auto">
          {query.trim().length < 2 ? (
            <p className="text-slate-500 text-sm text-center py-8">
              Digite ao menos 2 caracteres para buscar.
            </p>
          ) : results.length === 0 ? (
            <p className="text-slate-500 text-sm text-center py-8">
              {loading ? 'Buscando…' : 'Nenhum resultado.'}
            </p>
          ) : (
            results.map((r, i) => (
              <button
                key={`${r.type}:${r.title}:${i}`}
                onClick={() => pick(r)}
                onMouseEnter={() => setActiveIndex(i)}
                className={`w-full text-left px-4 py-2.5 flex items-start gap-3 border-b border-slate-800/50 transition-colors ${
                  i === activeIndex ? 'bg-slate-800' : 'hover:bg-slate-800/50'
                }`}
              >
                <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded shrink-0 ${TYPE_COLOR[r.type]}`}>
                  {TYPE_LABEL[r.type]}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-slate-300 truncate flex items-center gap-1.5">
                    <span className="truncate">{r.title}</span>
                    {r.matchCount > 1 && (
                      <span className="text-[10px] text-slate-400 bg-slate-800 rounded px-1 shrink-0">×{r.matchCount}</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{r.snippet}</div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
