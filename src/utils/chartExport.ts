import { sanitizeFileName } from './formatters';

function getSvgElement(container: HTMLElement | null): SVGSVGElement | null {
  if (!container) return null;
  // Prefer Recharts main chart SVG
  return (
    container.querySelector('svg.recharts-surface') ??
    container.querySelector('svg[data-export-chart="true"]') ??
    container.querySelector('svg')
  );
}

function serializeStyledSvg(svgEl: SVGSVGElement, title?: string, darkBg = false): {
  svgString: string;
  width: number;
  height: number;
} {
  const rect = svgEl.getBoundingClientRect();
  const baseWidth = Math.max(Math.round(rect.width) || 800, 400);
  const baseHeight = Math.max(Math.round(rect.height) || 400, 260);
  const titleOffset = title ? 42 : 0;
  const padding = 20;
  const width = baseWidth + padding * 2;
  const height = baseHeight + padding * 2 + titleOffset;

  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(baseWidth));
  clone.setAttribute('height', String(baseHeight));

  // Ensure computed styles on text elements are preserved when exported standalone
  const origTexts = svgEl.querySelectorAll('text');
  const cloneTexts = clone.querySelectorAll('text');
  origTexts.forEach((orig, idx) => {
    const target = cloneTexts[idx];
    if (!target) return;
    const cs = window.getComputedStyle(orig);
    if (!target.getAttribute('font-family')) target.setAttribute('font-family', cs.fontFamily || 'Public Sans, sans-serif');
    if (!target.getAttribute('font-size')) target.setAttribute('font-size', cs.fontSize || '12px');
    if (!target.getAttribute('fill') || target.getAttribute('fill') === 'currentColor') {
      target.setAttribute('fill', cs.fill || (darkBg ? '#E8EEF4' : '#172B3A'));
    }
  });

  const bgColor = darkBg ? '#101E2E' : '#FFFFFF';
  const titleColor = darkBg ? '#F1F5F9' : '#10243A';
  const safeTitle = title
    ? title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    : '';

  const innerContent = new XMLSerializer().serializeToString(clone);

  const svgString = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="${bgColor}" />
  ${
    safeTitle
      ? `<text x="${padding}" y="${padding + 22}" font-family="Plus Jakarta Sans, Public Sans, sans-serif" font-size="18" font-weight="600" fill="${titleColor}">${safeTitle}</text>`
      : ''
  }
  <g transform="translate(${padding}, ${padding + titleOffset})">
    ${innerContent}
  </g>
</svg>`;

  return { svgString, width, height };
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportChartAsSvg(
  container: HTMLElement | null,
  title: string,
  darkBg = false
): boolean {
  const svgEl = getSvgElement(container);
  if (!svgEl) return false;
  const { svgString } = serializeStyledSvg(svgEl, title, darkBg);
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  triggerDownload(blob, `${sanitizeFileName(title)}.svg`);
  return true;
}

export async function exportChartAsPng(
  container: HTMLElement | null,
  title: string,
  darkBg = false,
  scale = 2
): Promise<boolean> {
  const svgEl = getSvgElement(container);
  if (!svgEl) return false;
  const { svgString, width, height } = serializeStyledSvg(svgEl, title, darkBg);

  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width * scale;
        canvas.height = height * scale;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(false);
          return;
        }
        ctx.fillStyle = darkBg ? '#101E2E' : '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        URL.revokeObjectURL(url);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve(false);
              return;
            }
            triggerDownload(blob, `${sanitizeFileName(title)}.png`);
            resolve(true);
          },
          'image/png',
          1.0
        );
      } catch {
        URL.revokeObjectURL(url);
        resolve(false);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(false);
    };
    img.src = url;
  });
}
