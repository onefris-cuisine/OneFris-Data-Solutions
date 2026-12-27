import type { DataRow, GeoJsonFeature, GeoJsonFeatureCollection } from '../types';
import { parseNumericStrict } from './dataProcessing';

export const MALAWI_ADMIN_LEVELS = [
  { id: 'country', label: 'Country' },
  { id: 'region', label: 'Region' },
  { id: 'district', label: 'District' },
  { id: 'ta', label: 'Traditional Authority (TA)' },
  { id: 'ward', label: 'Ward' },
  { id: 'village', label: 'Village' },
] as const;

export interface GeoBounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
}

export interface GeoPointRecord {
  lat: number;
  lon: number;
  label: string;
  value: number | null;
  rowIndex: number;
  raw: DataRow;
}

export function validateAndParseGeoJson(rawText: string): {
  geojson: GeoJsonFeatureCollection;
  propertyKeys: string[];
  featureCount: number;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('The uploaded file is not valid JSON/GeoJSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('GeoJSON must be a JSON object.');
  }

  const obj = parsed as Record<string, unknown>;
  let features: GeoJsonFeature[] = [];

  if (obj.type === 'FeatureCollection' && Array.isArray(obj.features)) {
    features = obj.features as GeoJsonFeature[];
  } else if (obj.type === 'Feature' && obj.geometry) {
    features = [obj as unknown as GeoJsonFeature];
  } else {
    throw new Error('Unsupported GeoJSON type. Expected a FeatureCollection or Feature.');
  }

  if (features.length === 0) {
    throw new Error('The uploaded GeoJSON contains zero features.');
  }

  const keysSet = new Set<string>();
  features.forEach((f) => {
    if (f.properties && typeof f.properties === 'object') {
      Object.keys(f.properties).forEach((k) => keysSet.add(k));
    }
  });

  return {
    geojson: { type: 'FeatureCollection', features },
    propertyKeys: Array.from(keysSet),
    featureCount: features.length,
  };
}

function walkCoords(coords: unknown, cb: (lon: number, lat: number) => void) {
  if (!Array.isArray(coords)) return;
  if (coords.length >= 2 && typeof coords[0] === 'number' && typeof coords[1] === 'number') {
    cb(coords[0], coords[1]);
    return;
  }
  for (const child of coords) {
    walkCoords(child, cb);
  }
}

export function computeBounds(
  features: GeoJsonFeature[],
  points: GeoPointRecord[]
): GeoBounds | null {
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  const visit = (lon: number, lat: number) => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  };

  for (const f of features) {
    if (f.geometry?.coordinates) walkCoords(f.geometry.coordinates, visit);
  }
  for (const p of points) visit(p.lon, p.lat);

  if (!Number.isFinite(minLon)) return null;

  const lonPad = Math.max(0.05, (maxLon - minLon) * 0.08);
  const latPad = Math.max(0.05, (maxLat - minLat) * 0.08);
  return {
    minLon: minLon - lonPad,
    maxLon: maxLon + lonPad,
    minLat: minLat - latPad,
    maxLat: maxLat + latPad,
  };
}

export function createProjector(bounds: GeoBounds, width: number, height: number, padding = 28) {
  const usableW = Math.max(100, width - padding * 2);
  const usableH = Math.max(100, height - padding * 2);
  const lonSpan = bounds.maxLon - bounds.minLon || 1;
  const latSpan = bounds.maxLat - bounds.minLat || 1;

  // Preserve aspect ratio based on mean latitude cosine adjustment
  const meanLatRad = (((bounds.minLat + bounds.maxLat) / 2) * Math.PI) / 180;
  const cosLat = Math.max(0.2, Math.cos(meanLatRad));
  const dataAspect = (lonSpan * cosLat) / latSpan;
  const boxAspect = usableW / usableH;

  let drawW = usableW;
  let drawH = usableH;
  if (dataAspect > boxAspect) {
    drawH = usableW / dataAspect;
  } else {
    drawW = usableH * dataAspect;
  }
  const offsetX = padding + (usableW - drawW) / 2;
  const offsetY = padding + (usableH - drawH) / 2;

  return {
    project: (lon: number, lat: number): [number, number] => {
      const x = offsetX + ((lon - bounds.minLon) / lonSpan) * drawW;
      const y = offsetY + (1 - (lat - bounds.minLat) / latSpan) * drawH;
      return [x, y];
    },
  };
}

export function geometryToSvgPath(
  feature: GeoJsonFeature,
  project: (lon: number, lat: number) => [number, number]
): string {
  const geom = feature.geometry;
  if (!geom) return '';

  const ringToPath = (ring: unknown): string => {
    if (!Array.isArray(ring) || ring.length === 0) return '';
    const cmds: string[] = [];
    ring.forEach((pt, idx) => {
      if (!Array.isArray(pt) || pt.length < 2) return;
      const [x, y] = project(Number(pt[0]), Number(pt[1]));
      cmds.push(`${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    });
    return cmds.length > 0 ? `${cmds.join(' ')} Z` : '';
  };

  if (geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
    return (geom.coordinates as unknown[]).map(ringToPath).join(' ');
  }
  if (geom.type === 'MultiPolygon' && Array.isArray(geom.coordinates)) {
    return (geom.coordinates as unknown[])
      .flatMap((poly) => (Array.isArray(poly) ? poly.map(ringToPath) : []))
      .join(' ');
  }
  if (geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
    const cmds: string[] = [];
    geom.coordinates.forEach((pt, idx) => {
      if (!Array.isArray(pt) || pt.length < 2) return;
      const [x, y] = project(Number(pt[0]), Number(pt[1]));
      cmds.push(`${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
    });
    return cmds.join(' ');
  }
  return '';
}

export function detectLatLonColumns(columns: string[]): { latCol: string; lonCol: string } {
  const lower = columns.map((c) => ({ name: c, l: c.toLowerCase() }));
  const lat =
    lower.find((c) => c.l === 'latitude' || c.l === 'lat' || c.l.includes('_lat') || c.l.includes('gps_lat'))?.name ?? '';
  const lon =
    lower.find(
      (c) =>
        c.l === 'longitude' ||
        c.l === 'lon' ||
        c.l === 'lng' ||
        c.l.includes('_lon') ||
        c.l.includes('_lng') ||
        c.l.includes('gps_lon')
    )?.name ?? '';
  return { latCol: lat, lonCol: lon };
}

export function extractGeoPoints(
  rows: DataRow[],
  latCol: string,
  lonCol: string,
  labelCol?: string,
  valueCol?: string
): GeoPointRecord[] {
  if (!latCol || !lonCol) return [];
  const points: GeoPointRecord[] = [];
  rows.forEach((row, rowIndex) => {
    const lat = parseNumericStrict(row[latCol] ?? null);
    const lon = parseNumericStrict(row[lonCol] ?? null);
    if (lat === null || lon === null) return;
    if (lat < -90 || lat > 90 || lon < -180 || lon > 180) return;
    const label = labelCol && row[labelCol] !== null && row[labelCol] !== undefined
      ? String(row[labelCol])
      : `Point ${rowIndex + 1}`;
    const value = valueCol ? parseNumericStrict(row[valueCol] ?? null) : null;
    points.push({ lat, lon, label, value, rowIndex, raw: row });
  });
  return points;
}

export function interpolateColor(ratio: number): string {
  const t = Math.max(0, Math.min(1, ratio));
  // Light sage (#DCEFE5) -> Brand Green (#16A36A) -> Deep Navy (#10243A)
  if (t < 0.55) {
    const k = t / 0.55;
    const r = Math.round(220 + (22 - 220) * k);
    const g = Math.round(239 + (163 - 239) * k);
    const b = Math.round(229 + (106 - 229) * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  const k = (t - 0.55) / 0.45;
  const r = Math.round(22 + (16 - 22) * k);
  const g = Math.round(163 + (36 - 163) * k);
  const b = Math.round(106 + (58 - 106) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

export function exportMapSvgToPdfOrPng(
  svgEl: SVGSVGElement | null,
  title: string,
  format: 'png' | 'pdf',
  darkBg: boolean,
  jsPdfCtor?: new (opts: { orientation: 'landscape' | 'portrait'; unit: string; format: string }) => {
    setFontSize: (s: number) => void;
    text: (t: string, x: number, y: number) => void;
    addImage: (data: string, fmt: string, x: number, y: number, w: number, h: number) => void;
    save: (fn: string) => void;
  }
): Promise<boolean> {
  if (!svgEl) return Promise.resolve(false);
  const width = 920;
  const height = 540;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(width));
  clone.setAttribute('height', String(height));
  const serialized = new XMLSerializer().serializeToString(clone);
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        resolve(false);
        return;
      }
      ctx.fillStyle = darkBg ? '#0E1B2A' : '#F8FAFC';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(2, 2);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);

      const safeName = title.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'onefris_map';

      if (format === 'png') {
        canvas.toBlob((pngBlob) => {
          if (!pngBlob) {
            resolve(false);
            return;
          }
          const dl = URL.createObjectURL(pngBlob);
          const a = document.createElement('a');
          a.href = dl;
          a.download = `${safeName}.png`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(dl), 1000);
          resolve(true);
        }, 'image/png');
      } else if (jsPdfCtor) {
        const doc = new jsPdfCtor({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        doc.setFontSize(14);
        doc.text(title, 14, 14);
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', 14, 20, 269, 158);
        doc.save(`${safeName}.pdf`);
        resolve(true);
      } else {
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
