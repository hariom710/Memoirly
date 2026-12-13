import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Ellipsis } from 'lucide-react';

export interface EntryAction {
  label: string;
  onSelect: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  destructive?: boolean;
}

/**
 * Accessible contextual action menu. Keeps entry cards quiet while preserving
 * every action as a labelled, keyboard-reachable menu item. Escape returns focus
 * to the trigger; Tab and outside pointer close it and restore focus.
 */
export function EntryActionsMenu({ actions, label = 'Entry actions' }: {
  actions: EntryAction[];
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const first = menu.current?.querySelector<HTMLButtonElement>('button:not([disabled])');
    first?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []);
        if (!items.length) return;
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === 'ArrowDown'
          ? (index + 1) % items.length
          : (index - 1 + items.length) % items.length;
        items[next]?.focus();
      }
      if (event.key === 'Tab') {
        // Focus leaving the menu closes it without trapping the user.
        if (!menu.current?.contains(document.activeElement)) setOpen(false);
      }
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  return (
    <div className="relative" data-testid="entry-actions-menu">
      <button
        ref={trigger}
        type="button"
        className="m-press inline-flex min-h-11 items-center justify-center gap-1 rounded-xl border border-line bg-surface px-3 text-sm font-medium text-ink hover:border-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        <Ellipsis size={16} aria-hidden="true" /> Actions
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label={label}
          data-testid="entry-actions-list"
          className="absolute right-0 z-30 mt-1 min-w-48 rounded-2xl border border-line bg-elevated p-1 shadow-lg"
        >
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              disabled={action.disabled}
              aria-label={action.label}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-brand ${action.destructive ? 'text-danger hover:bg-danger/10' : 'text-ink hover:bg-lavender/60'} disabled:opacity-40`}
              onClick={() => { action.onSelect(); setOpen(false); trigger.current?.focus(); }}
            >
              {action.icon && <span aria-hidden="true" className="shrink-0">{action.icon}</span>}
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
