import * as LabelPrimitive from '@radix-ui/react-label';
import { Slot } from '@radix-ui/react-slot';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { asChild?: boolean };

export function Button({ asChild, className = '', ...props }: ButtonProps) {
  const Component = asChild ? Slot : 'button';
  return (
    <Component
      className={`inline-flex items-center justify-center gap-2 rounded-xl bg-brand px-5 py-3 font-medium text-white transition hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50 ${className}`}
      {...props}
    />
  );
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-xl border border-black/5 bg-surface px-4 py-3 outline-none transition focus:border-brand focus:ring-4 focus:ring-brand/10 ${className}`}
      {...props}
    />
  );
}

export function Label({ children, ...props }: { children: ReactNode; htmlFor?: string }) {
  return (
    <LabelPrimitive.Root className="mb-1 block text-sm text-muted" {...props}>
      {children}
    </LabelPrimitive.Root>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-3xl border border-black/5 bg-surface p-7 shadow-[0_12px_40px_rgba(38,37,42,0.05)] ${className}`}>
      {children}
    </div>
  );
}

export function ErrorText({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return <p className="mt-1 text-sm text-red-600">{children}</p>;
}
