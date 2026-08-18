import { Fragment } from 'react';
import { IconButton } from '../core/icon-button';

export interface DrawerCrumb {
  label: string;
  /** Omit on the last crumb — the current level isn't clickable. */
  onClick?: () => void;
}

interface DrawerProps {
  open: boolean;
  /** Breadcrumb trail, e.g. Projetos / axis-frontend / 04 ago 09:12. */
  crumbs?: DrawerCrumb[];
  onClose: () => void;
  children?: React.ReactNode;
}

/** Right-side overlay for drill-down. Scrim fades, panel slides 24px. Never stack two drawers. */
export function Drawer({ open, crumbs = [], onClose, children }: DrawerProps) {
  if (!open) return null;
  return (
    <div
      className="absolute inset-0 flex justify-end z-40"
      style={{ background: 'var(--scrim)', animation: 'dc-fade var(--dur-fade) var(--ease-out)' }}
    >
      <div className="flex-1" onClick={onClose} />
      <div
        className="w-[840px] max-w-[92vw] bg-slate-950 border-l border-slate-800 flex flex-col"
        style={{
          animation: 'dc-slide-in var(--dur-drawer) var(--ease-standard)',
          boxShadow: 'var(--shadow-drawer)',
        }}
      >
        <div className="h-12 shrink-0 flex items-center gap-2 px-4 border-b border-slate-800">
          {crumbs.map((c, i) => (
            <Fragment key={i}>
              {i > 0 && <span className="text-slate-600">/</span>}
              <span
                onClick={c.onClick}
                className={`text-[12.5px] transition-colors ${
                  i === crumbs.length - 1 ? 'text-slate-100' : 'text-slate-400 hover:text-slate-200'
                }`}
                style={{ cursor: c.onClick ? 'pointer' : 'default' }}
              >
                {c.label}
              </span>
            </Fragment>
          ))}
          <div className="flex-1" />
          <IconButton glyph="✕" onClick={onClose} title="Fechar" />
        </div>
        <div className="flex-1 scroll-y p-4 min-h-0">{children}</div>
      </div>
    </div>
  );
}
