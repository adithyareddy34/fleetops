/**
 * Format integer paise into formatted INR currency string (₹).
 * ₹1 = 100 paise.
 */
export function formatCurrency(paise: number | string | null | undefined): string {
  if (paise === null || paise === undefined) return '₹0.00';
  const val = typeof paise === 'string' ? parseFloat(paise) : paise;
  if (isNaN(val)) return '₹0.00';
  return (val / 100).toLocaleString('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Format ISO date string into readable Indian / standard date format.
 */
export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/**
 * Format ISO date string into readable date and time.
 */
export function formatDateTime(date: string | Date | null | undefined): string {
  if (!date) return '—';
  const d = new Date(date);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Format meter hours.
 */
export function formatMeterHours(hours: number | string | null | undefined): string {
  if (hours === null || hours === undefined) return '0.0 hrs';
  const val = typeof hours === 'string' ? parseFloat(hours) : hours;
  return `${val.toFixed(1)} hrs`;
}

/**
 * Format fuel tank percentage.
 */
export function formatFuel(percent: number | string | null | undefined): string {
  if (percent === null || percent === undefined) return '0%';
  const val = typeof percent === 'string' ? parseInt(percent, 10) : percent;
  return `${Math.round(val)}%`;
}
