const VARIANTS = {
  plan: { background: 'var(--tag-plan-bg)', color: 'var(--tag-plan-fg)' },
  agent: { background: 'var(--tag-agent-bg)', color: 'var(--tag-agent-fg)' },
};

interface TagProps {
  label: string;
  /** plan = violet (session had a plan), agent = cyan (subagents, expandable). */
  variant?: 'plan' | 'agent';
  onClick?: (e: React.MouseEvent) => void;
}

/** Square-ish table tag: Plan, N agents. */
export function Tag({ label, variant = 'plan', onClick }: TagProps) {
  return (
    <span
      onClick={onClick}
      className="text-[10.5px] px-1.5 py-0.5 rounded whitespace-nowrap"
      style={{ cursor: onClick ? 'pointer' : 'default', ...VARIANTS[variant] }}
    >
      {label}
    </span>
  );
}
