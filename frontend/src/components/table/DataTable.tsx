import { AppIcon } from '../common/AppIcon';
import { Fragment, useState, useMemo, type ReactNode } from 'react';
import { EmptyState } from '../common/EmptyState';
import { DataTableSkeleton } from '../common/Skeleton';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import './DataTable.css';

export interface Column<T> {
  id: string;
  header: string;
  accessor?: keyof T | ((row: T) => ReactNode);
  sortValue?: (row: T) => SortValue;
  /** Function accessors need sortValue; rendered React nodes are never sorted. */
  sortable?: boolean;
  align?: 'left' | 'center' | 'right';
  width?: string;
}

export type SortValue = string | number | boolean | Date | null | undefined;

const isSortValue = (value: unknown): value is SortValue =>
  value === null ||
  value === undefined ||
  typeof value === 'string' ||
  typeof value === 'number' ||
  typeof value === 'boolean' ||
  value instanceof Date;

const isMissingSortValue = (value: SortValue): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === 'number' && Number.isNaN(value)) ||
  (value instanceof Date && Number.isNaN(value.getTime()));

const getSortValue = <T,>(row: T, column: Column<T>): SortValue => {
  if (column.sortValue) {
    const value = column.sortValue(row);
    return isSortValue(value) ? value : undefined;
  }
  if (column.accessor === undefined || typeof column.accessor === 'function') return undefined;
  const value = row[column.accessor];
  return isSortValue(value) ? value : undefined;
};

const isSortableColumn = <T,>(column: Column<T>): boolean =>
  column.sortable === true &&
  (column.sortValue !== undefined ||
    (column.accessor !== undefined && typeof column.accessor !== 'function'));

const compareSortValues = (a: SortValue, b: SortValue): number => {
  const aMissing = isMissingSortValue(a);
  const bMissing = isMissingSortValue(b);

  if (aMissing || bMissing) {
    if (aMissing === bMissing) return 0;
    return aMissing ? 1 : -1;
  }

  const aNumber = a instanceof Date ? a.getTime() : a;
  const bNumber = b instanceof Date ? b.getTime() : b;

  if (typeof aNumber === 'string' && typeof bNumber === 'string') {
    return aNumber.localeCompare(bNumber);
  }
  if (typeof aNumber === 'boolean' && typeof bNumber === 'boolean') {
    return Number(aNumber) - Number(bNumber);
  }
  if (typeof aNumber === 'number' && typeof bNumber === 'number') {
    return aNumber < bNumber ? -1 : aNumber > bNumber ? 1 : 0;
  }

  const typeOrder = (value: SortValue) =>
    typeof value === 'boolean' ? 0 : typeof value === 'string' ? 2 : 1;
  return typeOrder(aNumber) - typeOrder(bNumber);
};

export interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (row: T) => string | number;
  selection?: {
    selectedKeys: readonly (string | number)[];
    onChange: (selectedKeys: (string | number)[]) => void;
    isRowSelectable?: (row: T) => boolean;
    getRowLabel?: (row: T) => string;
  };
  loading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  onSearchChange?: (query: string) => void;
  onPageSizeChange?: (pageSize: number) => void;
  defaultPageSize?: number;
  onRowClick?: (row: T) => void;
  className?: string;
  hidePagination?: boolean;
}

export function DataTable<T>({
  columns,
  data,
  keyExtractor,
  selection,
  loading = false,
  emptyTitle = 'No records found',
  emptyDescription = 'There are no items to display matching the criteria.',
  searchPlaceholder = 'Search records...',
  searchable = true,
  onSearchChange,
  onPageSizeChange,
  defaultPageSize = 10,
  onRowClick,
  className = '',
  hidePagination = false,
}: DataTableProps<T>) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortColumnId, setSortColumnId] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  // 1. Filter
  const filteredData = useMemo(() => {
    if (!searchQuery.trim()) {
      return data;
    }
    const q = searchQuery.toLowerCase().trim();
    return data.filter((row) => {
      return Object.values(row as Record<string, unknown>).some((val) => {
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(q);
      });
    });
  }, [data, searchQuery]);

  // 2. Sort
  const sortedData = useMemo(() => {
    if (!sortColumnId) return filteredData;
    const col = columns.find((c) => c.id === sortColumnId);
    if (!col || !isSortableColumn(col)) return filteredData;

    return filteredData
      .map((row, index) => ({ row, index, value: getSortValue(row, col) }))
      .sort((a, b) => {
        const comparison = compareSortValues(a.value, b.value);
        if (comparison === 0) return a.index - b.index;

        const aMissing = isMissingSortValue(a.value);
        const bMissing = isMissingSortValue(b.value);
        if (aMissing || bMissing) return comparison;

        return sortDirection === 'asc' ? comparison : -comparison;
      })
      .map(({ row }) => row);
  }, [filteredData, sortColumnId, sortDirection, columns]);

  // 3. Paginate
  const totalItems = sortedData.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedData = sortedData.slice(startIndex, startIndex + pageSize);
  const selectableRows = selection
    ? paginatedData.filter((row) => selection.isRowSelectable?.(row) ?? true)
    : [];
  const selectedKeys = new Set(selection?.selectedKeys ?? []);
  const selectedOnPage = selectableRows.filter((row) => selectedKeys.has(keyExtractor(row))).length;
  const allRowsSelected = selectableRows.length > 0 && selectedOnPage === selectableRows.length;
  const someRowsSelected = selectedOnPage > 0 && !allRowsSelected;

  const togglePageSelection = () => {
    if (!selection) return;
    const pageKeys = new Set(selectableRows.map(keyExtractor));
    const nextKeys = selection.selectedKeys.filter((key) => !pageKeys.has(key));
    if (!allRowsSelected) {
      nextKeys.push(...pageKeys);
    }
    selection.onChange(nextKeys);
  };

  const handleSort = (colId: string, sortable?: boolean) => {
    if (!sortable) return;
    if (sortColumnId === colId) {
      if (sortDirection === 'asc') {
        setSortDirection('desc');
      } else {
        setSortColumnId(null);
        setSortDirection('asc');
      }
    } else {
      setSortColumnId(colId);
      setSortDirection('asc');
    }
  };

  return (
    <div className={cn('data-table-container', className)}>
      {/* Top search & controls */}
      {searchable && (
        <div className="data-table__toolbar">
          <label className="data-table__search">
            <AppIcon name="search" aria-hidden="true" />
            <input
              type="text"
              className="data-table__search-input"
              placeholder={searchPlaceholder}
              value={searchQuery}
              onChange={(e) => {
                const query = e.target.value;
                setSearchQuery(query);
                onSearchChange?.(query);
                setPage(1);
              }}
              aria-label="Search records"
            />
          </label>

          <label className="data-table__page-size">
            <span>Rows per page</span>
            <select
              className="data-table__select"
              value={pageSize}
              onChange={(e) => {
                const nextPageSize = Number(e.target.value);
                setPageSize(nextPageSize);
                onPageSizeChange?.(nextPageSize);
                setPage(1);
              }}
              aria-label="Rows per page"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        </div>
      )}

      {/* Table presentation */}
      <div className="data-table__viewport">
        <table className="data-table__table" aria-busy={loading}>
          <thead>
            <tr>
              {selection && (
                <th scope="col" data-align="center" aria-label="Select rows">
                  <button
                    className="data-table__select-all"
                    type="button"
                    disabled={selectableRows.length === 0 || loading}
                    aria-label={`${allRowsSelected ? 'Deselect' : 'Select'} all ${selectableRows.length} rows on this page`}
                    aria-pressed={someRowsSelected ? 'mixed' : allRowsSelected}
                    onClick={togglePageSelection}
                  >
                    {allRowsSelected ? 'Deselect all' : 'Select all'}
                  </button>
                </th>
              )}
              {columns.map((col) => {
                const isSorted = sortColumnId === col.id;
                const isSortable = isSortableColumn(col);
                return (
                  <th
                    key={col.id}
                    scope="col"
                    style={{ width: col.width, cursor: isSortable ? 'pointer' : 'default' }}
                    data-align={col.align || 'left'}
                    aria-sort={
                      isSorted
                        ? sortDirection === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : undefined
                    }
                  >
                    {isSortable ? (
                      <button
                        className="data-table__sort"
                        type="button"
                        onClick={() => handleSort(col.id, isSortable)}
                      >
                        <span>{col.header}</span>
                        <AppIcon
                          name={isSorted ? sortDirection === 'asc' ? 'arrowUp' : 'arrowDown' : 'arrowDownUp'}
                          className="data-table__sort-icon"
                          aria-hidden="true"
                        />
                      </button>
                    ) : col.header}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length + (selection ? 1 : 0)} className="data-table__state">
                  <DataTableSkeleton
                    rows={Math.min(pageSize, 5)}
                    columns={columns.length + (selection ? 1 : 0)}
                    searchable={false}
                    className="data-table__loading-skeleton"
                  />
                </td>
              </tr>
            ) : paginatedData.length === 0 ? (
              <tr>
                <td colSpan={columns.length + (selection ? 1 : 0)} className="data-table__state">
                  <EmptyState title={emptyTitle} description={emptyDescription} />
                </td>
              </tr>
            ) : (
              paginatedData.map((row) => (
                <tr
                  key={keyExtractor(row)}
                  onClick={() => onRowClick && onRowClick(row)}
                  style={{ cursor: onRowClick ? 'pointer' : 'default' }}
                >
                  {selection && (
                    <td data-align="center">
                      <input
                        type="checkbox"
                        checked={selectedKeys.has(keyExtractor(row))}
                        disabled={!(selection.isRowSelectable?.(row) ?? true)}
                        onClick={(event) => event.stopPropagation()}
                        onChange={() => {
                          const key = keyExtractor(row);
                          selection.onChange(
                            selectedKeys.has(key)
                              ? selection.selectedKeys.filter((selectedKey) => selectedKey !== key)
                              : [...selection.selectedKeys, key]
                          );
                        }}
                        aria-label={`Select ${selection.getRowLabel?.(row) ?? `row ${keyExtractor(row)}`}`}
                      />
                    </td>
                  )}
                  {columns.map((col) => {
                    let cellContent: ReactNode = null;
                    if (typeof col.accessor === 'function') {
                      cellContent = col.accessor(row);
                    } else if (col.accessor) {
                      cellContent = row[col.accessor] as ReactNode;
                    }

                    return (
                      <td key={col.id} data-align={col.align || 'left'}>
                        {cellContent ?? '-'}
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
      {!hidePagination && !loading && totalItems > 0 && (
        <div className="data-table__pagination-bar">
          <div className="data-table__range">
            Showing <strong>{startIndex + 1}</strong> to{' '}
            <strong>{Math.min(startIndex + pageSize, totalItems)}</strong> of{' '}
            <strong>{totalItems}</strong> entries
          </div>

          <nav aria-label="Table pagination" className="data-table__pagination">
            <ul>
              <li>
                <button
                  type="button"
                  className="data-table__page-button"
                  onClick={() => setPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  aria-label="Previous page"
                >
                  <ChevronLeft aria-hidden="true" size={16} />
                </button>
              </li>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter(
                  (p) =>
                    p === 1 ||
                    p === totalPages ||
                    Math.abs(p - currentPage) <= 1
                )
                .map((p, idx, arr) => {
                  const prev = arr[idx - 1];
                  const showEllipsis = prev && p - prev > 1;

                  return (
                    <Fragment key={p}>
                      {showEllipsis && <li className="data-table__ellipsis" aria-hidden="true">...</li>}
                      <li>
                        <button
                          type="button"
                          className={`data-table__page-button ${p === currentPage ? 'is-current' : ''}`}
                          onClick={() => setPage(p)}
                          aria-current={p === currentPage ? 'page' : undefined}
                        >
                          {p}
                        </button>
                      </li>
                    </Fragment>
                  );
                })}
              <li>
                <button
                  type="button"
                  className="data-table__page-button"
                  onClick={() => setPage(currentPage + 1)}
                  disabled={currentPage === totalPages}
                  aria-label="Next page"
                >
                  <ChevronRight aria-hidden="true" size={16} />
                </button>
              </li>
            </ul>
          </nav>
        </div>
      )}
    </div>
  );
}
