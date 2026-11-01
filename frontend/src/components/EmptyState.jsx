export default function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className = '',
  style = {},
}) {
  return (
    <div
      className={`empty-state ${className}`}
      style={{
        textAlign: 'center',
        padding: '3rem 1.5rem',
        background: 'var(--bg-subtle)',
        borderRadius: 'var(--radius-lg)',
        border: '1px dashed var(--border-color)',
        margin: '1rem 0',
        ...style,
      }}
    >
      {Icon && (
        <div
          style={{
            width: '52px',
            height: '52px',
            borderRadius: 'var(--radius-full)',
            background: 'var(--primary-tint)',
            color: 'var(--primary)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1rem',
          }}
        >
          <Icon size={26} aria-hidden="true" />
        </div>
      )}
      {title && <h3 style={{ margin: '0 0 0.4rem', fontSize: 'var(--text-lg)', fontWeight: 600 }}>{title}</h3>}
      {description && (
        <p className="text-muted" style={{ maxWidth: '440px', margin: '0 auto 1.25rem', fontSize: 'var(--text-sm)' }}>
          {description}
        </p>
      )}
      {action && <div>{action}</div>}
    </div>
  );
}
