interface BadgeProps {
  text: string;
  /** Any semantic color token, e.g. "var(--state-active)". Background is derived at 13% alpha. */
  color?: string;
}

/** Pill badge tinted from a single semantic color. */
export function Badge({ text, color = 'var(--state-active)' }: BadgeProps) {
  return (
    <span
      className="text-[12px] px-2 py-0.5 rounded-full whitespace-nowrap"
      style={{ background: `color-mix(in srgb, ${color} 13%, transparent)`, color }}
    >
      {text}
    </span>
  );
}
