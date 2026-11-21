import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Tooltip } from './Tooltip';

type Variant = 'default' | 'primary' | 'danger' | 'ghost';
export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: 'sm' | 'md';
  loading?: boolean;
  /** Shown as tooltip when disabled: every disabled action explains WHY (§341). */
  disabledReason?: string;
  icon?: ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'default', size = 'md', loading = false, disabledReason, icon, className = '', children, disabled, type = 'button', ...rest },
  ref,
) {
  const cls = ['btn', variant !== 'default' ? variant : '', size === 'sm' ? 'sm' : '', className].filter(Boolean).join(' ');
  const btn = (
    <button ref={ref} type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="spin" aria-hidden /> : icon}
      {children}
    </button>
  );
  return disabled && disabledReason ? <Tooltip text={disabledReason}>{btn}</Tooltip> : btn;
});

export function IconButton({ label, children, ...rest }: ButtonProps & { label: string }) {
  return (
    <Tooltip text={label}>
      <Button className="icon ghost" aria-label={label} {...rest}>
        {children}
      </Button>
    </Tooltip>
  );
}
