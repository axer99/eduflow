export default function Card({
  title,
  subtitle,
  action,
  children,
  className = '',
  style = {},
  ...props
}) {
  return (
    <section className={`card ${className}`} style={style} {...props}>
      {(title || action) && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.65rem' }}>
          <div>
            {title && <h2 style={{ border: 'none', margin: 0, padding: 0, fontSize: 'var(--text-lg)' }}>{title}</h2>}
            {subtitle && <p className="text-muted" style={{ margin: '0.2rem 0 0', fontSize: 'var(--text-sm)' }}>{subtitle}</p>}
          </div>
          {action && <div>{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
