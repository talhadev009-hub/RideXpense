// Central category color map — used across Add Screen, Analytics, Donut charts
export const CATEGORY_COLORS = {
  // Expense categories
  Fuel:               '#F59E0B',
  Petrol:             '#F59E0B',
  Maintenance:        '#3B82F6',
  'Bike Maintenance': '#8B5CF6',
  Food:               '#10B981',
  'Car Wash':         '#60A5FA',
  'Oil Change':       '#60A5FA',
  Puncture:           '#EF4444',
  // Income categories
  Earnings:           '#22C55E',
  'Ride Earnings':    '#22C55E',
  Bonus:              '#06B6D4',
  // Shared
  Other:              '#A78BFA',
  'Misc.':            '#A78BFA',
  Misc:               '#A78BFA',
};

export function getCategoryColor(name) {
  return CATEGORY_COLORS[name] || '#908fa0';
}
