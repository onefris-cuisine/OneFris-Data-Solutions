import React, { useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { Download, Layers, MapPin, Trash2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { GeoBoundaryLayer } from '../../types';
import {
  MALAWI_ADMIN_LEVELS,
  computeBounds,
  createProjector,
  detectLatLonColumns,
  exportMapSvgToPdfOrPng,
  extractGeoPoints,
  geometryToSvgPath,
  interpolateColor,
  validateAndParseGeoJson,
} from '../../utils/geo';
import { parseNumericStrict } from '../../utils/dataProcessing';
import { formatNumber, generateId } from '../../utils/formatters';

export const GisPage: React.FC = () => {
  const {
    datasets,
    activeDataset,
    setActiveDatasetId,
    geoLayers,
    addGeoLayer,
    deleteGeoLayer,
    settings,
    recordExport,
    notify,
  } = useApp();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const [adminLevel, setAdminLevel] = useState<GeoBoundaryLayer['adminLevel']>('district');
  const [mapMode, setMapMode] = useState<'choropleth' | 'points' | 'heatmap'>('points');
  const [visibleLayerIds, setVisibleLayerIds] = useState<string[]>([]);
  const [joinProp, setJoinProp] = useState('');
  const [joinDataCol, setJoinDataCol] = useState('');
  const [metricCol, setMetricCol] = useState('');
  const [latCol, setLatCol] = useState('');
  const [lonCol, setLonCol] = useState('');
  const [labelCol, setLabelCol] = useState('');
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [showPoints, setShowPoints] = useState(true);
  const [selectedFeatureInfo, setSelectedFeatureInfo] = useState<{
    name: string;
    props: Record<string, unknown>;
    metricValue: number | null;
    recordCount: number;
  } | null>(null);
  const [exporting, setExporting] = useState(false);

  const isDark = settings.theme === 'dark';

  // Auto-detect GPS columns on active dataset
  const detectedGps = useMemo(() => {
    if (!activeDataset) return { latCol: '', lonCol: '' };
    return detectLatLonColumns(activeDataset.columns.map((c) => c.name));
  }, [activeDataset]);

  const effectiveLatCol = latCol || detectedGps.latCol;
  const effectiveLonCol = lonCol || detectedGps.lonCol;
  const effectiveMetricCol =
    metricCol || activeDataset?.columns.find((c) => c.type === 'number')?.name || '';
  const effectiveJoinDataCol =
    joinDataCol || activeDataset?.columns.find((c) => c.type === 'string' && c.uniqueCount <= 40)?.name || '';

  const activeLayer = geoLayers.find((l) => visibleLayerIds.includes(l.id)) ?? geoLayers[0] ?? null;
  const effectiveJoinProp =
    joinProp || activeLayer?.propertyKeys[0] || '';

  const geoPoints = useMemo(() => {
    if (!activeDataset || !effectiveLatCol || !effectiveLonCol) return [];
    return extractGeoPoints(
      activeDataset.rows,
      effectiveLatCol,
      effectiveLonCol,
      labelCol || effectiveJoinDataCol,
      effectiveMetricCol
    );
  }, [activeDataset, effectiveLatCol, effectiveLonCol, labelCol, effectiveJoinDataCol, effectiveMetricCol]);

  // Aggregate numeric metric by administrative identifier for Choropleth join
  const areaStats = useMemo(() => {
    const map = new Map<string, { sum: number; count: number; mean: number }>();
    if (!activeDataset || !effectiveJoinDataCol) return map;
    for (const row of activeDataset.rows) {
      const keyRaw = row[effectiveJoinDataCol];
      if (keyRaw === null || keyRaw === undefined) continue;
      const key = String(keyRaw).trim().toLowerCase();
      if (!map.has(key)) map.set(key, { sum: 0, count: 0, mean: 0 });
      const entry = map.get(key)!;
      entry.count++;
      if (effectiveMetricCol) {
        const n = parseNumericStrict(row[effectiveMetricCol] ?? null);
        if (n !== null) entry.sum += n;
      }
    }
    map.forEach((v) => {
      v.mean = v.count > 0 ? v.sum / v.count : 0;
    });
    return map;
  }, [activeDataset, effectiveJoinDataCol, effectiveMetricCol]);

  const metricRange = useMemo(() => {
    const vals = Array.from(areaStats.values()).map((v) => (effectiveMetricCol ? v.mean : v.count));
    if (vals.length === 0) return { min: 0, max: 1 };
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    return { min, max: max === min ? min + 1 : max };
  }, [areaStats, effectiveMetricCol]);

  const renderedLayers = useMemo(
    () =>
      visibleLayerIds.length > 0
        ? geoLayers.filter((l) => visibleLayerIds.includes(l.id))
        : geoLayers.slice(0, 1),
    [geoLayers, visibleLayerIds]
  );

  const allFeatures = useMemo(
    () => renderedLayers.flatMap((l) => l.geojson.features),
    [renderedLayers]
  );

  const bounds = useMemo(() => computeBounds(allFeatures, geoPoints), [allFeatures, geoPoints]);
  const svgW = 920;
  const svgH = 540;
  const projector = useMemo(
    () => (bounds ? createProjector(bounds, svgW, svgH, 32) : null),
    [bounds]
  );

  const handleUploadGeoJson = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.shp') || lower.endsWith('.zip')) {
      notify(
        'warning',
        'Shapefile requires backend conversion',
        'Upload a GeoJSON (.geojson or .json) file for instant browser rendering. Shapefile (.shp/.zip) conversion runs once the Python FastAPI/GDAL backend is connected.'
      );
      return;
    }
    try {
      const text = await file.text();
      const parsed = validateAndParseGeoJson(text);
      const layer: GeoBoundaryLayer = {
        id: generateId('geo'),
        name: file.name.replace(/\.(geo)?json$/i, ''),
        fileName: file.name,
        adminLevel,
        featureCount: parsed.featureCount,
        propertyKeys: parsed.propertyKeys,
        geojson: parsed.geojson,
        uploadedAt: new Date().toISOString(),
      };
      addGeoLayer(layer);
      setVisibleLayerIds((prev) => [layer.id, ...prev]);
    } catch (err) {
      notify('error', 'Invalid GeoJSON', err instanceof Error ? err.message : 'Parse error');
    }
  };

  const handleExport = async (format: 'png' | 'pdf') => {
    if (!svgRef.current) return;
    setExporting(true);
    const title = activeDataset
      ? `OneFris GIS Map — ${activeDataset.name}`
      : 'OneFris Geographic Intelligence Map';
    const ok = await exportMapSvgToPdfOrPng(
      svgRef.current,
      title,
      format,
      isDark,
      format === 'pdf' ? (jsPDF as unknown as Parameters<typeof exportMapSvgToPdfOrPng>[4]) : undefined
    );
    setExporting(false);
    if (ok) {
      recordExport(`Exported GIS map (${format.toUpperCase()})`, title, activeDataset?.id ?? null);
      notify('success', `Map exported as ${format.toUpperCase()}`);
    } else {
      notify('error', 'Export failed', 'Ensure a map boundary or GPS layer is rendered first.');
    }
  };

  // Spatial density heatmap grid
  const heatCells = useMemo(() => {
    if (mapMode !== 'heatmap' || !projector || geoPoints.length === 0) return [];
    const cols = 18;
    const rows = 11;
    const grid = Array.from({ length: rows }, () => Array(cols).fill(0));
    geoPoints.forEach((p) => {
      const [x, y] = projector.project(p.lon, p.lat);
      const cx = Math.min(cols - 1, Math.max(0, Math.floor((x / svgW) * cols)));
      const ry = Math.min(rows - 1, Math.max(0, Math.floor((y / svgH) * rows)));
      grid[ry][cx] += p.value ?? 1;
    });
    const maxVal = Math.max(...grid.flat(), 1);
    const out: { x: number; y: number; w: number; h: number; ratio: number }[] = [];
    grid.forEach((rowArr, ry) => {
      rowArr.forEach((val, cx) => {
        if (val > 0) {
          out.push({
            x: (cx * svgW) / cols,
            y: (ry * svgH) / rows,
            w: svgW / cols,
            h: svgH / rows,
            ratio: val / maxVal,
          });
        }
      });
    });
    return out;
  }, [mapMode, projector, geoPoints]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#10243A] dark:text-white">
            Geographic Intelligence &amp; GIS
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Upload GeoJSON administrative boundaries (including Malawi District, TA, and Ward layers) and plot GPS coordinates without fabricated locations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".geojson,.json,.shp,.zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadGeoJson(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex h-9 items-center gap-1.5 rounded-md bg-[#16A36A] px-3.5 text-xs font-medium text-white hover:bg-[#128A59] whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload GeoJSON
          </button>
          <button
            type="button"
            disabled={!bounds || exporting}
            onClick={() => void handleExport('png')}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            PNG
          </button>
          <button
            type="button"
            disabled={!bounds || exporting}
            onClick={() => void handleExport('pdf')}
            className="flex h-9 items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#2A4159] bg-white dark:bg-[#101E2E] px-3 text-xs font-medium hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            PDF
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Controls Sidebar */}
        <aside className="xl:col-span-4 space-y-4 rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Map mode
            </label>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-[#F4F6F8] dark:bg-[#0B1520] p-1">
              {(['points', 'choropleth', 'heatmap'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMapMode(m)}
                  className={`rounded py-1.5 text-xs font-medium capitalize transition-colors ${
                    mapMode === m
                      ? 'bg-white dark:bg-[#16273A] text-[#10243A] dark:text-white shadow-xs'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Dataset
            </label>
            <select
              value={activeDataset?.id ?? ''}
              onChange={(e) => {
                setActiveDatasetId(e.target.value || null);
                setLatCol('');
                setLonCol('');
                setMetricCol('');
                setJoinDataCol('');
              }}
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-xs"
            >
              <option value="">None selected</option>
              {datasets.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.rows.length} rows)
                </option>
              ))}
            </select>
          </div>

          {activeDataset && (
            <div className="space-y-3 border-t border-slate-100 dark:border-[#1C2F43] pt-3">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">Latitude</label>
                  <select
                    value={effectiveLatCol}
                    onChange={(e) => setLatCol(e.target.value)}
                    className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                  >
                    <option value="">Select...</option>
                    {activeDataset.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">Longitude</label>
                  <select
                    value={effectiveLonCol}
                    onChange={(e) => setLonCol(e.target.value)}
                    className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                  >
                    <option value="">Select...</option>
                    {activeDataset.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">
                    Admin ID column
                  </label>
                  <select
                    value={effectiveJoinDataCol}
                    onChange={(e) => setJoinDataCol(e.target.value)}
                    className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                  >
                    <option value="">Select...</option>
                    {activeDataset.columns.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 mb-1">
                    Indicator metric
                  </label>
                  <select
                    value={effectiveMetricCol}
                    onChange={(e) => setMetricCol(e.target.value)}
                    className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                  >
                    <option value="">Record count</option>
                    {activeDataset.columns
                      .filter((c) => c.type === 'number')
                      .map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  Point label column (optional)
                </label>
                <select
                  value={labelCol}
                  onChange={(e) => setLabelCol(e.target.value)}
                  className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                >
                  <option value="">Use Admin ID</option>
                  {activeDataset.columns.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Administrative level selector for new uploads */}
          <div className="border-t border-slate-100 dark:border-[#1C2F43] pt-3 space-y-2.5">
            <div className="flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <Layers className="h-3.5 w-3.5 text-[#16A36A]" />
              Boundary layers ({geoLayers.length})
            </div>
            <select
              value={adminLevel}
              onChange={(e) => setAdminLevel(e.target.value as GeoBoundaryLayer['adminLevel'])}
              aria-label="Administrative level for upload"
              className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
            >
              {MALAWI_ADMIN_LEVELS.map((lvl) => (
                <option key={lvl.id} value={lvl.id}>
                  Upload level: {lvl.label}
                </option>
              ))}
              <option value="custom">Upload level: Custom boundary</option>
            </select>

            {activeLayer && activeLayer.propertyKeys.length > 0 && (
              <div>
                <label className="block text-slate-600 dark:text-slate-400 mb-1">
                  GeoJSON join property
                </label>
                <select
                  value={effectiveJoinProp}
                  onChange={(e) => setJoinProp(e.target.value)}
                  className="h-8 w-full rounded border border-slate-200 dark:border-[#2A4159] bg-[#F4F6F8] dark:bg-[#0B1520] px-2"
                >
                  {activeLayer.propertyKeys.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-4">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showBoundaries}
                  onChange={(e) => setShowBoundaries(e.target.checked)}
                  className="accent-[#16A36A]"
                />
                Boundaries
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPoints}
                  onChange={(e) => setShowPoints(e.target.checked)}
                  className="accent-[#16A36A]"
                />
                GPS points ({geoPoints.length})
              </label>
            </div>

            {geoLayers.length > 0 && (
              <ul className="space-y-1.5 pt-1">
                {geoLayers.map((layer) => {
                  const checked =
                    visibleLayerIds.length > 0
                      ? visibleLayerIds.includes(layer.id)
                      : layer.id === geoLayers[0]?.id;
                  return (
                    <li
                      key={layer.id}
                      className="flex items-center justify-between gap-2 rounded border border-slate-100 dark:border-[#1C2F43] px-2.5 py-1.5"
                    >
                      <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setVisibleLayerIds((prev) =>
                              prev.includes(layer.id)
                                ? prev.filter((id) => id !== layer.id)
                                : [...prev, layer.id]
                            )
                          }
                          className="accent-[#16A36A]"
                        />
                        <span className="truncate font-medium text-[#10243A] dark:text-slate-200">
                          {layer.name}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={() => deleteGeoLayer(layer.id)}
                        aria-label={`Delete ${layer.name}`}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-slate-100 dark:border-[#1C2F43] pt-3 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            No built-in boundaries or synthetic coordinates are invented. Upload verified GeoJSON files (e.g., Malawi NSO District, TA, or Ward shapefiles converted to GeoJSON). Shapefile (.shp/.zip) conversion requires the backend GDAL service.
          </div>
        </aside>

        {/* Map Viewport */}
        <section className="xl:col-span-8 space-y-4">
          <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
            {!bounds || !projector ? (
              <div className="flex min-h-[460px] flex-col items-center justify-center text-center px-6 py-12">
                <MapPin className="h-9 w-9 text-slate-300 dark:text-slate-600 mb-3" />
                <h2 className="font-display text-base font-semibold text-[#10243A] dark:text-white">
                  No spatial data loaded
                </h2>
                <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                  Upload a GeoJSON boundary file or select a dataset containing numeric latitude and longitude columns to render interactive choropleth, point distribution, or heatmap layers.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 rounded-md bg-[#16A36A] px-4 py-2 text-xs font-medium text-white hover:bg-[#128A59]"
                >
                  Upload GeoJSON Boundary
                </button>
              </div>
            ) : (
              <svg
                ref={svgRef}
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full h-auto rounded-md border border-slate-100 dark:border-[#1C2F43] bg-[#F8FAFC] dark:bg-[#0E1B2A]"
                role="img"
                aria-label="Interactive GIS map"
              >
                {/* Heatmap cells */}
                {mapMode === 'heatmap' &&
                  heatCells.map((cell, i) => (
                    <rect
                      key={i}
                      x={cell.x}
                      y={cell.y}
                      width={cell.w}
                      height={cell.h}
                      fill={interpolateColor(cell.ratio)}
                      fillOpacity={0.2 + cell.ratio * 0.65}
                      rx="4"
                    />
                  ))}

                {/* GeoJSON Boundaries / Choropleth */}
                {showBoundaries &&
                  allFeatures.map((feature, idx) => {
                    const path = geometryToSvgPath(feature, projector.project);
                    if (!path) return null;
                    const props = feature.properties ?? {};
                    const keyRaw = effectiveJoinProp ? props[effectiveJoinProp] : undefined;
                    const key =
                      keyRaw !== undefined && keyRaw !== null
                        ? String(keyRaw).trim()
                        : `Feature ${idx + 1}`;
                    const matched = areaStats.get(key.toLowerCase());
                    const metricVal = matched
                      ? effectiveMetricCol
                        ? matched.mean
                        : matched.count
                      : null;
                    const ratio =
                      metricVal !== null
                        ? (metricVal - metricRange.min) / (metricRange.max - metricRange.min || 1)
                        : 0;

                    const fill =
                      mapMode === 'choropleth' && metricVal !== null
                        ? interpolateColor(ratio)
                        : isDark
                          ? '#16273A'
                          : '#E2E8F0';

                    return (
                      <path
                        key={idx}
                        d={path}
                        fill={fill}
                        fillOpacity={mapMode === 'choropleth' ? 0.85 : 0.45}
                        stroke={isDark ? '#334E68' : '#64748B'}
                        strokeWidth={1}
                        className="cursor-pointer transition-opacity hover:opacity-90"
                        onClick={() =>
                          setSelectedFeatureInfo({
                            name: key,
                            props,
                            metricValue: metricVal,
                            recordCount: matched?.count ?? 0,
                          })
                        }
                      >
                        <title>
                          {`${key}${metricVal !== null ? ` — ${formatNumber(metricVal, 2)} (n=${matched?.count ?? 0})` : ''}`}
                        </title>
                      </path>
                    );
                  })}

                {/* GPS Points */}
                {showPoints &&
                  mapMode !== 'heatmap' &&
                  geoPoints.slice(0, 1500).map((pt, idx) => {
                    const [x, y] = projector.project(pt.lon, pt.lat);
                    return (
                      <circle
                        key={idx}
                        cx={x}
                        cy={y}
                        r={mapMode === 'points' ? 5 : 3.5}
                        fill="#16A36A"
                        fillOpacity={0.82}
                        stroke="#FFFFFF"
                        strokeWidth={1.2}
                        className="cursor-pointer"
                        onClick={() =>
                          setSelectedFeatureInfo({
                            name: pt.label,
                            props: pt.raw as Record<string, unknown>,
                            metricValue: pt.value,
                            recordCount: 1,
                          })
                        }
                      >
                        <title>
                          {`${pt.label} (${pt.lat.toFixed(4)}, ${pt.lon.toFixed(4)})${
                            pt.value !== null ? ` — ${formatNumber(pt.value, 2)}` : ''
                          }`}
                        </title>
                      </circle>
                    );
                  })}
              </svg>
            )}

            {/* Legend */}
            {bounds && mapMode === 'choropleth' && (
              <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="tabular-nums">Min: {formatNumber(metricRange.min, 1)}</span>
                <div
                  className="mx-3 h-2.5 flex-1 rounded-full"
                  style={{
                    background: 'linear-gradient(to right, rgb(220,239,229), rgb(22,163,106), rgb(16,36,58))',
                  }}
                />
                <span className="tabular-nums">Max: {formatNumber(metricRange.max, 1)}</span>
              </div>
            )}
          </div>

          {/* Selected Area Statistics */}
          {selectedFeatureInfo && (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white">
                    {selectedFeatureInfo.name}
                  </h3>
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    Matched records: {selectedFeatureInfo.recordCount}
                    {selectedFeatureInfo.metricValue !== null
                      ? ` · ${effectiveMetricCol || 'Count'}: ${formatNumber(selectedFeatureInfo.metricValue, 2)}`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedFeatureInfo(null)}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* Administrative Coverage Summary Table (when Admin ID is selected) */}
          {activeDataset && areaStats.size > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] p-4 overflow-x-auto">
              <h3 className="font-display text-sm font-semibold text-[#10243A] dark:text-white mb-2.5">
                Geographic comparison by {effectiveJoinDataCol}
              </h3>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-[#22364C] text-slate-500">
                  <tr>
                    <th className="pb-2 pr-3 font-medium">Area</th>
                    <th className="pb-2 pr-3 text-right font-medium">Records</th>
                    {effectiveMetricCol && (
                      <>
                        <th className="pb-2 pr-3 text-right font-medium">
                          Sum ({effectiveMetricCol})
                        </th>
                        <th className="pb-2 text-right font-medium">
                          Mean ({effectiveMetricCol})
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
                  {Array.from(areaStats.entries())
                    .sort((a, b) => b[1].mean - a[1].mean)
                    .slice(0, 20)
                    .map(([area, stats]) => (
                      <tr key={area}>
                        <td className="py-2 pr-3 capitalize font-medium text-[#10243A] dark:text-slate-100">
                          {area}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums">
                          {stats.count.toLocaleString()}
                        </td>
                        {effectiveMetricCol && (
                          <>
                            <td className="py-2 pr-3 text-right font-mono tabular-nums">
                              {formatNumber(stats.sum, 2)}
                            </td>
                            <td className="py-2 text-right font-mono tabular-nums">
                              {formatNumber(stats.mean, 2)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
