import React, { useMemo, useState } from 'react';
import PptxGenJS from 'pptxgenjs';
import { jsPDF } from 'jspdf';
import {
  ArrowDown,
  ArrowUp,
  Download,
  FileDown,
  Loader2,
  Plus,
  Presentation,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { StoryDeck, StorySlide } from '../../types';
import { suggestStoryNarrative } from '../../services/aiService';
import { generateId, sanitizeFileName } from '../../utils/formatters';
import { ChartRenderer } from '../charts/ChartRenderer';

function createEmptySlide(title = 'New Finding'): StorySlide {
  return {
    id: generateId('slide'),
    title,
    subtitle: 'Executive summary & supporting evidence',
    narrative: 'Enter concise analytical narrative explaining the observed trend, context, and practical implications.',
    keyFindings: ['Summarize primary quantitative finding with source dataset.'],
    kpis: [],
    visualizationId: null,
  };
}

export const StorytellingPage: React.FC = () => {
  const {
    storyDecks,
    saveStoryDeck,
    deleteStoryDeck,
    visualizations,
    datasets,
    settings,
    recordExport,
    notify,
  } = useApp();

  const isDark = settings.theme === 'dark';
  const allowAi = settings.allowExternalAi !== false;

  const [selectedDeckId, setSelectedDeckId] = useState<string>(storyDecks[0]?.id ?? '');
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [aiLoading, setAiLoading] = useState(false);

  const activeDeck = useMemo(
    () => storyDecks.find((d) => d.id === selectedDeckId) ?? storyDecks[0] ?? null,
    [storyDecks, selectedDeckId]
  );

  const safeSlideIdx = activeDeck
    ? Math.min(activeSlideIdx, Math.max(0, activeDeck.slides.length - 1))
    : 0;
  const activeSlide = activeDeck?.slides[safeSlideIdx] ?? null;

  const handleCreateDeck = () => {
    const newDeck: StoryDeck = {
      id: generateId('deck'),
      title: `Executive Brief ${storyDecks.length + 1}`,
      organization: settings.organizationName ?? 'OneFris Data Solutions',
      author: 'Data Analytics Team',
      projectId: null,
      slides: [createEmptySlide('Executive Overview')],
      updatedAt: new Date().toISOString(),
    };
    saveStoryDeck(newDeck);
    setSelectedDeckId(newDeck.id);
    setActiveSlideIdx(0);
    notify('success', 'Story deck created', 'Add slides, charts, and narratives.');
  };

  const updateDeck = (patch: Partial<StoryDeck>) => {
    if (!activeDeck) return;
    saveStoryDeck({
      ...activeDeck,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const updateSlide = (patch: Partial<StorySlide>) => {
    if (!activeDeck || !activeSlide) return;
    const slides = activeDeck.slides.map((s, i) => (i === safeSlideIdx ? { ...s, ...patch } : s));
    updateDeck({ slides });
  };

  const addSlide = () => {
    if (!activeDeck) return;
    const next = [...activeDeck.slides, createEmptySlide(`Slide ${activeDeck.slides.length + 1}`)];
    updateDeck({ slides: next });
    setActiveSlideIdx(next.length - 1);
  };

  const removeSlide = (idx: number) => {
    if (!activeDeck || activeDeck.slides.length <= 1) return;
    const next = activeDeck.slides.filter((_, i) => i !== idx);
    updateDeck({ slides: next });
    setActiveSlideIdx(Math.max(0, idx - 1));
  };

  const moveSlide = (idx: number, dir: -1 | 1) => {
    if (!activeDeck) return;
    const target = idx + dir;
    if (target < 0 || target >= activeDeck.slides.length) return;
    const next = [...activeDeck.slides];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    updateDeck({ slides: next });
    setActiveSlideIdx(target);
  };

  const handleSuggestNarrative = async () => {
    if (!activeSlide || !allowAi) {
      notify('warning', 'External AI disabled', 'Enable external AI in Security & Audit settings.');
      return;
    }
    const viz = visualizations.find((v) => v.id === activeSlide.visualizationId);
    const ds = datasets.find((d) => d.id === viz?.datasetId) ?? datasets[0];
    if (!ds) {
      notify('error', 'No dataset', 'Import a dataset before requesting AI narrative.');
      return;
    }
    setAiLoading(true);
    try {
      const res = await suggestStoryNarrative(activeSlide.title, ds);
      updateSlide({
        narrative: res.narrative || activeSlide.narrative,
        keyFindings: res.keyFindings.length > 0 ? res.keyFindings : activeSlide.keyFindings,
      });
      notify('success', 'Narrative updated', 'Grounded in your dataset summary statistics.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate narrative.';
      notify('error', 'AI suggestion failed', msg);
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportPptx = async () => {
    if (!activeDeck) return;
    try {
      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_WIDE';
      pptx.author = activeDeck.author;
      pptx.company = activeDeck.organization;
      pptx.title = activeDeck.title;

      // Cover slide
      const cover = pptx.addSlide();
      cover.background = { color: '10243A' };
      cover.addText(activeDeck.organization.toUpperCase(), {
        x: 0.7,
        y: 1.8,
        w: 11.5,
        fontSize: 13,
        color: '16A36A',
        bold: true,
      });
      cover.addText(activeDeck.title, {
        x: 0.7,
        y: 2.3,
        w: 11.5,
        fontSize: 38,
        color: 'FFFFFF',
        bold: true,
      });
      cover.addText(`Prepared by ${activeDeck.author} · Transforming Data into Intelligence.`, {
        x: 0.7,
        y: 3.6,
        w: 11.5,
        fontSize: 14,
        color: 'CBD5E1',
      });

      // Content slides
      activeDeck.slides.forEach((s, idx) => {
        const slide = pptx.addSlide();
        slide.background = { color: 'FFFFFF' };
        slide.addText(s.title, {
          x: 0.6,
          y: 0.45,
          w: 11.5,
          fontSize: 24,
          bold: true,
          color: '10243A',
        });
        slide.addText(s.subtitle, {
          x: 0.6,
          y: 0.95,
          w: 11.5,
          fontSize: 12,
          color: '64748B',
        });
        slide.addShape(pptx.ShapeType.line, {
          x: 0.6,
          y: 1.3,
          w: 12.1,
          h: 0,
          line: { color: '16A36A', width: 2 },
        });
        slide.addText(s.narrative, {
          x: 0.6,
          y: 1.55,
          w: 7.2,
          h: 2.6,
          fontSize: 13,
          color: '172B3A',
          valign: 'top',
        });
        if (s.keyFindings.length > 0) {
          slide.addText('Key Findings', {
            x: 8.2,
            y: 1.55,
            w: 4.4,
            fontSize: 13,
            bold: true,
            color: '10243A',
          });
          slide.addText(
            s.keyFindings.map((k) => `• ${k}`).join('\n'),
            {
              x: 8.2,
              y: 1.95,
              w: 4.4,
              h: 3.4,
              fontSize: 11,
              color: '334155',
              valign: 'top',
            }
          );
        }
        if (s.kpis.length > 0) {
          s.kpis.slice(0, 4).forEach((kpi, kIdx) => {
            const x = 0.6 + kIdx * 1.85;
            slide.addText(kpi.value, { x, y: 4.6, w: 1.7, fontSize: 20, bold: true, color: '16A36A' });
            slide.addText(kpi.label, { x, y: 5.05, w: 1.7, fontSize: 10, color: '64748B' });
          });
        }
        slide.addText(`${activeDeck.organization} · Slide ${idx + 1}`, {
          x: 0.6,
          y: 6.9,
          w: 11.5,
          fontSize: 9,
          color: '94A3B8',
        });
      });

      const fileName = `${sanitizeFileName(activeDeck.title)}.pptx`;
      await pptx.writeFile({ fileName });
      recordExport('PowerPoint Presentation Export', `Exported ${fileName} (${activeDeck.slides.length} content slides)`);
      notify('success', 'PowerPoint exported', fileName);
    } catch (err) {
      notify('error', 'PPTX export failed', err instanceof Error ? err.message : 'Unable to build presentation.');
    }
  };

  const handleExportPdf = () => {
    if (!activeDeck) return;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const w = pdf.internal.pageSize.getWidth();
    const h = pdf.internal.pageSize.getHeight();

    // Cover
    pdf.setFillColor(16, 36, 58);
    pdf.rect(0, 0, w, h, 'F');
    pdf.setTextColor(22, 163, 106);
    pdf.setFontSize(12);
    pdf.text(activeDeck.organization.toUpperCase(), 60, 180);
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(34);
    pdf.text(pdf.splitTextToSize(activeDeck.title, w - 120), 60, 230);
    pdf.setTextColor(203, 213, 225);
    pdf.setFontSize(12);
    pdf.text(`Prepared by ${activeDeck.author} · ${new Date().toISOString().slice(0, 10)}`, 60, 320);

    activeDeck.slides.forEach((s, idx) => {
      pdf.addPage();
      pdf.setFillColor(255, 255, 255);
      pdf.rect(0, 0, w, h, 'F');
      pdf.setTextColor(16, 36, 58);
      pdf.setFontSize(22);
      pdf.text(s.title, 48, 60);
      pdf.setTextColor(100, 116, 139);
      pdf.setFontSize(11);
      pdf.text(s.subtitle, 48, 82);
      pdf.setDrawColor(22, 163, 106);
      pdf.setLineWidth(2);
      pdf.line(48, 96, w - 48, 96);

      pdf.setTextColor(23, 43, 58);
      pdf.setFontSize(12);
      pdf.text(pdf.splitTextToSize(s.narrative, 440), 48, 130);

      pdf.setTextColor(16, 36, 58);
      pdf.setFontSize(12);
      pdf.text('Key Findings', 520, 130);
      pdf.setTextColor(51, 65, 85);
      pdf.setFontSize(10.5);
      let y = 152;
      s.keyFindings.forEach((kf) => {
        const lines = pdf.splitTextToSize(`• ${kf}`, w - 568);
        pdf.text(lines, 520, y);
        y += lines.length * 14 + 6;
      });

      pdf.setTextColor(148, 163, 184);
      pdf.setFontSize(9);
      pdf.text(`${activeDeck.organization} · Slide ${idx + 1}`, 48, h - 28);
    });

    const fileName = `${sanitizeFileName(activeDeck.title)}.pdf`;
    pdf.save(fileName);
    recordExport('Story Deck PDF Export', `Exported ${fileName}`);
    notify('success', 'PDF exported', fileName);
  };

  const selectedViz = activeSlide
    ? visualizations.find((v) => v.id === activeSlide.visualizationId) ?? null
    : null;
  const selectedVizDataset = selectedViz
    ? datasets.find((d) => d.id === selectedViz.datasetId) ?? null
    : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-[#10243A] dark:text-white">
            Data Storytelling & Presentation Builder
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Assemble branded executive briefings with saved charts, key findings, and real PowerPoint (.pptx) & PDF export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCreateDeck}
            className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 text-sm font-medium text-white hover:bg-[#128A59]"
          >
            <Plus className="h-4 w-4" />
            New Deck
          </button>
          {activeDeck && (
            <>
              <button
                type="button"
                onClick={() => void handleExportPptx()}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-3 text-sm font-medium text-[#10243A] dark:text-white hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <Download className="h-4 w-4" />
                Export PPTX
              </button>
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#101E2E] px-3 text-sm font-medium text-[#10243A] dark:text-white hover:bg-slate-50 dark:hover:bg-white/5"
              >
                <FileDown className="h-4 w-4" />
                Export PDF
              </button>
            </>
          )}
        </div>
      </div>

      {!activeDeck ? (
        <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-12 text-center space-y-3">
          <Presentation className="h-10 w-10 mx-auto text-slate-300 dark:text-slate-600" />
          <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
            No presentation decks yet
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Create a slide deck to organize analytical narratives, attach visualizations from Visualization Studio, and export to PowerPoint or PDF.
          </p>
          <button
            type="button"
            onClick={handleCreateDeck}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-[#16A36A] px-4 text-sm font-medium text-white hover:bg-[#128A59]"
          >
            <Plus className="h-4 w-4" />
            Create First Deck
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Deck & Slide List */}
          <div className="lg:col-span-3 space-y-4">
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-500">Active Deck</span>
                <button
                  type="button"
                  onClick={() => deleteStoryDeck(activeDeck.id)}
                  className="text-xs text-slate-400 hover:text-red-600"
                >
                  Delete
                </button>
              </div>
              <select
                value={activeDeck.id}
                onChange={(e) => {
                  setSelectedDeckId(e.target.value);
                  setActiveSlideIdx(0);
                }}
                className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-sm"
              >
                {storyDecks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={activeDeck.title}
                onChange={(e) => updateDeck({ title: e.target.value })}
                aria-label="Deck title"
                className="w-full h-8 rounded border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-xs font-medium"
              />
              <input
                type="text"
                value={activeDeck.organization}
                onChange={(e) => updateDeck({ organization: e.target.value })}
                aria-label="Organization"
                placeholder="Organization branding"
                className="w-full h-8 rounded border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2 text-xs"
              />
            </div>

            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Slides ({activeDeck.slides.length})</span>
                <button
                  type="button"
                  onClick={addSlide}
                  className="text-xs font-medium text-[#16A36A] hover:underline"
                >
                  + Add Slide
                </button>
              </div>
              <div className="space-y-1.5">
                {activeDeck.slides.map((s, idx) => (
                  <div
                    key={s.id}
                    className={`rounded-md border p-2 flex items-center justify-between gap-1 cursor-pointer ${
                      idx === safeSlideIdx
                        ? 'border-[#16A36A] bg-[#16A36A]/5'
                        : 'border-slate-200 dark:border-[#22364C]'
                    }`}
                    onClick={() => setActiveSlideIdx(idx)}
                  >
                    <div className="min-w-0 text-xs">
                      <span className="font-mono text-slate-400 mr-1.5">{idx + 1}.</span>
                      <span className="font-medium text-[#10243A] dark:text-white truncate">{s.title}</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(idx, -1);
                        }}
                        aria-label="Move slide up"
                        className="p-0.5 text-slate-400 hover:text-[#10243A]"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(idx, 1);
                        }}
                        aria-label="Move slide down"
                        className="p-0.5 text-slate-400 hover:text-[#10243A]"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      {activeDeck.slides.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeSlide(idx);
                          }}
                          aria-label="Remove slide"
                          className="p-0.5 text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Live Slide Preview + Editor */}
          <div className="lg:col-span-9 space-y-4">
            {activeSlide && (
              <>
                {/* Styled Slide Preview */}
                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden shadow-xs">
                  <div className="h-1.5 bg-[#16A36A]" />
                  <div className="p-6 space-y-4">
                    <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-[#22364C] pb-3">
                      <div>
                        <div className="text-[11px] font-medium tracking-wide text-[#16A36A] uppercase">
                          {activeDeck.organization}
                        </div>
                        <h2 className="font-display text-2xl font-semibold text-[#10243A] dark:text-white mt-0.5">
                          {activeSlide.title}
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {activeSlide.subtitle}
                        </p>
                      </div>
                      <span className="text-xs font-mono text-slate-400">
                        {safeSlideIdx + 1} / {activeDeck.slides.length}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                      <div className="md:col-span-7 space-y-3">
                        <p className="text-sm leading-relaxed text-[#172B3A] dark:text-slate-200 whitespace-pre-wrap">
                          {activeSlide.narrative}
                        </p>
                        {selectedViz && selectedVizDataset && (
                          <div className="border border-slate-200 dark:border-[#22364C] rounded-md p-2">
                            <div className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                              {selectedViz.title}
                            </div>
                            <ChartRenderer
                              rows={selectedVizDataset.rows}
                              config={{
                                chartType: selectedViz.chartType,
                                xAxis: selectedViz.xAxis,
                                yAxis: selectedViz.yAxis,
                                groupBy: selectedViz.groupBy,
                                aggregation: selectedViz.aggregation,
                                palette: selectedViz.palette,
                                showLabels: selectedViz.showLabels,
                                showLegend: selectedViz.showLegend,
                                filter: selectedViz.filter,
                              }}
                              isDark={isDark}
                              height={210}
                            />
                          </div>
                        )}
                      </div>
                      <div className="md:col-span-5 rounded-md bg-slate-50 dark:bg-[#16273A] p-4 space-y-2">
                        <div className="text-xs font-semibold text-[#10243A] dark:text-white">
                          Key Findings
                        </div>
                        <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                          {activeSlide.keyFindings.map((kf, i) => (
                            <li key={i} className="flex gap-2">
                              <span className="text-[#16A36A] font-bold">•</span>
                              <span>{kf}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Slide Editor */}
                <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                      Edit Slide Content
                    </h3>
                    <button
                      type="button"
                      onClick={() => void handleSuggestNarrative()}
                      disabled={aiLoading || !allowAi}
                      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#16A36A] px-3 text-xs font-medium text-[#16A36A] hover:bg-[#16A36A]/10 disabled:opacity-50"
                    >
                      {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      Suggest Narrative (AI)
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={activeSlide.title}
                      onChange={(e) => updateSlide({ title: e.target.value })}
                      placeholder="Slide title"
                      className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                    />
                    <input
                      type="text"
                      value={activeSlide.subtitle}
                      onChange={(e) => updateSlide({ subtitle: e.target.value })}
                      placeholder="Subtitle"
                      className="h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                    />
                  </div>

                  <select
                    value={activeSlide.visualizationId ?? ''}
                    onChange={(e) => updateSlide({ visualizationId: e.target.value || null })}
                    className="w-full h-9 rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] px-2.5 text-sm"
                  >
                    <option value="">No attached chart</option>
                    {visualizations.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.title} ({v.chartType})
                      </option>
                    ))}
                  </select>

                  <textarea
                    rows={3}
                    value={activeSlide.narrative}
                    onChange={(e) => updateSlide({ narrative: e.target.value })}
                    placeholder="Executive narrative..."
                    className="w-full rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] p-2.5 text-sm"
                  />

                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Key Findings (one per line)
                    </label>
                    <textarea
                      rows={3}
                      value={activeSlide.keyFindings.join('\n')}
                      onChange={(e) =>
                        updateSlide({
                          keyFindings: e.target.value
                            .split('\n')
                            .map((line) => line.trim())
                            .filter(Boolean),
                        })
                      }
                      className="w-full rounded-md border border-slate-300 dark:border-[#22364C] bg-white dark:bg-[#16273A] p-2.5 text-sm"
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
