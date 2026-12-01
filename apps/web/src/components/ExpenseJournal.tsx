import { useEffect, useState } from 'react';
import { Card, Label, Input, Button } from './ui.js';
import type { ExpenseValue } from '@memoirly/vault';

/** Expense diary: shows expense entries with amount, currency and category. */
export function ExpenseJournal({ source }: { source: { listExpenses: () => Promise<ExpenseValue[]>; createExpense: (date: string, amount: number, currency: string, category?: string, vendor?: string) => Promise<void> } }) {
  const [message, setMessage] = useState('');
  const [expenses, setExpenses] = useState<ExpenseValue[]>([]);
  const [form, setForm] = useState<{ date: string; amount: number; currency: string; category?: string; vendor?: string }>({ date: new Date().toISOString().slice(0, 10), amount: 0, currency: '' });

  useEffect(() => {
    source.listExpenses().then(setExpenses).catch((error) => setMessage(String(error)));
  }, [source]);

  const createExpense = async () => {
    if (!form.currency) return;
    try {
      setMessage('Saving…');
      await source.createExpense(form.date ?? new Date().toISOString().slice(0, 10), form.amount, form.currency, form.category ?? undefined, form.vendor ?? undefined);
      setMessage('Expense saved.');
      setForm({ date: new Date().toISOString().slice(0, 10), amount: 0, currency: '' });
      const newExpense: ExpenseValue = {
        date: form.date ?? new Date().toISOString().slice(0, 10),
        amount: form.amount,
        currency: form.currency,
        category: form.category,
        vendor: form.vendor,
        createdAt: new Date().toISOString(),
      };
      setExpenses(prev => [...prev, newExpense]);
    } catch (error) { setMessage(String(error)); }
  };

  return (
    <div className="space-y-4">
      {message && <p role="status" className="rounded-xl bg-lavender p-3 text-sm">{message}</p>}
      <Card>
        <h3 className="mb-2 text-lg font-semibold">Log expense</h3>
        <div className="grid grid-cols-2 gap-2">
          <Label htmlFor="amount">Amount</Label>
          <Input id="amount" type="number" min={0} value={form.amount} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
          <Label htmlFor="currency">Currency</Label>
          <Input id="currency" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })} />
          <Label htmlFor="category">Category</Label>
          <Input id="category" value={form.category ?? ''} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <Label htmlFor="vendor">Vendor</Label>
          <Input id="vendor" value={form.vendor ?? ''} onChange={(e) => setForm({ ...form, vendor: e.target.value })} />
        </div>
        <Button onClick={createExpense}>{form.currency ? 'Update' : 'Save'}</Button>
      </Card>

      <Card>
        <h3 className="mb-2 text-lg font-semibold">Expense history</h3>
        {expenses.length === 0 && <p className="text-sm text-muted">No expense entries yet.</p>}
        <div className="space-y-2 max-h-40 overflow-y-auto">
          {expenses.map((e) => (
            <div key={e.date} className="flex items-center gap-2 rounded-xl border p-2 text-sm">
              <span className="font-medium">${e.amount} {e.currency}</span>
              {e.category && <span className="text-muted">({e.category})</span>}
              <span className="text-xs text-muted">{e.date}</span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}