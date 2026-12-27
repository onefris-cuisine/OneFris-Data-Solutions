import * as XLSX from 'xlsx';
import type { DataRow, DataValue } from '../types';

export interface DriveFileSummary {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
}

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface ParsedSheetResult {
  spreadsheetId: string;
  spreadsheetTitle: string;
  sheetTitle: string;
  headers: string[];
  rows: DataRow[];
}

export interface GoogleFormSummary {
  formId: string;
  title: string;
  description?: string;
  linkedSheetId?: string;
  questionCount: number;
  questions: Array<{ questionId: string; title: string }>;
}

export interface GoogleFormResponsesResult {
  form: GoogleFormSummary;
  headers: string[];
  rows: DataRow[];
}

async function handleGoogleError(res: Response, fallback: string): Promise<never> {
  if (res.status === 401) {
    throw new Error('Google session expired (401). Please sign in with Google again.');
  }
  const text = await res.text().catch(() => '');
  let message = fallback;
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string } };
    if (parsed.error?.message) message = parsed.error.message;
  } catch {
    if (text) message = text.slice(0, 220);
  }
  throw new Error(`${message} (HTTP ${res.status})`);
}

function normalizeCellValue(val: unknown): DataValue {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  const s = String(val).trim();
  if (s === '') return null;
  if (/^-?\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return s;
}

/**
 * List authorized Google Drive files filtered to spreadsheets, Excel, CSV, and Google Forms.
 */
export async function listDriveDataFiles(
  accessToken: string,
  filter: 'all' | 'sheets' | 'forms' | 'files' = 'all'
): Promise<DriveFileSummary[]> {
  const mimeClauses =
    filter === 'sheets'
      ? ["mimeType='application/vnd.google-apps.spreadsheet'"]
      : filter === 'forms'
        ? ["mimeType='application/vnd.google-apps.form'"]
        : filter === 'files'
          ? [
              "mimeType='text/csv'",
              "mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'",
              "mimeType='application/vnd.ms-excel'",
            ]
          : [
              "mimeType='application/vnd.google-apps.spreadsheet'",
              "mimeType='application/vnd.google-apps.form'",
              "mimeType='text/csv'",
              "mimeType='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'",
              "mimeType='application/vnd.ms-excel'",
            ];

  const q = `trashed=false and (${mimeClauses.join(' or ')})`;
  const params = new URLSearchParams({
    q,
    pageSize: '40',
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size)',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) await handleGoogleError(res, 'Unable to list Google Drive files');
  const data = (await res.json()) as { files?: DriveFileSummary[] };
  return data.files ?? [];
}

/**
 * Download an Excel/CSV file from Google Drive (or export Google Sheet as xlsx) and parse rows via SheetJS.
 */
export async function importDriveFileRows(
  accessToken: string,
  file: DriveFileSummary
): Promise<{ sheetName: string; rows: DataRow[]; availableSheets: string[] }> {
  const safeId = encodeURIComponent(file.id);
  const isGoogleSheet = file.mimeType === 'application/vnd.google-apps.spreadsheet';
  const url = isGoogleSheet
    ? `https://www.googleapis.com/drive/v3/files/${safeId}/export?mimeType=${encodeURIComponent(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      )}`
    : `https://www.googleapis.com/drive/v3/files/${safeId}?alt=media`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) await handleGoogleError(res, `Unable to download "${file.name}"`);

  const buf = await res.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0] ?? 'Sheet1';
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
    defval: null,
    raw: true,
  });
  const rows: DataRow[] = rawRows.map((r) => {
    const clean: DataRow = {};
    for (const [k, v] of Object.entries(r)) {
      clean[k] = normalizeCellValue(v);
    }
    return clean;
  });

  return { sheetName, rows, availableSheets: wb.SheetNames };
}

/**
 * Discover dynamic sheet tab names inside a Google Spreadsheet (never hardcode Sheet1).
 */
export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<{ title: string; sheets: SheetTabMeta[] }> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}?fields=properties.title,sheets.properties(sheetId,title,gridProperties)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) await handleGoogleError(res, 'Unable to load Google Sheet metadata');

  const data = (await res.json()) as {
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  return {
    title: data.properties?.title ?? 'Untitled Spreadsheet',
    sheets: (data.sheets ?? []).map((s) => ({
      sheetId: s.properties?.sheetId ?? 0,
      title: s.properties?.title ?? 'Sheet',
      rowCount: s.properties?.gridProperties?.rowCount ?? 0,
      columnCount: s.properties?.gridProperties?.columnCount ?? 0,
    })),
  };
}

/**
 * Read values from a specific worksheet tab inside a Google Spreadsheet.
 */
export async function readSpreadsheetTab(
  accessToken: string,
  spreadsheetId: string,
  spreadsheetTitle: string,
  sheetTitle: string
): Promise<ParsedSheetResult> {
  const safeId = encodeURIComponent(spreadsheetId.trim());
  const escapedRange = encodeURIComponent(`'${sheetTitle.replace(/'/g, "''")}'!A1:ZZ5000`);
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${safeId}/values/${escapedRange}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) await handleGoogleError(res, 'Unable to read worksheet values');

  const data = (await res.json()) as { values?: unknown[][] };
  const matrix = data.values ?? [];
  if (matrix.length === 0) {
    return { spreadsheetId, spreadsheetTitle, sheetTitle, headers: [], rows: [] };
  }

  const headerRow = matrix[0].map((h, i) => String(h ?? `Column_${i + 1}`).trim() || `Column_${i + 1}`);
  const rows: DataRow[] = matrix.slice(1).map((line) => {
    const obj: DataRow = {};
    headerRow.forEach((h, i) => {
      obj[h] = normalizeCellValue(line[i]);
    });
    return obj;
  });

  return { spreadsheetId, spreadsheetTitle, sheetTitle, headers: headerRow, rows };
}

/**
 * Read a Google Form schema (question labels + linked response sheet) and all authorized responses.
 */
export async function fetchGoogleFormAndResponses(
  accessToken: string,
  formId: string
): Promise<GoogleFormResponsesResult> {
  const safeFormId = encodeURIComponent(formId.trim());
  const formRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!formRes.ok) await handleGoogleError(formRes, 'Unable to retrieve Google Form metadata');

  const formData = (await formRes.json()) as {
    formId?: string;
    info?: { title?: string; description?: string };
    linkedSheetId?: string;
    items?: Array<{
      title?: string;
      questionItem?: { question?: { questionId?: string } };
      questionGroupItem?: { questions?: Array<{ questionId?: string }> };
    }>;
  };

  const questions: Array<{ questionId: string; title: string }> = [];
  for (const item of formData.items ?? []) {
    if (item.questionItem?.question?.questionId) {
      questions.push({
        questionId: item.questionItem.question.questionId,
        title: item.title || item.questionItem.question.questionId,
      });
    } else if (item.questionGroupItem?.questions) {
      item.questionGroupItem.questions.forEach((q, idx) => {
        if (q.questionId) {
          questions.push({
            questionId: q.questionId,
            title: `${item.title || 'Group'} [${idx + 1}]`,
          });
        }
      });
    }
  }

  const formSummary: GoogleFormSummary = {
    formId: formData.formId ?? formId,
    title: formData.info?.title ?? 'Untitled Form',
    description: formData.info?.description,
    linkedSheetId: formData.linkedSheetId,
    questionCount: questions.length,
    questions,
  };

  const respRes = await fetch(`https://forms.googleapis.com/v1/forms/${safeFormId}/responses`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!respRes.ok) await handleGoogleError(respRes, 'Unable to fetch Google Form responses');

  const respData = (await respRes.json()) as {
    responses?: Array<{
      responseId?: string;
      createTime?: string;
      lastSubmittedTime?: string;
      respondentEmail?: string;
      answers?: Record<
        string,
        {
          textAnswers?: { answers?: Array<{ value?: string }> };
          fileUploadAnswers?: { answers?: Array<{ fileName?: string }> };
        }
      >;
    }>;
  };

  const headers = ['responseId', 'lastSubmittedTime', ...questions.map((q) => q.title)];
  const rows: DataRow[] = (respData.responses ?? []).map((r) => {
    const obj: DataRow = {
      responseId: r.responseId ?? null,
      lastSubmittedTime: r.lastSubmittedTime ?? r.createTime ?? null,
    };
    for (const q of questions) {
      const ans = r.answers?.[q.questionId];
      if (ans?.textAnswers?.answers?.length) {
        const joined = ans.textAnswers.answers.map((a) => a.value ?? '').filter(Boolean).join('; ');
        obj[q.title] = normalizeCellValue(joined);
      } else if (ans?.fileUploadAnswers?.answers?.length) {
        obj[q.title] = ans.fileUploadAnswers.answers.map((a) => a.fileName ?? '').join('; ');
      } else {
        obj[q.title] = null;
      }
    }
    return obj;
  });

  return { form: formSummary, headers, rows };
}
