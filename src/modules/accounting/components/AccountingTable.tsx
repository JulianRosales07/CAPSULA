import { useMemo, useState, type ReactNode } from 'react'
import { SearchIcon } from '../../../components/icons'
import { exportRowsToExcel, printTableDocument } from '../utils/accountingExport'

export interface AccountingColumn<T> {
  key: string
  header: string
  align?: 'left' | 'right' | 'center'
  render: (row: T) => ReactNode
  exportValue: (row: T) => string | number
  footerValue?: (allFiltered: T[]) => ReactNode
  footerExportValue?: (allFiltered: T[]) => string | number
}

interface Props<T> {
  title: string
  exportFilename: string
  data: T[]
  columns: AccountingColumn<T>[]
  isLoading?: boolean
  emptyMessage: string
  searchPlaceholder?: string
  searchMatcher?: (row: T, query: string) => boolean
  toolbarExtra?: ReactNode
  filtersBar?: ReactNode
  rowKey: (row: T, idx: number) => string
}

export function AccountingTable<T>({
  title,
  exportFilename,
  data,
  columns,
  isLoading = false,
  emptyMessage,
  searchPlaceholder = 'Buscar...',
  searchMatcher,
  toolbarExtra,
  filtersBar,
  rowKey,
}: Props<T>) {
  const [search, setSearch] = useState('')
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return data
    if (searchMatcher) return data.filter((r) => searchMatcher(r, q))
    return data.filter((r) =>
      columns.some((c) => String(c.exportValue(r) ?? '').toLowerCase().includes(q)),
    )
  }, [data, search, searchMatcher, columns])

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  )

  const hasFooter = columns.some((c) => Boolean(c.footerValue))

  const handleExportExcel = () => {
    const rows = filtered.map((r) => {
      const obj: Record<string, unknown> = {}
      for (const c of columns) {
        if (c.key === 'actions') continue
        obj[c.header] = c.exportValue(r)
      }
      return obj
    })
    exportRowsToExcel(exportFilename, title, rows)
  }

  const handlePrint = () => {
    const printableCols = columns.filter((c) => c.key !== 'actions')
    const headers = printableCols.map((c) => c.header)
    const rows = filtered.map((r) => printableCols.map((c) => c.exportValue(r)))
    const totals = hasFooter
      ? printableCols.map((c) => (c.footerExportValue ? c.footerExportValue(filtered) : ''))
      : undefined
    printTableDocument(title, headers, rows, totals)
  }

  return (
    <div className="space-y-3">
      {/* Barra de búsqueda y acciones */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(1)
            }}
            placeholder={searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-800"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {toolbarExtra}
          <button
            type="button"
            onClick={handlePrint}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            🖨️ Imprimir
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
          >
            📊 Exportar Excel
          </button>
        </div>
      </div>

      {/* Filtros adicionales */}
      {filtersBar}

      {/* Tabla */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                {columns.map((c) => (
                  <th
                    key={c.key}
                    className={`whitespace-nowrap px-3.5 py-3 ${
                      c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-12 text-center text-slate-400">
                    Cargando datos...
                  </td>
                </tr>
              ) : paginated.length === 0 ? (
                <tr>
                  <td colSpan={columns.length} className="px-4 py-12 text-center">
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                      {emptyMessage}
                    </p>
                  </td>
                </tr>
              ) : (
                paginated.map((row, idx) => (
                  <tr
                    key={rowKey(row, idx)}
                    className="transition hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className={`px-3.5 py-2.5 text-slate-700 dark:text-slate-200 ${
                          c.align === 'right' ? 'text-right tabular-nums' : c.align === 'center' ? 'text-center' : 'text-left'
                        }`}
                      >
                        {c.render(row)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
            {hasFooter && filtered.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800/80 dark:text-white">
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={`whitespace-nowrap px-3.5 py-2.5 ${
                        c.align === 'right' ? 'text-right tabular-nums' : c.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                    >
                      {c.footerValue ? c.footerValue(filtered) : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        {/* Paginación con selector de cantidad por página */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span>Mostrar</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value))
                setPage(1)
              }}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {[10, 25, 50, 100].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            <span>
              de <strong>{filtered.length}</strong> registros
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              Anterior
            </button>
            <span>
              Página {safePage} de {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200"
            >
              Siguiente
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
