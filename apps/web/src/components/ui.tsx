import * as LabelPrimitive from '@radix-ui/react-label';
import { Slot } from '@radix-ui/react-slot';
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean };

/** Shared compact/pill button with press feedback and accessible focus. */
export function Button({ asChild, className = '', ...props }: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  // Soft (lavender) buttons need dark ink; primary buttons stay white-on-accent.
  const soft = className.includes('bg-lavender');
  return (
    <Component
      className={`m-press inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 font-medium ${soft ? 'text-ink' : 'text-on-accent'} shadow-sm hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}

/** Rounded text field with calm focus ring. */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className = '', ...props }, ref) {
  return (
    <input
      ref={ref}
      className={`w-full rounded-xl border border-[color:var(--m-field-border)] bg-surface px-4 py-3 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10 ${className}`}
      {...props}
    />
  );
});

export function Label({ children, ...props }: { children: ReactNode; htmlFor?: string }) {
  return (
    <LabelPrimitive.Root className="mb-1 block text-sm font-medium text-muted" {...props}>
      {children}
    </LabelPrimitive.Root>
  );
}

/** Elevated surface with the shared rounding, border and layered shadow. */
export function Card({ children, className = '', ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`m-card rounded-3xl p-7 ${className}`} {...props}>
      {children}
    </div>
  );
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p role="alert" className="mt-1 text-sm text-danger">{children}</p>;
}

/** Inline confirmation for actions that cannot be undone. */
export function ConfirmDelete({ onConfirm, onCancel, message, confirmLabel = 'Delete permanently' }: {
  onConfirm: () => void;
  onCancel: () => void;
  message: string;
  confirmLabel?: string;
}) {
  return (
    <div className="mt-3 rounded-xl border border-[color:var(--m-danger)] bg-[color:var(--m-danger-soft)] p-3 text-sm" role="alertdialog" aria-label="Confirm permanent deletion">
      <p>{message} This cannot be undone.</p>
      <div className="mt-2 flex gap-2">
        <Button className="bg-danger px-3 py-1 text-xs text-on-accent" onClick={onConfirm}>{confirmLabel}</Button>
        <Button className="bg-lavender px-3 py-1 text-xs text-ink" onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

/** Progress bar for downloads and operations. */
export function ProgressBar({ value, max = 100, className = '' }: { value: number; max?: number; className?: string }) {
  const percentage = (value / max) * 100;
  const baseClass = 'm-progress w-full rounded-full bg-surface border border-line h-2 overflow-hidden';
  const barClass = 'm-progress-bar bg-brand h-full transition-colors duration-300 ease-in-out';
  return (
    <div className={baseClass + ' ' + className} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <div className={barClass} style={{ width: percentage + '%' }}></div>
    </div>
  );
}
