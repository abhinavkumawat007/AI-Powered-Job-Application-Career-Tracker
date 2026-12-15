import { ArrowUpRight } from "lucide-react";

function StatCard({ title, value, description, icon: Icon, trend }) {
  return (
    <div className="group rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-sm)] transition duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)]">
      <div className="flex items-start justify-between">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface-subtle)]">
          <Icon size={19} className="text-[var(--text-secondary)]" />
        </div>

        {trend && (
          <div className="flex items-center gap-1 text-xs text-[var(--success)]">
            <ArrowUpRight size={13} />
            {trend}
          </div>
        )}
      </div>

      <p className="mt-5 text-sm text-[var(--text-muted)]">{title}</p>

      <p className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
        {value}
      </p>

      <p className="mt-1 text-xs text-[var(--text-muted)]">{description}</p>
    </div>
  );
}

export default StatCard;
