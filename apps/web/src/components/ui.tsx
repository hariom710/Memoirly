import * as LabelPrimitive from '@radix-ui/react-label';
import { Slot } from '@radix-ui/react-slot';
import { Eye, EyeOff } from 'lucide-react';
import { forwardRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { dismissToast, undo, useActionHistory } from '../lib/action-history.js';
import { passwordStrength } from '../lib/password-strength.js';
import { Wordmark } from './Brand.js';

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

/** Password input with visibility toggle, Caps Lock notice and local strength hint. */
export const PasswordField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  showStrength?: boolean;
}>(function PasswordField({ label, showStrength, className = '', ...props }, ref) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const value = String(props.value ?? '');
  const strength = showStrength && value ? passwordStrength(value) : null;
  const onKey = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    setCapsLock(event.getModifierState('CapsLock'));
  };
  return (
    <div>
      <Label htmlFor={props.id}>{label}</Label>
      <div className="relative">
        <Input
          ref={ref}
          {...props}
          type={visible ? 'text' : 'password'}
          className={`pr-12 ${className}`}
          onKeyUp={(event) => { onKey(event); props.onKeyUp?.(event); }}
          onKeyDown={(event) => { onKey(event); props.onKeyDown?.(event); }}
        />
        <button type="button" aria-label={visible ? 'Hide entered text' : 'Reveal entered text'}
          onClick={() => setVisible((current) => !current)}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-muted hover:bg-lavender hover:text-ink focus-visible:outline-2 focus-visible:outline-brand">
          {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
      {capsLock && <p role="status" className="mt-1 text-xs text-warning">Caps Lock is on.</p>}
      {strength && (
        <div className="mt-1 flex items-center gap-2 text-xs text-muted" aria-live="polite">
          <div className="flex gap-1" aria-hidden="true">
            {[1, 2, 3, 4].map((step) => (
              <span key={step} className={`h-1.5 w-6 rounded-full ${step <= strength.score ? 'bg-brand' : 'bg-lavender'}`} />
            ))}
          </div>
          <span>Password strength: {strength.label}</span>
        </div>
      )}
    </div>
  );
});

/** Shared warm, centered shell for welcome, login, signup, recovery and restore. */
export function AuthShell({ title, subtitle, children, footer }: {
  title: string; subtitle: string; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[radial-gradient(circle_at_top,var(--color-lavender),var(--color-canvas)_60%)] p-4">
      <Card className="w-full max-w-md p-6">
        <div className="mb-6"><Wordmark /></div>
        <h1 className="m-title mb-2">{title}</h1>
        <p className="mb-6 text-sm text-muted">{subtitle}</p>
        {children}
        {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
      </Card>
    </main>
  );
}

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

/** Transient undo toast driven by the shared action history. Labels are generic. */
export function UndoToast() {
  const { toast, canUndo, busy } = useActionHistory();
  if (!toast || !canUndo) return null;
  return (
    <div data-testid="undo-toast" role="status" className="m-toast fixed top-4 left-1/2 -translate-x-1/2 rounded-xl border border-line bg-surface p-4 shadow-lg max-w-md text-center animate-in zoom-in z-50" aria-live="polite" aria-atomic>
      <p className="mb-2 text-sm text-ink">Removed. You can undo this.</p>
      <div className="flex gap-2">
        <Button disabled={busy} onClick={() => { void undo(); }} className="bg-lavender text-ink">Undo</Button>
        <Button onClick={() => dismissToast()} className="bg-muted text-on-muted">Dismiss</Button>
      </div>
    </div>
  );
}
