import React, { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import { AlertCircle, FileSearch, Loader2, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  analyzeDocumentsWithAi,
  checkAiStatus,
  type DocumentUploadPayload,
} from '../../services/aiService';
import { formatBytes, formatDateTime, generateId } from '../../utils/formatters';

interface LoadedDoc extends DocumentUploadPayload {
  id: string;
  size: number;
  preview: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

const TASK_PRESETS = [
  'Summarize executive findings, strategic objectives, and key metrics with source citations.',
  'Extract all quantitative indicators, targets, baseline values, and timelines into a structured table.',
  'Identify key risks, gaps, unmet targets, and institutional recommendations.',
  'Compare commitments against reported achievements, noting alignment and discrepancies.',
];

export const DocumentIntelligencePage: React.FC = () => {
  const { settings, setActiveRoute, logAudit, notify } = useApp();
  const allowAi = settings.allowExternalAi !== false;

  const [mode, setMode] = useState<'analyze' | 'compare'>('analyze');
  const [docs, setDocs] = useState<LoadedDoc[]>([]);
  const [task, setTask] = useState(TASK_PRESETS[0]);
  const [loading, setLoading] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [result, setResult] = useState<{ answer: string; model: string; timestamp: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiStatus, setAiStatus] = useState<{ checked: boolean; configured: boolean; model: string }>({
    checked: false,
    configured: false,
    model: 'gemini-helium',
  });

  useEffect(() => {
    let active = true;
    checkAiStatus().then((s) => {
      if (active) setAiStatus({ checked: true, configured: s.configured, model: s.model });
    });
    return () => {
      active = false;
    };
  }, []);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setParsing(true);
    setError(null);
    const added: LoadedDoc[] = [];

    try {
      for (const file of Array.from(fileList)) {
        const lower = file.name.toLowerCase();
        if (file.size > 10 * 1024 * 1024) {
          throw new Error(`${file.name} exceeds the 10 MB per-document limit.`);
        }

        if (lower.endsWith('.pdf')) {
          const buf = await file.arrayBuffer();
          added.push({
            id: generateId('doc'),
            name: file.name,
            mimeType: 'application/pdf',
            size: file.size,
            base64Data: arrayBufferToBase64(buf),
            preview: 'PDF binary ready for native page-cited analysis.',
          });
        } else if (lower.endsWith('.docx')) {
          const buf = await file.arrayBuffer();
          const extracted = await mammoth.extractRawText({ arrayBuffer: buf });
          const text = extracted.value.trim();
          if (!text) throw new Error(`No readable text could be extracted from ${file.name}.`);
          added.push({
            id: generateId('doc'),
            name: file.name,
            mimeType: 'text/plain',
            size: file.size,
            textContent: text,
            preview: text.slice(0, 180) + (text.length > 180 ? '…' : ''),
          });
        } else if (lower.endsWith('.xlsx') || lower.endsWith('.xls') || lower.endsWith('.csv')) {
          const buf = await file.arrayBuffer();
          const wb = XLSX.read(buf, { type: 'array' });
          const parts = wb.SheetNames.slice(0, 5).map((sheetName) => {
            const csv = XLSX.utils.sheet_to_csv(wb.Sheets[sheetName]);
            return `--- Sheet: ${sheetName} ---\n${csv}`;
          });
          const text = parts.join('\n\n').slice(0, 120000);
          added.push({
            id: generateId('doc'),
            name: file.name,
            mimeType: 'text/csv',
            size: file.size,
            textContent: text,
            preview: `Parsed ${wb.SheetNames.length} sheet(s) (${text.length.toLocaleString()} chars).`,
          });
        } else {
          const text = (await file.text()).slice(0, 120000);
          added.push({
            id: generateId('doc'),
            name: file.name,
            mimeType: file.type || 'text/plain',
            size: file.size,
            textContent: text,
            preview: text.slice(0, 180) + (text.length > 180 ? '…' : ''),
          });
        }
      }

      setDocs((prev) => [...prev, ...added].slice(0, 5));
      notify('success', 'Documents loaded', `Prepared ${added.length} document(s) for analysis.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to parse uploaded document.';
      setError(msg);
      notify('error', 'Document parsing failed', msg);
    } finally {
      setParsing(false);
    }
  };

  const handleRun = async () => {
    setError(null);
    if (!allowAi) {
      setError('External AI processing is disabled in Security & Audit settings.');
      return;
    }
    if (docs.length === 0) {
      setError('Upload at least one document first.');
      return;
    }
    if (mode === 'compare' && docs.length < 2) {
      setError('Document Comparison mode requires at least two uploaded documents.');
      return;
    }

    setLoading(true);
    try {
      const payloads: DocumentUploadPayload[] = docs.map((d) => ({
        name: d.name,
        mimeType: d.mimeType,
        textContent: d.textContent,
        base64Data: d.base64Data,
      }));
      const res = await analyzeDocumentsWithAi(mode, payloads, task);
      setResult(res);
      logAudit({
        category: 'ai',
        action: mode === 'compare' ? 'AI document comparison' : 'AI document analysis',
        actor: 'Local User',
        target: docs.map((d) => d.name).join(', '),
        details: `Task length ${task.length} chars; model ${res.model}`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Document analysis failed.';
      setError(msg);
      notify('error', 'Analysis failed', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-[#10243A] dark:text-white">
          AI Document Intelligence
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Analyze or compare PDF, Word (.docx), Excel, CSV, and text reports with strict source and page citations.
        </p>
      </div>

      {!allowAi && (
        <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-sm text-amber-900 dark:text-amber-200">
            <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
            <div>
              External AI processing is currently disabled by your organization privacy setting. No documents will be transmitted externally.
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveRoute('security')}
            className="h-8 rounded-md bg-amber-700 px-3 text-xs font-medium text-white hover:bg-amber-800"
          >
            Open Security Settings
          </button>
        </div>
      )}

      {aiStatus.checked && !aiStatus.configured && (
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3.5 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-400">
          <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            Server AI key (<span className="font-mono">GEMINI_API_KEY</span>) is not configured in this environment. You can still upload and preview documents, but running AI synthesis requires server configuration.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-4">
            <div className="flex gap-2 border-b border-slate-200 dark:border-[#22364C] pb-3">
              <button
                type="button"
                onClick={() => setMode('analyze')}
                className={`flex-1 h-9 rounded-md text-sm font-medium transition-colors ${
                  mode === 'analyze'
                    ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
                    : 'bg-slate-100 text-slate-700 dark:bg-[#16273A] dark:text-slate-300'
                }`}
              >
                Single Analysis
              </button>
              <button
                type="button"
                onClick={() => setMode('compare')}
                className={`flex-1 h-9 rounded-md text-sm font-medium transition-colors ${
                  mode === 'compare'
                    ? 'bg-[#10243A] text-white dark:bg-[#16A36A]'
                    : 'bg-slate-100 text-slate-700 dark:bg-[#16273A] dark:text-slate-300'
                }`}
              >
                Compare Documents
              </button>
            </div>

            <label className="flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 dark:border-[#22364C] p-6 text-center cursor-pointer hover:border-[#16A36A] transition-colors">
              <Upload className="h-6 w-6 text-slate-400 mb-2" />
              <span className="text-sm font-medium text-[#10243A] dark:text-white">
                {parsing ? 'Extracting document contents...' : 'Click to upload documents'}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                PDF, Word (.docx), Excel (.xlsx/.xls), CSV, TXT, MD (up to 5 files, 10 MB each)
              </span>
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,.md"
                onChange={(e) => void handleFiles(e.target.files)}
                className="sr-only"
              />
            </label>

            {docs.length > 0 && (
              <div className="space-y-2">
                {docs.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-md border border-slate-200 dark:border-[#22364C] p-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#10243A] dark:text-white truncate">
                        {d.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {d.mimeType} · {formatBytes(d.size)}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                        {d.preview}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDocs((prev) => prev.filter((x) => x.id !== d.id))}
                      aria-label="Remove document"
                      className="p-1 text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Analysis Prompt / Objective
              </label>
              <textarea
                rows={4}
                value={task}
                onChange={(e) => setTask(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#16A36A]"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {TASK_PRESETS.map((preset, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => setTask(preset)}
                    className="text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-[#22364C] text-slate-600 dark:text-slate-300 hover:border-[#16A36A]"
                  >
                    Preset {i + 1}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={loading || parsing || !allowAi || docs.length === 0}
              className="w-full h-10 inline-flex items-center justify-center gap-2 rounded-md bg-[#16A36A] text-sm font-medium text-white hover:bg-[#128A59] disabled:opacity-50"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSearch className="h-4 w-4" />}
              {mode === 'compare' ? 'Compare Uploaded Documents' : 'Analyze Documents'}
            </button>
          </div>
        </div>

        <div className="lg:col-span-7">
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] min-h-[420px] flex flex-col">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#22364C] flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                Cited Analysis Output
              </h2>
              {result && (
                <span className="text-[11px] font-mono text-slate-500">
                  {result.model} · {formatDateTime(result.timestamp)}
                </span>
              )}
            </div>

            <div className="p-5 flex-1">
              {error && (
                <div className="rounded-md border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3.5 text-sm text-red-800 dark:text-red-200 mb-4">
                  {error}
                </div>
              )}

              {loading ? (
                <div className="flex flex-col items-center justify-center py-20 text-slate-500 gap-3">
                  <Loader2 className="h-6 w-6 animate-spin text-[#16A36A]" />
                  <span className="text-sm">Reading documents and verifying citations...</span>
                </div>
              ) : result ? (
                <div className="prose prose-sm dark:prose-invert max-w-none whitespace-pre-wrap leading-relaxed text-[#172B3A] dark:text-slate-200">
                  {result.answer}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center py-20 text-center text-slate-500 dark:text-slate-400">
                  <FileSearch className="h-8 w-8 mb-3 text-slate-300 dark:text-slate-600" />
                  <p className="text-sm font-medium text-[#10243A] dark:text-slate-200">
                    No analysis generated yet
                  </p>
                  <p className="text-xs mt-1 max-w-md">
                    Upload a Strategic Plan, Annual Report, Survey Brief, or spreadsheet and click Analyze Documents to extract cited findings.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
