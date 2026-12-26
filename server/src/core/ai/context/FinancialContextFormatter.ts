export const FILS_PER_AED = 100;

export const FINANCIAL_UNIT_SYSTEM_INSTRUCTION =
  'All monetary source values use integer fils. 100 fils = AED 1. Never interpret fils as AED. Use the provided formatted AED values for financial explanations. Do not multiply or divide already formatted AED values again.';

/**
 * Formats an integer-fils amount explicitly as AED with 2 decimal places for LLM consumption.
 * Examples:
 * - 100000000 -> "AED 1,000,000.00"
 * - 100000    -> "AED 1,000.00"
 * - 100       -> "AED 1.00"
 * - 0         -> "AED 0.00"
 * - -50000    -> "-AED 500.00"
 * - null/undefined/invalid -> "N/A"
 */
export function formatFilsAsExplicitAed(fils: number | null | undefined): string {
  if (fils === null || fils === undefined || !Number.isSafeInteger(fils)) {
    return 'N/A';
  }
  const isNegative = fils < 0;
  const absAed = Math.abs(fils) / FILS_PER_AED;
  const formatted = absAed.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return isNegative ? `-AED ${formatted}` : `AED ${formatted}`;
}

export function isFilsFieldKey(key: string): boolean {
  return key.length > 4 && key.endsWith('Fils');
}

export function renameFilsKeyToAedKey(key: string): string {
  return `${key.slice(0, -4)}Aed`;
}

function transformNode(node: unknown, seen: WeakSet<object>): unknown {
  if (node === null || node === undefined) {
    return node;
  }
  if (typeof node !== 'object') {
    return node;
  }
  if (seen.has(node)) {
    return '[CIRCULAR_REF]';
  }
  seen.add(node);

  if (Array.isArray(node)) {
    return node.map((item) => transformNode(item, seen));
  }

  const input = node as Record<string, unknown>;
  const output: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(input)) {
    if (isFilsFieldKey(key)) {
      const aedKey = renameFilsKeyToAedKey(key);
      if (value === null || value === undefined) {
        output[aedKey] = 'N/A';
      } else if (typeof value === 'number') {
        output[aedKey] = formatFilsAsExplicitAed(value);
      } else {
        output[aedKey] = 'N/A';
      }
      // Deliberately omit raw integer *Fils key from LLM-facing JSON
      continue;
    }

    output[key] = transformNode(value, seen);
  }

  return output;
}

/**
 * Pure, non-mutating converter that prepares any backend context object for LLM serialization:
 * - Removes raw integer `*Fils` keys so models cannot misread fils as AED (100x error).
 * - Replaces every `*Fils` field with an explicit formatted `*Aed` string ("AED 1,000,000.00").
 * - Attaches a root `financialUnitPolicy` distinguishing demo planning data from verified actuals.
 * - Preserves exact integer-fils values inside the backend domain layer untouched.
 */
export function formatFinancialContextForLLM(context: unknown): unknown {
  const transformed = transformNode(context, new WeakSet<object>());

  if (!transformed || typeof transformed !== 'object' || Array.isArray(transformed)) {
    return transformed;
  }

  const record = transformed as Record<string, unknown>;
  const isDemoData =
    record.isDemoData === true ||
    (record.snapshot &&
      typeof record.snapshot === 'object' &&
      !Array.isArray(record.snapshot) &&
      (record.snapshot as Record<string, unknown>).isDemoData === true);

  return {
    financialUnitPolicy: {
      currency: 'AED',
      sourceStorageUnit: 'integer_fils',
      conversionRule: '100 fils = AED 1.00 (already converted below — do NOT divide or multiply)',
      examples: [
        '100000000 fils = AED 1,000,000.00',
        '100000 fils = AED 1,000.00',
        '100 fils = AED 1.00',
      ],
      dataClassification: isDemoData
        ? 'DEMO_PLANNING_DATA_NOT_VERIFIED_COMPANY_ACTUALS'
        : 'VERIFIED_COMPANY_DATA',
    },
    ...record,
  };
}
