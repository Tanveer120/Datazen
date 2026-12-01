interface EmptyStateProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}

export function EmptyState({ title, description, icon, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center p-12 text-center border-2 border-sketch-border-dashed rounded-lg bg-surface-paper m-4">
      {icon && <div className="mb-4 text-ink-tertiary opacity-70">{icon}</div>}
      <h3 className="font-heading text-xl font-bold text-ink-primary mb-2">
        {title}
      </h3>
      <p className="font-body text-md text-ink-secondary max-w-sm mb-6">
        {description}
      </p>
      {action && <div>{action}</div>}
    </div>
  );
}
