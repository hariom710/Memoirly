import { ExpenseJournal } from '../components/ExpenseJournal.js';

export default function ExpensePage() {
  return (
    <div className="p-6">
      <h1 className="mb-6 text-2xl font-semibold">Expense Diary</h1>
      <ExpenseJournal source={{ listExpenses: async () => [], createExpense: async () => {} }} />
      <p className="text-sm text-muted mt-4">
        Track expenses with amounts, currencies, categories and vendors. Summaries calculated locally.
      </p>
    </div>
  );
}