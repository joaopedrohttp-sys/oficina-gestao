import { ButtonHTMLAttributes, forwardRef } from 'react';

type Variant = 'primary' | 'ghost' | 'danger' | 'success';
type Size = 'default' | 'sm' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
}

const styles: Record<Variant, string> = {
  primary: 'btn',
  ghost: 'btn btn-ghost',
  danger: 'btn',
  success: 'btn',
};

const sizeStyles: Record<Size, string> = {
  default: '',
  sm: 'btn-sm',
  lg: '',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'default', fullWidth = false, className = '', style, children, ...props }, ref) => {
    const base = `${styles[variant]} ${sizeStyles[size]} ${className}`.trim();
    const extraStyle: React.CSSProperties = {
      ...(variant === 'danger' ? { background: 'hsl(var(--destructive))', color: 'hsl(var(--destructive-foreground))' } : {}),
      ...(variant === 'success' ? { background: 'hsl(var(--success))', color: 'hsl(var(--success-foreground))' } : {}),
      ...(fullWidth ? { width: '100%' } : {}),
      ...style,
    };
    return (
      <button ref={ref} className={base} style={extraStyle} {...props}>
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
