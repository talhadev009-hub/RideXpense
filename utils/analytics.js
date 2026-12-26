export function getMonthlyEntries(entries, month, year) {
  if (!Array.isArray(entries)) return [];
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  return entries.filter(entry => typeof entry?.date === 'string' && entry.date.startsWith(monthKey));
}

export function calculateTotals(entries) {
  const safe = Array.isArray(entries) ? entries : [];
  const income = safe
    .filter(entry => entry?.type === 'income')
    .reduce((sum, entry) => sum + (Number(entry?.amount) || 0), 0);

  const expense = safe
    .filter(entry => entry?.type === 'expense')
    .reduce((sum, entry) => sum + (Number(entry?.amount) || 0), 0);

  return {
    income,
    expense,
    savings: income - expense,
  };
}

export function getCategoryBreakdown(entries) {
  const safe = Array.isArray(entries) ? entries : [];
  return safe
    .filter(entry => entry?.type === 'expense')
    .reduce((totals, entry) => {
      const cat = entry?.category || 'Other';
      totals[cat] = (totals[cat] || 0) + (Number(entry?.amount) || 0);
      return totals;
    }, {});
}
