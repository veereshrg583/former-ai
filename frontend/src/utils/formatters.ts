const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const indianNumberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

export function formatINR(amount: number, showDecimals = false): string {
  const absFormatted = showDecimals
    ? inrDecimalFormatter.format(Math.abs(amount))
    : inrFormatter.format(Math.round(Math.abs(amount)));
  return amount < 0 ? `-₹${absFormatted}` : `₹${absFormatted}`;
}

export function formatIndianNumber(value: number, maxDecimals = 2): string {
  if (maxDecimals === 0) {
    return inrFormatter.format(Math.round(value));
  }
  return indianNumberFormatter.format(Number(value.toFixed(maxDecimals)));
}

export function formatSignedQuintals(value: number): string {
  const rounded = Number(value.toFixed(2));
  const formatted = indianNumberFormatter.format(Math.abs(rounded));
  if (rounded > 0) return `+${formatted} q`;
  if (rounded < 0) return `-${formatted} q`;
  return `0 q`;
}

export function formatSignedPct(value: number): string {
  const rounded = Number(value.toFixed(2));
  const formatted = Math.abs(rounded).toFixed(2);
  if (rounded > 0) return `+${formatted}%`;
  if (rounded < 0) return `-${formatted}%`;
  return `0.00%`;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatISTTimestamp(isoString?: string | null): string {
  if (!isoString) return '—';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  const formatted = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  }).format(parsed);
  return `${formatted.replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase())} IST`;
}
