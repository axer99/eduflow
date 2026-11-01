export default function Button({
  children,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  loading = false,
  disabled = false,
  fullWidth = false,
  className = '',
  type = 'button',
  onClick,
  ...props
}) {
  const btnClass = `btn btn-${variant} ${fullWidth ? 'btn-full-width' : ''} ${className}`;
  const style = {
    ...(fullWidth ? { width: '100%' } : {}),
    ...(size === 'lg' ? { padding: '0.85rem 1.5rem', fontSize: '1rem', minHeight: '48px' } : {}),
    ...(size === 'sm' ? { padding: '0.4rem 0.75rem', fontSize: '0.82rem', minHeight: '38px' } : {}),
  };

  return (
    <button
      type={type}
      className={btnClass}
      disabled={disabled || loading}
      onClick={onClick}
      style={style}
      {...props}
    >
      {loading ? (
        <span className="pulse-dot" style={{ width: '8px', height: '8px' }} />
      ) : (
        Icon && <Icon size={size === 'lg' ? 20 : 16} aria-hidden="true" />
      )}
      <span>{children}</span>
    </button>
  );
}
