export function getMonthlyEntries(entries, month, year) {
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  return entries.filter(entry => entry.date.startsWith(monthKey));
}

export function calculateTotals(entries) {
  const income = entries
    .filter(entry => entry.type === 'income')
    .reduce((sum, entry) => sum + entry.amount, 0);

  const expense = entries
    .filter(entry => entry.type === 'expense')
    .reduce((sum, entry) => sum + entry.amount, 0);

  return {
    income,
    expense,
    savings: income - expense,
  };
}

export function getCategoryBreakdown(entries) {
  return entries
    .filter(entry => entry.type === 'expense')
    .reduce((totals, entry) => {
      totals[entry.category] = (totals[entry.category] || 0) + entry.amount;
      return totals;
    }, {});
}
