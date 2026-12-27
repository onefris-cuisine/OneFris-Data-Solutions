import type { ColumnDataType, ColumnSchema, DataRow, DataValue } from '../types';

export function isMissingValue(value: DataValue | undefined): boolean {
  if (value === null || value === undefined) return true;
  if (typeof value === 'number') return Number.isNaN(value);
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    return trimmed === '' || trimmed === 'null' || trimmed === 'n/a' || trimmed === 'na' || trimmed === 'nan';
  }
  return false;
}

export function normalizeCellValue(raw: unknown): DataValue {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : null;
  }
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '') return null;
    return raw;
  }
  return String(raw);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?$/;
const SLASH_DATE_RE = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;

export function parseNumericStrict(val: DataValue): number | null {
  if (val === null || val === undefined || typeof val === 'boolean') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const cleaned = val.replace(/,/g, '').trim();
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function detectColumnType(values: DataValue[]): ColumnDataType {
  const nonMissing = values.filter((v) => !isMissingValue(v));
  if (nonMissing.length === 0) return 'unknown';

  let numCount = 0;
  let boolCount = 0;
  let dateCount = 0;

  for (const v of nonMissing) {
    if (typeof v === 'boolean') {
      boolCount++;
      continue;
    }
    if (typeof v === 'number' && Number.isFinite(v)) {
      numCount++;
      continue;
    }
    if (typeof v === 'string') {
      const s = v.trim();
      const lower = s.toLowerCase();
      if (lower === 'true' || lower === 'false' || lower === 'yes' || lower === 'no') {
        boolCount++;
        continue;
      }
      if (ISO_DATE_RE.test(s) || SLASH_DATE_RE.test(s)) {
        const parsed = Date.parse(s);
        if (!Number.isNaN(parsed)) {
          dateCount++;
          continue;
        }
      }
      if (parseNumericStrict(s) !== null) {
        numCount++;
        continue;
      }
    }
  }

  const total = nonMissing.length;
  const threshold = 0.85;
  if (numCount / total >= threshold) return 'number';
  if (boolCount / total >= threshold) return 'boolean';
  if (dateCount / total >= threshold) return 'date';
  return 'string';
}

export function buildColumnSchemas(
  rows: DataRow[],
  columnNames: string[],
  existing?: ColumnSchema[]
): ColumnSchema[] {
  const existingMap = new Map<string, ColumnSchema>();
  existing?.forEach((c) => existingMap.set(c.name, c));

  return columnNames.map((name) => {
    const prev = existingMap.get(name);
    const colValues = rows.map((r) => r[name] ?? null);
    let missingCount = 0;
    const uniqueSet = new Set<string>();
    const sampleValues: string[] = [];

    for (const v of colValues) {
      if (isMissingValue(v)) {
        missingCount++;
      } else {
        const str = String(v);
        if (!uniqueSet.has(str) && sampleValues.length < 4) {
          sampleValues.push(str);
        }
        uniqueSet.add(str);
      }
    }

    const resolvedType =
      prev?.typeLocked ? prev.type : detectColumnType(colValues);

    return {
      name,
      originalName: prev?.originalName ?? name,
      type: resolvedType,
      typeLocked: prev?.typeLocked,
      missingCount,
      uniqueCount: uniqueSet.size,
      sampleValues,
      isCalculated: prev?.isCalculated,
      formula: prev?.formula,
    };
  });
}

export function countMissingCells(rows: DataRow[], columnNames: string[]): number {
  let count = 0;
  for (const row of rows) {
    for (const col of columnNames) {
      if (isMissingValue(row[col])) count++;
    }
  }
  return count;
}

export function getRowSignature(row: DataRow, columnNames: string[]): string {
  return JSON.stringify(
    columnNames.map((c) => {
      const v = row[c];
      return v === undefined || v === null ? null : typeof v === 'string' ? v.trim() : v;
    })
  );
}

export function findDuplicateRowIndices(rows: DataRow[], columnNames: string[]): number[] {
  const seen = new Set<string>();
  const duplicates: number[] = [];
  rows.forEach((row, index) => {
    const sig = getRowSignature(row, columnNames);
    if (seen.has(sig)) {
      duplicates.push(index);
    } else {
      seen.add(sig);
    }
  });
  return duplicates;
}

export function convertColumnValues(
  rows: DataRow[],
  column: string,
  targetType: ColumnDataType
): { rows: DataRow[]; affected: number; failed: number } {
  let affected = 0;
  let failed = 0;

  const updated = rows.map((row) => {
    const val = row[column];
    if (isMissingValue(val)) return row;

    let nextVal: DataValue = val;
    if (targetType === 'number') {
      const n = parseNumericStrict(val);
      if (n !== null) {
        nextVal = n;
      } else {
        failed++;
        return row;
      }
    } else if (targetType === 'string') {
      nextVal = String(val);
    } else if (targetType === 'boolean') {
      if (typeof val === 'boolean') {
        nextVal = val;
      } else {
        const lower = String(val).trim().toLowerCase();
        if (['true', 'yes', '1', 'y'].includes(lower)) nextVal = true;
        else if (['false', 'no', '0', 'n'].includes(lower)) nextVal = false;
        else {
          failed++;
          return row;
        }
      }
    } else if (targetType === 'date') {
      const parsed = Date.parse(String(val));
      if (!Number.isNaN(parsed)) {
        nextVal = new Date(parsed).toISOString().slice(0, 10);
      } else {
        failed++;
        return row;
      }
    }

    if (nextVal !== val) affected++;
    return { ...row, [column]: nextVal };
  });

  return { rows: updated, affected, failed };
}

export function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Safe arithmetic expression parser for calculated columns.
 * Supports column references wrapped in [Column Name], numeric literals,
 * parentheses, and operators + - * /. No eval() or Function() used.
 */
type Token =
  | { type: 'number'; value: number }
  | { type: 'op'; value: '+' | '-' | '*' | '/' }
  | { type: 'lparen' }
  | { type: 'rparen' };

function tokenizeExpression(expr: string, row: DataRow): Token[] | null {
  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '[') {
      const end = expr.indexOf(']', i + 1);
      if (end === -1) return null;
      const colName = expr.slice(i + 1, end).trim();
      const num = parseNumericStrict(row[colName] ?? null);
      if (num === null) return null;
      tokens.push({ type: 'number', value: num });
      i = end + 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'lparen' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen' });
      i++;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    if (/[\d.]/.test(ch)) {
      let numStr = '';
      while (i < expr.length && /[\d.]/.test(expr[i])) {
        numStr += expr[i];
        i++;
      }
      const parsed = Number(numStr);
      if (!Number.isFinite(parsed)) return null;
      tokens.push({ type: 'number', value: parsed });
      continue;
    }

    return null;
  }

  return tokens;
}

export function evaluateFormulaForRow(formula: string, row: DataRow): number | null {
  const tokens = tokenizeExpression(formula, row);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;

  function parseExpression(): number | null {
    let left = parseTerm();
    if (left === null) return null;

    while (pos < tokens!.length) {
      const t = tokens![pos];
      if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
        pos++;
        const right = parseTerm();
        if (right === null) return null;
        left = t.value === '+' ? left + right : left - right;
      } else {
        break;
      }
    }
    return left;
  }

  function parseTerm(): number | null {
    let left = parseFactor();
    if (left === null) return null;

    while (pos < tokens!.length) {
      const t = tokens![pos];
      if (t.type === 'op' && (t.value === '*' || t.value === '/')) {
        pos++;
        const right = parseFactor();
        if (right === null) return null;
        if (t.value === '/') {
          if (right === 0) return null;
          left = left / right;
        } else {
          left = left * right;
        }
      } else {
        break;
      }
    }
    return left;
  }

  function parseFactor(): number | null {
    if (pos >= tokens!.length) return null;
    const t = tokens![pos];

    if (t.type === 'op' && (t.value === '+' || t.value === '-')) {
      pos++;
      const operand = parseFactor();
      if (operand === null) return null;
      return t.value === '-' ? -operand : operand;
    }

    if (t.type === 'number') {
      pos++;
      return t.value;
    }

    if (t.type === 'lparen') {
      pos++;
      const inner = parseExpression();
      if (inner === null) return null;
      const close = tokens![pos];
      if (!close || close.type !== 'rparen') return null;
      pos++;
      return inner;
    }

    return null;
  }

  const result = parseExpression();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) return null;
  return Math.round(result * 10000) / 10000;
}

export function validateFormulaColumns(formula: string, columnNames: string[]): {
  valid: boolean;
  error?: string;
} {
  const trimmed = formula.trim();
  if (!trimmed) return { valid: false, error: 'Enter a formula expression.' };

  const refs = Array.from(trimmed.matchAll(/\[([^\]]+)\]/g)).map((m) => m[1].trim());
  if (refs.length === 0) {
    return { valid: false, error: 'Reference at least one column using brackets, e.g. [income] - [expenditure].' };
  }

  for (const ref of refs) {
    if (!columnNames.includes(ref)) {
      return { valid: false, error: `Column "[${ref}]" was not found in this dataset.` };
    }
  }

  // Test syntax with dummy row of 1s
  const dummyRow: DataRow = {};
  for (const c of columnNames) dummyRow[c] = 1;
  const testResult = evaluateFormulaForRow(trimmed, dummyRow);
  if (testResult === null) {
    return { valid: false, error: 'Formula syntax error. Use numbers, [Column Name], +, -, *, /, and parentheses.' };
  }

  return { valid: true };
}
