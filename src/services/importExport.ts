import * as XLSX from 'xlsx';
import type { ColumnSchema, DataRow, Dataset } from '../types';
import {
  buildColumnSchemas,
  countMissingCells,
  findDuplicateRowIndices,
  normalizeCellValue,
} from '../utils/dataProcessing';
import { generateId, sanitizeFileName } from '../utils/formatters';
import { SAMPLE_DISTRICT_TARGETS, SAMPLE_HOUSEHOLD_ROWS } from '../utils/sampleData';

export const ACCEPTED_EXTENSIONS = ['.xlsx', '.xls', '.csv'] as const;
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB browser safety cap

export interface ParsedWorkbookMeta {
  fileName: string;
  fileType: 'xlsx' | 'xls' | 'csv';
  fileSize: number;
  sheetNames: string[];
  workbook: XLSX.WorkBook;
}

export interface ParsedSheetData {
  sheetName: string;
  columns: ColumnSchema[];
  rows: DataRow[];
  missingTotal: number;
  duplicateCount: number;
}

export function validateUploadFile(file: File): {
  valid: boolean;
  fileType?: 'xlsx' | 'xls' | 'csv';
  error?: string;
} {
  const lower = file.name.toLowerCase();
  let fileType: 'xlsx' | 'xls' | 'csv' | undefined;
  if (lower.endsWith('.xlsx')) fileType = 'xlsx';
  else if (lower.endsWith('.xls')) fileType = 'xls';
  else if (lower.endsWith('.csv')) fileType = 'csv';

  if (!fileType) {
    return {
      valid: false,
      error: 'Unsupported file format. Please upload an Excel (.xlsx, .xls) or CSV (.csv) file.',
    };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected file is empty.' };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      valid: false,
      error: 'File exceeds the 25 MB browser processing limit. Please split the dataset and try again.',
    };
  }

  return { valid: true, fileType };
}

export async function readSpreadsheetFile(file: File): Promise<ParsedWorkbookMeta> {
  const validation = validateUploadFile(file);
  if (!validation.valid || !validation.fileType) {
    throw new Error(validation.error || 'Invalid file.');
  }

  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, {
    type: 'array',
    cellDates: true,
    raw: false,
  });

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error('No worksheets or tabular data were found inside this file.');
  }

  return {
    fileName: file.name,
    fileType: validation.fileType,
    fileSize: file.size,
    sheetNames: workbook.SheetNames,
    workbook,
  };
}

export function parseWorksheet(workbook: XLSX.WorkBook, sheetName: string): ParsedSheetData {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) {
    throw new Error(`Worksheet "${sheetName}" could not be found.`);
  }

  // Read as array of arrays to preserve exact header order and handle blank headers cleanly
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: null,
    blankrows: false,
    raw: true,
  });

  if (matrix.length === 0) {
    throw new Error(`Worksheet "${sheetName}" contains no rows.`);
  }

  const headerRow = matrix[0] ?? [];
  const usedNames = new Set<string>();
  const columnNames: string[] = [];

  for (let i = 0; i < headerRow.length; i++) {
    const rawHeader = headerRow[i];
    let name = rawHeader !== null && rawHeader !== undefined ? String(rawHeader).trim() : '';
    if (!name) name = `Column_${i + 1}`;
    let candidate = name;
    let suffix = 2;
    while (usedNames.has(candidate)) {
      candidate = `${name}_${suffix++}`;
    }
    usedNames.add(candidate);
    columnNames.push(candidate);
  }

  if (columnNames.length === 0) {
    throw new Error(`Worksheet "${sheetName}" contains no column headers.`);
  }

  const rows: DataRow[] = [];
  for (let r = 1; r < matrix.length; r++) {
    const arr = matrix[r];
    if (!Array.isArray(arr)) continue;
    const rowObj: DataRow = {};
    let hasValue = false;
    for (let c = 0; c < columnNames.length; c++) {
      const normalized = normalizeCellValue(arr[c]);
      rowObj[columnNames[c]] = normalized;
      if (normalized !== null) hasValue = true;
    }
    if (hasValue) rows.push(rowObj);
  }

  if (rows.length === 0) {
    throw new Error(`Worksheet "${sheetName}" has headers but no data records.`);
  }

  const columns = buildColumnSchemas(rows, columnNames);
  const missingTotal = countMissingCells(rows, columnNames);
  const duplicateCount = findDuplicateRowIndices(rows, columnNames).length;

  return {
    sheetName,
    columns,
    rows,
    missingTotal,
    duplicateCount,
  };
}

export function createDatasetFromParsedSheet(
  meta: ParsedWorkbookMeta,
  parsed: ParsedSheetData,
  datasetName: string,
  projectId: string | null
): Dataset {
  const now = new Date().toISOString();
  const safeName = datasetName.trim() || meta.fileName.replace(/\.(xlsx|xls|csv)$/i, '');

  return {
    id: generateId('ds'),
    name: safeName,
    fileName: meta.fileName,
    fileType: meta.fileType,
    fileSize: meta.fileSize,
    sheetName: parsed.sheetName,
    availableSheets: meta.sheetNames,
    projectId,
    importedAt: now,
    updatedAt: now,
    isModified: false,
    originalColumns: parsed.columns.map((c) => ({ ...c })),
    originalRows: parsed.rows.map((r) => ({ ...r })),
    columns: parsed.columns,
    rows: parsed.rows,
    undoStack: [],
    cleaningLog: [],
    missingTotal: parsed.missingTotal,
    duplicateCount: parsed.duplicateCount,
  };
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRowsToCsv(rows: DataRow[], columns: string[], filename: string) {
  const escapeCsvCell = (val: unknown): string => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [columns.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(columns.map((col) => escapeCsvCell(row[col])).join(','));
  }

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlob(blob, `${sanitizeFileName(filename)}.csv`);
}

export function exportRowsToExcel(
  rows: DataRow[],
  columns: string[],
  filename: string,
  sheetName = 'Data'
) {
  const orderedRows = rows.map((row) => {
    const obj: Record<string, unknown> = {};
    for (const col of columns) {
      obj[col] = row[col] ?? '';
    }
    return obj;
  });

  const ws = XLSX.utils.json_to_sheet(orderedRows, { header: columns });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31) || 'Data');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, `${sanitizeFileName(filename)}.xlsx`);
}

export function downloadSampleExcelFile() {
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.json_to_sheet(SAMPLE_HOUSEHOLD_ROWS);
  const ws2 = XLSX.utils.json_to_sheet(SAMPLE_DISTRICT_TARGETS);
  XLSX.utils.book_append_sheet(wb, ws1, 'Households');
  XLSX.utils.book_append_sheet(wb, ws2, 'District_Targets');
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob = new Blob([out], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  downloadBlob(blob, 'OneFris_Sample_Household_Survey.xlsx');
}
