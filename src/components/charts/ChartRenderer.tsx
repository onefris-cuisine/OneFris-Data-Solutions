import React, { useMemo } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AggregationType,
  ChartFilter,
  ChartType,
  DataRow,
} from '../../types';
import { isMissingValue, parseNumericStrict } from '../../utils/dataProcessing';
import {
  aggregateValues,
  buildHistogramBins,
  calculateBoxPlotGroups,
} from '../../utils/statistics';
import { formatNumber } from '../../utils/formatters';

export const CHART_PALETTES: Record<string, { label: string; colors: string[] }> = {
  onefris: {
    label: 'OneFris Brand',
    colors: ['#16A36A', '#10243A', '#2B7A9E', '#D97706', '#4F6D8A', '#0D9488', '#64748B', '#DC2626'],
  },
  navy: {
    label: 'Executive Navy',
    colors: ['#10243A', '#244A73', '#3E73A8', '#6699CC', '#16A36A', '#475569', '#94A3B8', '#0F766E'],
  },
  emerald: {
    label: 'Forest & Teal',
    colors: ['#16A36A', '#0F766E', '#059669', '#0284C7', '#10243A', '#65A30D', '#0D9488', '#334155'],
  },
  categorical: {
    label: 'High Contrast',
    colors: ['#10243A', '#16A36A', '#E07A5F', '#2B7A9E', '#D97706', '#6D28D9', '#BE185D', '#475569'],
  },
};

export interface ChartConfig {
  chartType: ChartType;
  xAxis: string;
  yAxis: string;
  groupBy: string;
  aggregation: AggregationType;
  palette: string;
  showLabels: boolean;
  showLegend: boolean;
  filter: ChartFilter | null;
}

interface ChartRendererProps {
  rows: DataRow[];
  config: ChartConfig;
  isDark: boolean;
  height?: number;
}

function applyChartFilter(rows: DataRow[], filter: ChartFilter | null): DataRow[] {
  if (!filter || !filter.column || filter.value.trim() === '') return rows;
  const target = filter.value.trim().toLowerCase();

  return rows.filter((row) => {
    const val = row[filter.column];
    if (isMissingValue(val)) return false;
    if (filter.operator === 'equals') return String(val).trim().toLowerCase() === target;
    if (filter.operator === 'not_equals') return String(val).trim().toLowerCase() !== target;
    if (filter.operator === 'contains') return String(val).toLowerCase().includes(target);
    const num = parseNumericStrict(val);
    const cmp = Number(filter.value);
    if (num === null || Number.isNaN(cmp)) return false;
    if (filter.operator === 'gt') return num > cmp;
    if (filter.operator === 'lt') return num < cmp;
    return true;
  });
}

const BoxPlotSvg: React.FC<{
  groups: ReturnType<typeof calculateBoxPlotGroups>;
  colors: string[];
  isDark: boolean;
  height: number;
  showLabels: boolean;
}> = ({ groups, colors, isDark, height, showLabels }) => {
  if (groups.length === 0) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        No numeric observations available for box plot.
      </div>
    );
  }

  const width = 760;
  const margin = { top: 28, right: 28, bottom: 48, left: 60 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const globalMin = Math.min(...groups.map((g) => g.min));
  const globalMax = Math.max(...groups.map((g) => g.max));
  const span = globalMax - globalMin || 1;
  const padMin = globalMin - span * 0.08;
  const padMax = globalMax + span * 0.08;

  const yScale = (val: number) =>
    margin.top + plotH - ((val - padMin) / (padMax - padMin)) * plotH;

  const ticks = 5;
  const tickValues = Array.from({ length: ticks + 1 }, (_, i) =>
    padMin + ((padMax - padMin) * i) / ticks
  );

  const slotW = plotW / groups.length;
  const boxW = Math.min(64, slotW * 0.52);
  const axisColor = isDark ? '#334155' : '#CBD5E1';
  const gridColor = isDark ? '#1E3247' : '#E2E8F0';
  const textColor = isDark ? '#CBD5E1' : '#334155';
  const lineColor = isDark ? '#E2E8F0' : '#10243A';

  return (
    <svg
      data-export-chart="true"
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-full"
      role="img"
      aria-label="Box plot distribution chart"
    >
      {/* Grid lines & Y ticks */}
      {tickValues.map((tv, i) => {
        const y = yScale(tv);
        return (
          <g key={i}>
            <line
              x1={margin.left}
              x2={width - margin.right}
              y1={y}
              y2={y}
              stroke={gridColor}
              strokeDasharray="3 3"
            />
            <text
              x={margin.left - 8}
              y={y + 4}
              textAnchor="end"
              fontSize="11"
              fill={textColor}
              fontFamily="IBM Plex Mono, monospace"
            >
              {formatNumber(tv, 1)}
            </text>
          </g>
        );
      })}

      {/* Axes */}
      <line
        x1={margin.left}
        x2={margin.left}
        y1={margin.top}
        y2={margin.top + plotH}
        stroke={axisColor}
      />
      <line
        x1={margin.left}
        x2={width - margin.right}
        y1={margin.top + plotH}
        y2={margin.top + plotH}
        stroke={axisColor}
      />

      {/* Boxes */}
      {groups.map((g, idx) => {
        const cx = margin.left + slotW * idx + slotW / 2;
        const fill = colors[idx % colors.length];
        const yMin = yScale(g.min);
        const yQ1 = yScale(g.q1);
        const yMed = yScale(g.median);
        const yQ3 = yScale(g.q3);
        const yMax = yScale(g.max);
        const yMean = yScale(g.mean);
        const boxHeight = Math.max(2, yQ1 - yQ3);

        return (
          <g key={g.group}>
            <title>
              {`${g.group} (n=${g.count})\nMin: ${formatNumber(g.min)}\nQ1: ${formatNumber(g.q1)}\nMedian: ${formatNumber(g.median)}\nMean: ${formatNumber(g.mean)}\nQ3: ${formatNumber(g.q3)}\nMax: ${formatNumber(g.max)}`}
            </title>
            {/* Whisker vertical line */}
            <line x1={cx} x2={cx} y1={yMax} y2={yMin} stroke={lineColor} strokeWidth="1.5" />
            {/* Caps */}
            <line
              x1={cx - boxW * 0.3}
              x2={cx + boxW * 0.3}
              y1={yMax}
              y2={yMax}
              stroke={lineColor}
              strokeWidth="1.5"
            />
            <line
              x1={cx - boxW * 0.3}
              x2={cx + boxW * 0.3}
              y1={yMin}
              y2={yMin}
              stroke={lineColor}
              strokeWidth="1.5"
            />
            {/* IQR Box */}
            <rect
              x={cx - boxW / 2}
              y={yQ3}
              width={boxW}
              height={boxHeight}
              fill={fill}
              fillOpacity={0.78}
              stroke={lineColor}
              strokeWidth="1.25"
              rx="3"
            />
            {/* Median line */}
            <line
              x1={cx - boxW / 2}
              x2={cx + boxW / 2}
              y1={yMed}
              y2={yMed}
              stroke="#FFFFFF"
              strokeWidth="2.2"
            />
            {/* Mean dot */}
            <circle
              cx={cx}
              cy={yMean}
              r="3.2"
              fill={isDark ? '#101E2E' : '#FFFFFF'}
              stroke={lineColor}
              strokeWidth="1.5"
            />
            {showLabels && (
              <text
                x={cx}
                y={yMax - 7}
                textAnchor="middle"
                fontSize="10"
                fill={textColor}
                fontFamily="IBM Plex Mono, monospace"
              >
                Med {formatNumber(g.median, 1)}
              </text>
            )}
            <text
              x={cx}
              y={margin.top + plotH + 18}
              textAnchor="middle"
              fontSize="11.5"
              fill={textColor}
              fontFamily="Public Sans, sans-serif"
            >
              {g.group.length > 14 ? `${g.group.slice(0, 12)}…` : g.group}
            </text>
            <text
              x={cx}
              y={margin.top + plotH + 33}
              textAnchor="middle"
              fontSize="10"
              fill={isDark ? '#64748B' : '#94A3B8'}
              fontFamily="IBM Plex Mono, monospace"
            >
              n={g.count}
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const ChartRenderer: React.FC<ChartRendererProps> = ({
  rows,
  config,
  isDark,
  height = 380,
}) => {
  const paletteColors =
    CHART_PALETTES[config.palette]?.colors ?? CHART_PALETTES.onefris.colors;

  const filteredRows = useMemo(
    () => applyChartFilter(rows, config.filter),
    [rows, config.filter]
  );

  const tooltipStyle = {
    backgroundColor: isDark ? '#16273A' : '#FFFFFF',
    borderColor: isDark ? '#2A4159' : '#E2E8F0',
    borderRadius: '8px',
    fontSize: '12px',
    color: isDark ? '#F1F5F9' : '#10243A',
  };

  const axisTick = { fontSize: 12, fill: isDark ? '#94A3B8' : '#475569' };
  const gridStroke = isDark ? '#22364C' : '#E2E8F0';
  const axisLineStroke = isDark ? '#2A4159' : '#CBD5E1';

  const { chartType, xAxis, yAxis, groupBy, aggregation, showLabels, showLegend } = config;

  // Aggregated grouped data for column/bar/line/area
  const { seriesData, seriesKeys } = useMemo(() => {
    if (!xAxis) return { seriesData: [], seriesKeys: [] as string[] };
    if (chartType === 'histogram' || chartType === 'scatter' || chartType === 'boxplot') {
      return { seriesData: [], seriesKeys: [] as string[] };
    }

    const useCountOnly = aggregation === 'count' || !yAxis;

    if (groupBy && groupBy !== xAxis && chartType !== 'pie' && chartType !== 'donut') {
      const xMap = new Map<string, Map<string, number[]>>();
      const allGroups = new Set<string>();

      for (const row of filteredRows) {
        const xVal = isMissingValue(row[xAxis]) ? '(Missing)' : String(row[xAxis]).trim();
        const gVal = isMissingValue(row[groupBy]) ? '(Missing)' : String(row[groupBy]).trim();
        allGroups.add(gVal);
        if (!xMap.has(xVal)) xMap.set(xVal, new Map());
        const inner = xMap.get(xVal)!;
        if (!inner.has(gVal)) inner.set(gVal, []);

        if (useCountOnly) {
          inner.get(gVal)!.push(1);
        } else {
          const num = parseNumericStrict(row[yAxis] ?? null);
          if (num !== null) inner.get(gVal)!.push(num);
        }
      }

      const keys = Array.from(allGroups).slice(0, 8);
      const data = Array.from(xMap.entries()).map(([xKey, inner]) => {
        const obj: Record<string, string | number> = { name: xKey };
        for (const gk of keys) {
          obj[gk] = Number(aggregateValues(inner.get(gk) ?? [], aggregation).toFixed(2));
        }
        return obj;
      });
      return { seriesData: data.slice(0, 40), seriesKeys: keys };
    }

    const buckets = new Map<string, number[]>();
    for (const row of filteredRows) {
      const xVal = isMissingValue(row[xAxis]) ? '(Missing)' : String(row[xAxis]).trim();
      if (!buckets.has(xVal)) buckets.set(xVal, []);
      if (useCountOnly) {
        buckets.get(xVal)!.push(1);
      } else {
        const num = parseNumericStrict(row[yAxis] ?? null);
        if (num !== null) buckets.get(xVal)!.push(num);
      }
    }

    const labelKey = useCountOnly ? 'Count' : `${aggregation}(${yAxis})`;
    const data = Array.from(buckets.entries()).map(([name, vals]) => ({
      name,
      value: Number(aggregateValues(vals, aggregation).toFixed(2)),
    }));
    return { seriesData: data.slice(0, 40), seriesKeys: [labelKey] };
  }, [filteredRows, xAxis, yAxis, groupBy, aggregation, chartType]);

  const histogramData = useMemo(() => {
    if (chartType !== 'histogram') return [];
    const targetCol = xAxis || yAxis;
    const nums = filteredRows
      .map((r) => parseNumericStrict(r[targetCol] ?? null))
      .filter((n): n is number => n !== null);
    return buildHistogramBins(nums, 8);
  }, [chartType, filteredRows, xAxis, yAxis]);

  const scatterData = useMemo(() => {
    if (chartType !== 'scatter' || !xAxis || !yAxis) return [];
    return filteredRows
      .map((r) => {
        const x = parseNumericStrict(r[xAxis] ?? null);
        const y = parseNumericStrict(r[yAxis] ?? null);
        if (x === null || y === null) return null;
        return { x, y };
      })
      .filter((pt): pt is { x: number; y: number } => pt !== null);
  }, [chartType, filteredRows, xAxis, yAxis]);

  const boxPlotGroups = useMemo(() => {
    if (chartType !== 'boxplot') return [];
    const valueCol = yAxis || xAxis;
    const grp = groupBy || (xAxis && yAxis && xAxis !== yAxis ? xAxis : undefined);
    return calculateBoxPlotGroups(filteredRows, valueCol, grp);
  }, [chartType, filteredRows, xAxis, yAxis, groupBy]);

  if (filteredRows.length === 0) {
    return (
      <div
        style={{ height }}
        className="flex items-center justify-center text-sm text-slate-500 dark:text-slate-400"
      >
        No data records match the current filter criteria.
      </div>
    );
  }

  if (chartType === 'boxplot') {
    return (
      <div style={{ height }} className="w-full">
        <BoxPlotSvg
          groups={boxPlotGroups}
          colors={paletteColors}
          isDark={isDark}
          height={height}
          showLabels={showLabels}
        />
      </div>
    );
  }

  if (chartType === 'histogram') {
    if (histogramData.length === 0) {
      return (
        <div
          style={{ height }}
          className="flex items-center justify-center text-sm text-slate-500 dark:text-slate-400"
        >
          Select a numeric variable to build a histogram.
        </div>
      );
    }
    return (
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={histogramData} margin={{ top: 18, right: 20, left: 4, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="bin" tick={axisTick} axisLine={{ stroke: axisLineStroke }} tickLine={false} />
            <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
            <Bar dataKey="count" name="Frequency" fill={paletteColors[0]} radius={[3, 3, 0, 0]}>
              {showLabels && <LabelList dataKey="count" position="top" fontSize={11} fill={axisTick.fill} />}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chartType === 'scatter') {
    if (scatterData.length === 0) {
      return (
        <div
          style={{ height }}
          className="flex items-center justify-center text-sm text-slate-500 dark:text-slate-400"
        >
          Select numeric variables for both X-axis and Y-axis to build a scatter plot.
        </div>
      );
    }
    return (
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 18, right: 24, left: 6, bottom: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} />
            <XAxis type="number" dataKey="x" name={xAxis} tick={axisTick} axisLine={{ stroke: axisLineStroke }} />
            <YAxis type="number" dataKey="y" name={yAxis} tick={axisTick} axisLine={{ stroke: axisLineStroke }} />
            <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={tooltipStyle} />
            {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
            <Scatter name={`${xAxis} vs ${yAxis}`} data={scatterData} fill={paletteColors[0]} />
          </ScatterChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chartType === 'pie' || chartType === 'donut') {
    const innerRadius = chartType === 'donut' ? '52%' : 0;
    return (
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={seriesData.slice(0, 12)}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              outerRadius="74%"
              innerRadius={innerRadius}
              label={
                showLabels
                  ? ({ name, percent }) => `${name} (${((percent ?? 0) * 100).toFixed(0)}%)`
                  : false
              }
              labelLine={showLabels}
            >
              {seriesData.slice(0, 12).map((_, idx) => (
                <Cell key={idx} fill={paletteColors[idx % paletteColors.length]} />
              ))}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
          </PieChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const isGrouped = Boolean(groupBy && groupBy !== xAxis);

  if (chartType === 'bar') {
    return (
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={seriesData}
            layout="vertical"
            margin={{ top: 12, right: 32, left: 24, bottom: 12 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} horizontal={false} />
            <XAxis type="number" tick={axisTick} axisLine={{ stroke: axisLineStroke }} tickLine={false} />
            <YAxis
              type="category"
              dataKey="name"
              width={110}
              tick={axisTick}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
            {isGrouped ? (
              seriesKeys.map((key, idx) => (
                <Bar
                  key={key}
                  dataKey={key}
                  fill={paletteColors[idx % paletteColors.length]}
                  radius={[0, 3, 3, 0]}
                >
                  {showLabels && <LabelList dataKey={key} position="right" fontSize={10} fill={axisTick.fill} />}
                </Bar>
              ))
            ) : (
              <Bar dataKey="value" name={seriesKeys[0]} fill={paletteColors[0]} radius={[0, 4, 4, 0]}>
                {showLabels && <LabelList dataKey="value" position="right" fontSize={11} fill={axisTick.fill} />}
              </Bar>
            )}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chartType === 'line') {
    return (
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={seriesData} margin={{ top: 18, right: 24, left: 4, bottom: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={axisTick} axisLine={{ stroke: axisLineStroke }} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
            {isGrouped ? (
              seriesKeys.map((key, idx) => (
                <Line
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={paletteColors[idx % paletteColors.length]}
                  strokeWidth={2.2}
                  dot={{ r: 3.5 }}
                />
              ))
            ) : (
              <Line
                type="monotone"
                dataKey="value"
                name={seriesKeys[0]}
                stroke={paletteColors[0]}
                strokeWidth={2.4}
                dot={{ r: 4 }}
              >
                {showLabels && <LabelList dataKey="value" position="top" fontSize={11} fill={axisTick.fill} />}
              </Line>
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }

  if (chartType === 'area') {
    return (
      <div style={{ height }} className="w-full">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={seriesData} margin={{ top: 18, right: 24, left: 4, bottom: 16 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis dataKey="name" tick={axisTick} axisLine={{ stroke: axisLineStroke }} tickLine={false} />
            <YAxis tick={axisTick} axisLine={false} tickLine={false} />
            <Tooltip contentStyle={tooltipStyle} />
            {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
            {isGrouped ? (
              seriesKeys.map((key, idx) => (
                <Area
                  key={key}
                  type="monotone"
                  dataKey={key}
                  stroke={paletteColors[idx % paletteColors.length]}
                  fill={paletteColors[idx % paletteColors.length]}
                  fillOpacity={0.2}
                  strokeWidth={2}
                />
              ))
            ) : (
              <Area
                type="monotone"
                dataKey="value"
                name={seriesKeys[0]}
                stroke={paletteColors[0]}
                fill={paletteColors[0]}
                fillOpacity={0.22}
                strokeWidth={2.2}
              >
                {showLabels && <LabelList dataKey="value" position="top" fontSize={11} fill={axisTick.fill} />}
              </Area>
            )}
          </AreaChart>
        </ResponsiveContainer>
      </div>
    );
  }

  // Default: Column chart (vertical bars)
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={seriesData} margin={{ top: 20, right: 20, left: 4, bottom: 16 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
          <XAxis dataKey="name" tick={axisTick} axisLine={{ stroke: axisLineStroke }} tickLine={false} />
          <YAxis tick={axisTick} axisLine={false} tickLine={false} />
          <Tooltip contentStyle={tooltipStyle} />
          {showLegend && <Legend wrapperStyle={{ fontSize: 12 }} />}
          {isGrouped ? (
            seriesKeys.map((key, idx) => (
              <Bar
                key={key}
                dataKey={key}
                fill={paletteColors[idx % paletteColors.length]}
                radius={[3, 3, 0, 0]}
              >
                {showLabels && <LabelList dataKey={key} position="top" fontSize={10} fill={axisTick.fill} />}
              </Bar>
            ))
          ) : (
            <Bar dataKey="value" name={seriesKeys[0]} fill={paletteColors[0]} radius={[4, 4, 0, 0]} maxBarSize={64}>
              {showLabels && <LabelList dataKey="value" position="top" fontSize={11} fill={axisTick.fill} />}
            </Bar>
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};
