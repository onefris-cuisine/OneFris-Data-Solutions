import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  X,
} from 'lucide-react';
import type { ColumnDataType, ColumnSchema, DataRow } from '../../types';
import { isMissingValue } from '../../utils/dataProcessing';

interface DataTableProps {
  columns: ColumnSchema[];
  rows: DataRow[];
  initialPageSize?: number;
  maxHeightClass?: string;
  compactHeader?: boolean;
  onFilteredRowsChange?: (rows: DataRow[]) => void;
}

const TYPE_LABEL: Record<ColumnDataType, string> = {
  number: 'num',
  string: 'text',
  boolean: 'bool',
  date: 'date',
  unknown: 'empty',
};

export const DataTable: React.FC<DataTableProps> = ({
  columns,
  rows,
  initialPageSize = 25,
  maxHeightClass = 'max-h-[540px]',
}) => {
  const [search, setSearch] = useState('');
  const [filterCol, setFilterCol] = useState<string>('');
  const [filterVal, setFilterVal] = useState<string>('');
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const filteredRows = useMemo(() => {
    let result = rows;

    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter((row) =>
        columns.some((col) => {
          const v = row[col.name];
          return v !== null && v !== undefined && String(v).toLowerCase().includes(q);
        })
      );
    }

    if (filterCol && filterVal.trim() !== '') {
      const f = filterVal.trim().toLowerCase();
      if (f === '(missing)') {
        result = result.filter((row) => isMissingValue(row[filterCol]));
      } else {
        result = result.filter((row) => {
          const v = row[filterCol];
          return v !== null && v !== undefined && String(v).toLowerCase().includes(f);
        });
      }
    }

    if (sortCol) {
      const colSchema = columns.find((c) => c.name === sortCol);
      const isNum = colSchema?.type === 'number';
      result = [...result].sort((a, b) => {
        const av = a[sortCol];
        const bv = b[sortCol];
        const aMiss = isMissingValue(av);
        const bMiss = isMissingValue(bv);
        if (aMiss && bMiss) return 0;
        if (aMiss) return 1;
        if (bMiss) return -1;

        if (isNum) {
          const an = Number(av);
          const bn = Number(bv);
          return sortDir === 'asc' ? an - bn : bn - an;
        }
        const cmp = String(av).localeCompare(String(bv), undefined, {
          numeric: true,
          sensitivity: 'base',
        });
        return sortDir === 'asc' ? cmp : -cmp;
      });
    }

    return result;
  }, [rows, columns, search, filterCol, filterVal, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pageRows = filteredRows.slice(startIdx, startIdx + pageSize);

  const toggleSort = (colName: string) => {
    if (sortCol === colName) {
      if (sortDir === 'asc') setSortDir('desc');
      else {
        setSortCol(null);
        setSortDir('asc');
      }
    } else {
      setSortCol(colName);
      setSortDir('asc');
    }
    setPage(1);
  };

  const resetFilters = () => {
    setSearch('');
    setFilterCol('');
    setFilterVal('');
    setSortCol(null);
    setPage(1);
  };

  const hasFilters = Boolean(search || (filterCol && filterVal) || sortCol);

  return (
    <div className="rounded-lg border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#101E2E] overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-[#22364C] px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          {/* Global search */}
          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search records..."
              aria-label="Search records"
              className="h-9 w-full rounded-md border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8] dark:bg-[#0B1520] pl-8 pr-3 text-sm text-[#172B3A] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#16A36A] focus:outline-none"
            />
          </div>

          {/* Column filter */}
          <div className="flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <select
              value={filterCol}
              onChange={(e) => {
                setFilterCol(e.target.value);
                setFilterVal('');
                setPage(1);
              }}
              aria-label="Filter column"
              className="h-9 rounded-md border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm text-[#172B3A] dark:text-slate-100 focus:border-[#16A36A] focus:outline-none"
            >
              <option value="">All columns</option>
              {columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
            {filterCol && (
              <input
                type="text"
                value={filterVal}
                onChange={(e) => {
                  setFilterVal(e.target.value);
                  setPage(1);
                }}
                placeholder="Contains or (missing)"
                aria-label="Filter value"
                className="h-9 w-40 rounded-md border border-slate-200 dark:border-[#22364C] bg-[#F4F6F8] dark:bg-[#0B1520] px-2.5 text-sm text-[#172B3A] dark:text-slate-100 placeholder:text-slate-400 focus:border-[#16A36A] focus:outline-none"
              />
            )}
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="flex items-center gap-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#10243A] dark:hover:text-white whitespace-nowrap"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        {/* Summary metadata (unboxed text) */}
        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
          <span>
            {filteredRows.length.toLocaleString()}
            {filteredRows.length !== rows.length ? ` of ${rows.length.toLocaleString()}` : ''} rows
          </span>
          <span aria-hidden="true">·</span>
          <span>{columns.length} columns</span>
        </div>
      </div>

      {/* Table viewport */}
      <div className={`overflow-auto ${maxHeightClass}`}>
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="sticky top-0 z-10 bg-[#F4F6F8] dark:bg-[#16273A] border-b border-slate-200 dark:border-[#22364C]">
            <tr>
              <th className="w-12 px-3 py-2.5 text-right font-mono text-[11px] font-medium text-slate-400 select-none">
                #
              </th>
              {columns.map((col) => {
                const isSorted = sortCol === col.name;
                const alignRight = col.type === 'number';
                return (
                  <th
                    key={col.name}
                    className={`px-3 py-2.5 font-semibold text-[#10243A] dark:text-slate-100 whitespace-nowrap select-none ${
                      alignRight ? 'text-right' : 'text-left'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col.name)}
                      className={`inline-flex items-center gap-1.5 hover:text-[#16A36A] transition-colors ${
                        alignRight ? 'flex-row-reverse' : ''
                      }`}
                    >
                      <span>{col.name}</span>
                      <span className="font-mono text-[10px] font-normal text-slate-400">
                        {TYPE_LABEL[col.type]}
                      </span>
                      {isSorted ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="h-3.5 w-3.5 text-[#16A36A]" />
                        ) : (
                          <ArrowDown className="h-3.5 w-3.5 text-[#16A36A]" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 text-slate-300 dark:text-slate-600" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-[#1C2F43]">
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + 1}
                  className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                >
                  No records match your current search or filter criteria.
                </td>
              </tr>
            ) : (
              pageRows.map((row, idx) => (
                <tr
                  key={startIdx + idx}
                  className="hover:bg-[#F4F6F8]/70 dark:hover:bg-white/[0.03] transition-colors"
                >
                  <td className="px-3 py-2 text-right font-mono text-[11px] text-slate-400 tabular-nums">
                    {startIdx + idx + 1}
                  </td>
                  {columns.map((col) => {
                    const val = row[col.name];
                    const missing = isMissingValue(val);
                    const alignRight = col.type === 'number';
                    return (
                      <td
                        key={col.name}
                        className={`px-3 py-2 whitespace-nowrap max-w-[280px] truncate ${
                          alignRight ? 'text-right font-mono tabular-nums' : 'text-left'
                        } ${
                          missing
                            ? 'text-amber-700/80 dark:text-amber-400/80 italic'
                            : 'text-[#172B3A] dark:text-slate-200'
                        }`}
                        title={missing ? 'Missing observation' : String(val)}
                      >
                        {missing ? '—' : String(val)}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col gap-2 border-t border-slate-200 dark:border-[#22364C] px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-600 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <span>Rows per page</span>
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            aria-label="Rows per page"
            className="rounded border border-slate-200 dark:border-[#22364C] bg-white dark:bg-[#0B1520] px-1.5 py-1 text-xs text-[#172B3A] dark:text-slate-100"
          >
            {[10, 25, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
          <span className="tabular-nums ml-2">
            {filteredRows.length === 0
              ? '0 records'
              : `${startIdx + 1}–${Math.min(startIdx + pageSize, filteredRows.length)} of ${filteredRows.length.toLocaleString()}`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            aria-label="Previous page"
            className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-[#22364C] disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="px-2 font-mono tabular-nums">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            aria-label="Next page"
            className="flex h-7 w-7 items-center justify-center rounded border border-slate-200 dark:border-[#22364C] disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-white/5"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
