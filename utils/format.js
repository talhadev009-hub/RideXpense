export function formatK(value) {
  if (value < 1000) return value.toString();

  const truncated = Math.floor(value / 100) / 10;

  return (truncated % 1 === 0
    ? truncated.toFixed(0)
    : truncated
  ) + 'K';
}
