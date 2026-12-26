import type { FilsAmount } from './models';

const FILS_PER_AED = 100;

/**
 * Decimal-safe integer money utilities for UAE Dirhams (AED).
 * All calculations operate on exact integer fils (1 AED = 100 fils) to avoid
 * IEEE-754 floating-point drift in financial totals, targets, and variance math.
 */
export function aedToFils(aed: number): FilsAmount {
  if (!Number.isFinite(aed)) {
    throw new RangeError('AED amount must be a finite number.');
  }
  const rounded = Math.round((aed + Number.EPSILON) * FILS_PER_AED);
  if (!Number.isSafeInteger(rounded)) {
    throw new RangeError('AED amount exceeds safe integer fils range.');
  }
  return rounded as FilsAmount;
}

export function filsFromInteger(fils: number): FilsAmount {
  if (!Number.isSafeInteger(fils)) {
    throw new RangeError('Fils amount must be a safe integer.');
  }
  return fils as FilsAmount;
}

export function filsToAed(fils: FilsAmount): number {
  return fils / FILS_PER_AED;
}

export function addFils(...amounts: readonly FilsAmount[]): FilsAmount {
  let sum = 0;
  for (const amount of amounts) {
    if (!Number.isSafeInteger(amount)) {
      throw new RangeError('Cannot sum non-integer fils value.');
    }
    sum += amount;
    if (!Number.isSafeInteger(sum)) {
      throw new RangeError('Fils sum exceeded safe integer bounds.');
    }
  }
  return sum as FilsAmount;
}

export function subtractFils(a: FilsAmount, b: FilsAmount): FilsAmount {
  const diff = a - b;
  if (!Number.isSafeInteger(diff)) {
    throw new RangeError('Fils subtraction exceeded safe integer bounds.');
  }
  return diff as FilsAmount;
}

/**
 * Safe integer division for monthly target splits (e.g. 1,000,000 AED / 12 = 83,333.33 AED).
 * Rounds to the nearest integer fils; callers displaying rounded whole AED can format explicitly.
 */
export function divideFilsRounded(total: FilsAmount, divisor: number): FilsAmount {
  if (!Number.isSafeInteger(divisor) || divisor <= 0) {
    throw new RangeError('Divisor must be a positive safe integer.');
  }
  return Math.round(total / divisor) as FilsAmount;
}

/**
 * Computes basis points (10000 = 100.00%) using integer arithmetic to avoid float drift.
 */
export function ratioBasisPoints(numerator: FilsAmount, denominator: FilsAmount): number {
  if (denominator <= 0) return 0;
  return Math.round((numerator * 10_000) / denominator);
}

export function formatBasisPointsPct(bps: number): string {
  return `${(bps / 100).toFixed(1)}%`;
}

export function formatFilsAsAed(fils: FilsAmount, options?: { showDecimals?: boolean }): string {
  const aed = fils / FILS_PER_AED;
  if (options?.showDecimals) {
    return `AED ${aed.toLocaleString('en-AE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `AED ${Math.round(aed).toLocaleString('en-AE')}`;
}
