import { jsPDF } from 'jspdf';
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import * as XLSX from 'xlsx';
import PptxGenJS from 'pptxgenjs';
import type { AutomatedInsight, EarlyWarningAlert, ExecutiveReportRecord, MeIndicator, MeThresholds } from '../types';
import { calculateMeMetrics } from './intelligence';

const SECTION_TITLES: Array<{ key: keyof ExecutiveReportRecord['sections']; title: string }> = [
  { key: 'executiveSummary', title: '1. Executive Summary' },
  { key: 'background', title: '2. Background & Context' },
  { key: 'methodology', title: '3. Methodology' },
  { key: 'keyFindings', title: '4. Key Findings' },
  { key: 'performanceAnalysis', title: '5. Performance Analysis' },
  { key: 'emergingRisks', title: '6. Emerging Risks & Early Warnings' },
  { key: 'recommendations', title: '7. Strategic Recommendations' },
  { key: 'limitations', title: '8. Limitations & Assumptions' },
  { key: 'annexes', title: '9. Annexes & Data Sources' },
];

function safeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/_+/g, '_').slice(0, 60) || 'OneFris_Report';
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportReportAsPdf(report: ExecutiveReportRecord): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 48;
  const maxWidth = pageWidth - margin * 2;
  let y = margin;

  // Brand header bar
  doc.setFillColor(16, 36, 58);
  doc.rect(0, 0, pageWidth, 84, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text(report.title || 'OneFris DataLab Report', margin, 42);
  doc.setFontSize(10);
  doc.setTextColor(52, 211, 153);
  doc.text(`${report.organization}  |  ${report.reportType.replace(/_/g, ' ').toUpperCase()}  |  ${report.reportingPeriod}`, margin, 64);

  y = 114;
  doc.setTextColor(23, 43, 58);

  for (const s of SECTION_TITLES) {
    const content = (report.sections[s.key] || 'Not provided.').trim();
    if (y > pageHeight - 100) {
      doc.addPage();
      y = margin;
    }
    doc.setFontSize(12);
    doc.setTextColor(16, 36, 58);
    doc.text(s.title, margin, y);
    y += 18;
    doc.setFontSize(9.5);
    doc.setTextColor(45, 65, 85);
    const lines = doc.splitTextToSize(content, maxWidth) as string[];
    for (const line of lines) {
      if (y > pageHeight - margin) {
        doc.addPage();
        y = margin;
      }
      doc.text(line, margin, y);
      y += 13;
    }
    y += 14;
  }

  doc.save(`${safeFilename(report.title)}.pdf`);
}

export async function exportReportAsDocx(report: ExecutiveReportRecord): Promise<void> {
  const children: Paragraph[] = [
    new Paragraph({
      text: report.title,
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      children: [
        new TextRun({
          text: `${report.organization} · ${report.reportType.replace(/_/g, ' ')} · ${report.reportingPeriod}`,
          italics: true,
          color: '475569',
          size: 20,
        }),
      ],
      spacing: { after: 280 },
    }),
  ];

  for (const s of SECTION_TITLES) {
    children.push(
      new Paragraph({
        text: s.title,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 240, after: 100 },
      })
    );
    const paragraphs = (report.sections[s.key] || 'Not provided.').split(/\n{2,}/);
    for (const p of paragraphs) {
      children.push(
        new Paragraph({
          text: p.trim(),
          spacing: { after: 120 },
        })
      );
    }
  }

  const doc = new Document({
    sections: [{ children }],
  });
  const blob = await Packer.toBlob(doc);
  triggerDownload(blob, `${safeFilename(report.title)}.docx`);
}

export function exportReportAsXlsx(params: {
  report: ExecutiveReportRecord;
  indicators: MeIndicator[];
  thresholds: MeThresholds;
  insights: AutomatedInsight[];
  alerts: EarlyWarningAlert[];
}): void {
  const wb = XLSX.utils.book_new();
  const narrativeRows = SECTION_TITLES.map((s) => ({
    Section: s.title,
    Content: params.report.sections[s.key] || '',
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(narrativeRows), 'Report_Narrative');

  if (params.indicators.length > 0) {
    const indRows = params.indicators.map((ind) => {
      const m = calculateMeMetrics(ind, params.thresholds);
      return {
        Code: ind.code,
        Name: ind.name,
        Department: ind.department,
        Period: ind.reportingPeriod,
        Baseline: ind.baseline,
        Target: ind.target,
        Actual: ind.actual,
        AchievementPct: m.achievementRate !== null ? Number(m.achievementRate.toFixed(1)) : 'N/A',
        Status: m.statusLabel,
      };
    });
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(indRows), 'ME_Indicators');
  }

  if (params.insights.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        params.insights.map((i) => ({
          Dataset: i.datasetName,
          Category: i.category,
          Significant: i.statisticallySignificant ? 'Yes' : 'No',
          Finding: i.finding,
          Evidence: i.evidence,
        }))
      ),
      'Insights'
    );
  }

  if (params.alerts.length > 0) {
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        params.alerts.map((a) => ({
          Title: a.title,
          Severity: a.severity,
          Status: a.status,
          EvidenceState: a.evidenceState,
          Evidence: a.supportingEvidence,
        }))
      ),
      'Risks'
    );
  }

  XLSX.writeFile(wb, `${safeFilename(params.report.title)}.xlsx`);
}

export async function exportReportAsPptx(report: ExecutiveReportRecord): Promise<void> {
  const pptx = new PptxGenJS();
  pptx.author = report.organization;
  pptx.title = report.title;

  // Title slide
  const cover = pptx.addSlide();
  cover.background = { color: '10243A' };
  cover.addText(report.title, {
    x: 0.7,
    y: 1.8,
    w: 8.6,
    h: 1.2,
    fontSize: 28,
    bold: true,
    color: 'FFFFFF',
  });
  cover.addText(`${report.organization}  •  ${report.reportingPeriod}`, {
    x: 0.7,
    y: 3.1,
    w: 8.6,
    h: 0.5,
    fontSize: 14,
    color: '34D399',
  });
  cover.addText('Transforming Data into Intelligence.', {
    x: 0.7,
    y: 4.4,
    w: 8.6,
    h: 0.4,
    fontSize: 11,
    color: 'CBD5E1',
  });

  // Content slides
  for (const s of SECTION_TITLES) {
    const content = (report.sections[s.key] || 'Not provided.').trim();
    if (!content) continue;
    const slide = pptx.addSlide();
    slide.background = { color: 'FFFFFF' };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 10, h: 0.7, fill: { color: '10243A' } });
    slide.addText(s.title, {
      x: 0.5,
      y: 0.14,
      w: 9,
      h: 0.42,
      fontSize: 16,
      bold: true,
      color: 'FFFFFF',
    });
    slide.addText(content.slice(0, 1200), {
      x: 0.55,
      y: 0.95,
      w: 8.9,
      h: 4.1,
      fontSize: 11,
      color: '172B3A',
      valign: 'top',
    });
  }

  await pptx.writeFile({ fileName: `${safeFilename(report.title)}.pptx` });
}
