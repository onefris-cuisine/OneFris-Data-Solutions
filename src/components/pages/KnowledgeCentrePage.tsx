import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import {
  BookOpen,
  FileText,
  Loader2,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { queryKnowledgeCentreAi } from '../../services/intelligenceAiService';
import type { KnowledgeDocCategory, KnowledgeDocument } from '../../types';
import { formatBytes, formatDateTime, generateId } from '../../utils/formatters';

const DOC_CATEGORIES: Array<{ value: KnowledgeDocCategory; label: string }> = [
  { value: 'strategic_plan', label: 'Strategic Plan' },
  { value: 'work_plan', label: 'Work Plan' },
  { value: 'budget', label: 'Budget Document' },
  { value: 'project_doc', label: 'Project Document' },
  { value: 'me_framework', label: 'M&E Framework' },
  { value: 'logframe', label: 'Logframe' },
  { value: 'baseline_survey', label: 'Baseline Survey Report' },
  { value: 'evaluation_report', label: 'Evaluation Report' },
  { value: 'policy', label: 'Policy / Guideline' },
  { value: 'annual_report', label: 'Annual Report' },
];

export const KnowledgeCentrePage: React.FC = () => {
  const {
    knowledgeDocs,
    addKnowledgeDoc,
    deleteKnowledgeDoc,
    meIndicators,
    settings,
    setActiveRoute,
    notify,
  } = useApp();

  const allowAi = settings.allowExternalAi !== false;
  const fileRef = useRef<HTMLInputElement | null>(null);

  const [uploadCategory, setUploadCategory] = useState<KnowledgeDocCategory>('strategic_plan');
  const [uploadClassification, setUploadClassification] = useState<KnowledgeDocument['classification']>('internal');
  const [uploadPeriod, setUploadPeriod] = useState('2026');
  const [uploadDept, setUploadDept] = useState('');
  const [parsing, setParsing] = useState(false);

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<'all' | KnowledgeDocCategory>('all');

  const [question, setQuestion] = useState(
    'Compare our strategic plan targets against our currently reported M&E indicators and highlight any gaps.'
  );
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qaResult, setQaResult] = useState<{
    answer: string;
    documentFindings: string[];
    datasetComparisons: string[];
    citations: string[];
    gapsOrLimitations: string;
    model: string;
    timestamp: string;
  } | null>(null);

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return knowledgeDocs.filter((d) => {
      if (catFilter !== 'all' && d.category !== catFilter) return false;
      if (q) {
        const hay = `${d.name} ${d.department} ${d.reportingPeriod} ${d.extractedText.slice(0, 800)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [knowledgeDocs, search, catFilter]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const nameLower = file.name.toLowerCase();
      let extractedText = '';
      if (nameLower.endsWith('.docx')) {
        const buf = await file.arrayBuffer();
        const res = await mammoth.extractRawText({ arrayBuffer: buf });
        extractedText = res.value;
      } else if (nameLower.endsWith('.xlsx') || nameLower.endsWith('.xls') || nameLower.endsWith('.csv')) {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        extractedText = wb.SheetNames.map((sn) => {
          const ws = wb.Sheets[sn];
          return `--- Sheet: ${sn} ---\n${XLSX.utils.sheet_to_csv(ws).slice(0, 12000)}`;
        }).join('\n\n');
      } else {
        // TXT, MD, JSON, or fallback raw text for PDF metadata notice
        extractedText = await file.text();
        if (nameLower.endsWith('.pdf') && !/[a-zA-Z]{4,}/.test(extractedText.slice(0, 1000))) {
          extractedText = `[PDF uploaded: ${file.name} (${formatBytes(file.size)}). For scanned or binary PDFs requiring OCR/layout extraction, also analyze via Document Intelligence.]`;
        }
      }

      const doc: KnowledgeDocument = {
        id: generateId('kdoc'),
        name: file.name,
        category: uploadCategory,
        classification: uploadClassification,
        reportingPeriod: uploadPeriod.trim() || 'Unspecified',
        department: uploadDept.trim() || 'General',
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        extractedText: extractedText.slice(0, 60000),
        uploadedAt: new Date().toISOString(),
      };
      addKnowledgeDoc(doc);
      notify('success', 'Document indexed', `${file.name} added to Organizational Knowledge Centre.`);
    } catch (err) {
      notify('error', 'Upload failed', err instanceof Error ? err.message : 'Unable to parse document.');
    } finally {
      setParsing(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleAskKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!allowAi) {
      setError('External AI is disabled in Security & Audit settings.');
      return;
    }
    if (knowledgeDocs.length === 0) {
      setError('Upload at least one organizational document before running cross-document Q&A.');
      return;
    }
    if (!question.trim()) return;
    setAsking(true);
    try {
      const res = await queryKnowledgeCentreAi(question.trim(), knowledgeDocs, meIndicators);
      setQaResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Knowledge Q&A failed.';
      setError(msg);
      notify('error', 'Knowledge query failed', msg);
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
          Organizational Knowledge Intelligence Centre
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Store strategic plans, work plans, budgets, M&amp;E frameworks, and policies. Query across documents with citations separated cleanly from live indicator metrics.
        </p>
      </div>

      {/* Upload panel */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
        <div className="flex items-center gap-2 font-display text-sm font-semibold text-[#10243A] dark:text-white">
          <Upload className="h-4 w-4 text-[#16A36A]" />
          Add Institutional Document (DOCX, XLSX, CSV, TXT, MD, PDF)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <select
            value={uploadCategory}
            onChange={(e) => setUploadCategory(e.target.value as KnowledgeDocCategory)}
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
          >
            {DOC_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={uploadClassification}
            onChange={(e) => setUploadClassification(e.target.value as KnowledgeDocument['classification'])}
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
          >
            <option value="public">Public</option>
            <option value="internal">Internal</option>
            <option value="confidential">Confidential</option>
            <option value="restricted">Restricted</option>
          </select>
          <input
            value={uploadPeriod}
            onChange={(e) => setUploadPeriod(e.target.value)}
            placeholder="Period (e.g. 2026-2030)"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
          />
          <input
            value={uploadDept}
            onChange={(e) => setUploadDept(e.target.value)}
            placeholder="Department"
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5"
          />
          <input
            ref={fileRef}
            type="file"
            accept=".docx,.xlsx,.xls,.csv,.txt,.md,.json,.pdf"
            onChange={(e) => void handleUpload(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={parsing}
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md bg-[#16A36A] px-3 text-xs font-medium text-white hover:bg-[#128A59] disabled:opacity-50"
          >
            {parsing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            Upload &amp; Index
          </button>
        </div>
      </section>

      {/* Cross-document Q&A */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm font-semibold text-[#10243A] dark:text-white flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#16A36A]" />
            Cross-Document &amp; Indicator Q&amp;A
          </h2>
          {!allowAi && (
            <button
              type="button"
              onClick={() => setActiveRoute('security')}
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-300"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              External AI Disabled
            </button>
          )}
        </div>

        <form onSubmit={(e) => void handleAskKnowledge(e)} className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about policies, strategic commitments, budget ceilings, or M&E targets..."
            className="h-10 flex-1 rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-3 text-sm"
          />
          <button
            type="submit"
            disabled={asking || !allowAi || knowledgeDocs.length === 0}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-[#10243A] px-4 text-xs font-medium text-white disabled:opacity-50"
          >
            {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Query Library
          </button>
        </form>

        {error && (
          <div className="rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {qaResult && (
          <div className="space-y-3 border-t border-slate-200 dark:border-[#22364C] pt-4 text-xs">
            <div className="rounded bg-[#F4F6F8]/80 dark:bg-[#0B1520] p-3.5 text-sm leading-relaxed text-[#172B3A] dark:text-slate-100 whitespace-pre-wrap">
              {qaResult.answer}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded border border-slate-200 dark:border-[#22364C] p-3 space-y-1.5">
                <div className="font-semibold text-[#10243A] dark:text-white">Document Findings</div>
                {qaResult.documentFindings.length === 0 ? (
                  <div className="text-slate-500">None returned.</div>
                ) : (
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {qaResult.documentFindings.map((f, i) => (
                      <li key={i}>{f}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="rounded border border-slate-200 dark:border-[#22364C] p-3 space-y-1.5">
                <div className="font-semibold text-[#10243A] dark:text-white">
                  Live Dataset / Indicator Comparisons
                </div>
                {qaResult.datasetComparisons.length === 0 ? (
                  <div className="text-slate-500">None returned.</div>
                ) : (
                  <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                    {qaResult.datasetComparisons.map((c, i) => (
                      <li key={i}>{c}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="text-slate-600 dark:text-slate-300">
                <span className="font-semibold">Citations: </span>
                <span className="font-mono text-[11px]">
                  {qaResult.citations.join(' | ') || 'No explicit citation provided'}
                </span>
              </div>
              <div className="text-slate-500 dark:text-slate-400">
                <span className="font-semibold">Limitations: </span>
                {qaResult.gapsOrLimitations} ({qaResult.model} · {formatDateTime(qaResult.timestamp)})
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Searchable Library */}
      <section className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-[#22364C] flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search documents, period, department..."
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] pl-9 pr-3 text-xs"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value as 'all' | KnowledgeDocCategory)}
            className="h-9 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#0B1520] px-2.5 text-xs"
          >
            <option value="all">All categories ({knowledgeDocs.length})</option>
            {DOC_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        {filteredDocs.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="h-6 w-6 mx-auto text-slate-400" />
            <div className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
              No knowledge documents stored yet
            </div>
            <p className="text-xs text-slate-500">
              Upload strategic plans, work plans, budgets, or M&amp;E frameworks above to build your searchable repository.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
            {filteredDocs.map((doc) => (
              <div key={doc.id} className="p-4 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0 space-y-1">
                  <div className="font-semibold text-[#10243A] dark:text-white truncate">{doc.name}</div>
                  <div className="text-slate-500 dark:text-slate-400">
                    {DOC_CATEGORIES.find((c) => c.value === doc.category)?.label} ·{' '}
                    <span className="uppercase">{doc.classification}</span> · {doc.department} · {doc.reportingPeriod} · {formatBytes(doc.size)}
                  </div>
                  <div className="text-[11px] text-slate-400 line-clamp-2">
                    {doc.extractedText.slice(0, 220)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteKnowledgeDoc(doc.id)}
                  aria-label={`Delete ${doc.name}`}
                  className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
