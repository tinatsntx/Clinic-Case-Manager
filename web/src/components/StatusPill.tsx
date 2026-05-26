export function StatusPill({ children, tone = "neutral" }: { children: string; tone?: "neutral" | "good" | "warn" | "danger" }) {
  return <span className={`status-pill status-pill--${tone}`}>{children}</span>;
}
