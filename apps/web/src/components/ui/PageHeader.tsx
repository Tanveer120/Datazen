interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="flex items-center justify-between mb-6 border-b-2 border-sketch-border-divider pb-4">
      <div>
        <h1 className="font-heading text-2xl font-bold text-ink-primary sketch-underline mb-1">
          {title}
        </h1>
        {subtitle && (
          <p className="font-body text-md text-ink-secondary mt-1">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </div>
  );
}
