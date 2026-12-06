/**
 * Woodworking unit parsing, formatting, and board-foot math.
 * Internally all calculations use inches (for imperial) or millimeters (for metric),
 * or convert cleanly to the active unit system.
 */

const MM_PER_INCH = 25.4;

/**
 * Parse a dimension string in either imperial or metric.
 * Supports:
 *   - "24", "24.5"
 *   - "12 3/4", "12-3/4", "3/16", "1/8\""
 *   - "600mm", "60cm"
 *   - "4'", "4' 6\"", "4ft 6in"
 * Returns a positive number in the requested `targetUnit` ('in' | 'mm'), or NaN if invalid.
 */
export function parseDimension(raw, targetUnit = 'in') {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw > 0 ? raw : NaN;
  }
  if (typeof raw !== 'string') return NaN;

  let s = raw.trim().toLowerCase();
  if (!s) return NaN;

  // Explicit metric suffix
  if (s.endsWith('mm')) {
    const val = parseFloat(s.slice(0, -2).trim());
    if (!Number.isFinite(val) || val <= 0) return NaN;
    return targetUnit === 'in' ? val / MM_PER_INCH : val;
  }
  if (s.endsWith('cm')) {
    const val = parseFloat(s.slice(0, -2).trim());
    if (!Number.isFinite(val) || val <= 0) return NaN;
    const mm = val * 10;
    return targetUnit === 'in' ? mm / MM_PER_INCH : mm;
  }
  if (s.endsWith('m') && !s.endsWith('mm') && !s.endsWith('cm')) {
    const val = parseFloat(s.slice(0, -1).trim());
    if (!Number.isFinite(val) || val <= 0) return NaN;
    const mm = val * 1000;
    return targetUnit === 'in' ? mm / MM_PER_INCH : mm;
  }

  // Strip trailing inch quotes/suffixes
  s = s.replace(/\s*(inches|inch|in|")\s*$/i, '').trim();

  // Feet + inches, e.g. "4' 6" or "4ft 6" or "8'"
  const feetMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft|feet|foot)\s*(.*)$/);
  if (feetMatch) {
    const feet = parseFloat(feetMatch[1]);
    const rest = feetMatch[2].trim();
    const extraInches = rest ? parseImperialInches(rest) : 0;
    if (!Number.isFinite(feet) || !Number.isFinite(extraInches)) return NaN;
    const totalInches = feet * 12 + extraInches;
    if (totalInches <= 0) return NaN;
    return targetUnit === 'mm' ? totalInches * MM_PER_INCH : totalInches;
  }

  if (targetUnit === 'mm') {
    // Plain number or fraction entered while in metric mode
    const plain = Number(s);
    if (Number.isFinite(plain) && plain > 0) return plain;
    // Allow fraction fallback (treated as inches -> mm)
    const fracIn = parseImperialInches(s);
    return Number.isFinite(fracIn) && fracIn > 0 ? fracIn * MM_PER_INCH : NaN;
  }

  const inches = parseImperialInches(s);
  return Number.isFinite(inches) && inches > 0 ? inches : NaN;
}

function parseImperialInches(s) {
  const clean = s.replace(/"/g, '').trim();
  if (!clean) return NaN;

  // Mixed fraction: "12 3/4" or "12-3/4"
  const mixed = clean.match(/^(\d+)\s*[-\s]\s*(\d+)\s*\/\s*(\d+)$/);
  if (mixed) {
    const whole = parseInt(mixed[1], 10);
    const num = parseInt(mixed[2], 10);
    const den = parseInt(mixed[3], 10);
    if (den === 0) return NaN;
    return whole + num / den;
  }

  // Simple fraction: "3/16"
  const frac = clean.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (frac) {
    const num = parseInt(frac[1], 10);
    const den = parseInt(frac[2], 10);
    if (den === 0) return NaN;
    return num / den;
  }

  // Decimal
  const dec = Number(clean);
  return Number.isFinite(dec) ? dec : NaN;
}

/**
 * Format a dimension for display in the active unit ('in' | 'mm').
 * Imperial values are rounded to the nearest 1/32" (or 1/16" if precision=16)
 * and formatted as clean mixed fractions like `12 3/4"`.
 */
export function formatDimension(value, unit = 'in', precision = 16) {
  if (!Number.isFinite(value)) return '—';
  if (unit === 'mm') {
    const rounded = Math.round(value * 10) / 10;
    return `${rounded % 1 === 0 ? rounded.toFixed(0) : rounded.toFixed(1)} mm`;
  }

  const totalThirtySeconds = Math.round(value * precision);
  const whole = Math.floor(totalThirtySeconds / precision);
  let rem = totalThirtySeconds % precision;
  if (rem === 0) return `${whole}"`;

  let den = precision;
  while (rem % 2 === 0 && den % 2 === 0) {
    rem /= 2;
    den /= 2;
  }
  return whole > 0 ? `${whole} ${rem}/${den}"` : `${rem}/${den}"`;
}

/**
 * Convert a numeric value between 'in' and 'mm'.
 */
export function convertUnit(value, fromUnit, toUnit) {
  if (fromUnit === toUnit || !Number.isFinite(value)) return value;
  return fromUnit === 'in' ? value * MM_PER_INCH : value / MM_PER_INCH;
}

/**
 * Calculate Board Feet: (Thickness_in * Width_in * Length_in) / 144.
 * If unit === 'mm', converts dimensions to inches first.
 */
export function calcBoardFeet(thickness, width, length, unit = 'in') {
  const t = unit === 'mm' ? thickness / MM_PER_INCH : thickness;
  const w = unit === 'mm' ? width / MM_PER_INCH : width;
  const l = unit === 'mm' ? length / MM_PER_INCH : length;
  if ([t, w, l].some((v) => !Number.isFinite(v) || v <= 0)) return 0;
  return (t * w * l) / 144;
}

/**
 * Calculate area in square feet (from inches or mm).
 */
export function calcSqFeet(width, length, unit = 'in') {
  const w = unit === 'mm' ? width / MM_PER_INCH : width;
  const l = unit === 'mm' ? length / MM_PER_INCH : length;
  if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return 0;
  return (w * l) / 144;
}
