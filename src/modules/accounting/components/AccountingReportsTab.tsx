import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  getAccountingReport,
  type AccountingReportType,
} from '../../../services/api/accounting'
import { AccountingTable, type AccountingColumn } from './AccountingTable'
import { formatShortDate, moneyCOP } from '../utils/accountingExport'

const REPORTS: Array<{ id: AccountingReportType; label: string }> = [
  { id: 'sales-by-document', label: 'Ventas por documento' },
  { id: 'sales-by-category', label: 'Ventas por categorías' },
  { id: 'sales-by-product', label: 'Ventas por productos' },
  { id: 'inventory-purchases', label: 'Compras de inventario' },
  { id: 'productions', label: 'Producciones' },
  { id: 'transfers', label: 'Traslados' },
  { id: 'wastes', label: 'Mermas' },
  { id: 'expenses', label: 'Gastos' },
  { id: 'product-profitability', label: 'Utilidad de productos' },
]

export function AccountingReportsTab() {
  const [selected, setSelected] = useState<AccountingReportType>('sales-by-document')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  const query = useQuery({
    queryKey: ['accounting-report', selected, from, to],
    queryFn: () =>
      getAccountingReport<Record<string, any>>(selected, {
        from: from || undefined,
        to: to || undefined,
      }),
  })

  const currentLabel = REPORTS.find((r) => r.id === selected)?.label ?? 'Informe'

  const columns = useMemo<AccountingColumn<Record<string, any>>[]>(() => {
    const numCol = (key: string, header: string, isMoney = true, sum = false): AccountingColumn<Record<string, any>> => ({
      key,
      header,
      align: 'right',
      render: (r) => (isMoney ? moneyCOP(Number(r[key] || 0)) : Number(r[key] || 0)),
      exportValue: (r) => Number(r[key] || 0),
      footerValue: sum ? (all) => (isMoney ? moneyCOP(all.reduce((s, x) => s + Number(x[key] || 0), 0)) : all.reduce((s, x) => s + Number(x[key] || 0), 0)) : undefined,
      footerExportValue: sum ? (all) => all.reduce((s, x) => s + Number(x[key] || 0), 0) : undefined,
    })

    const txtCol = (key: string, header: string, isDate = false, footerLabel?: string): AccountingColumn<Record<string, any>> => ({
      key,
      header,
      render: (r) => (isDate ? formatShortDate(r[key]) : String(r[key] ?? '—')),
      exportValue: (r) => (isDate ? formatShortDate(r[key]) : String(r[key] ?? '—')),
      footerValue: footerLabel ? () => footerLabel : undefined,
      footerExportValue: footerLabel ? () => footerLabel : undefined,
    })

    switch (selected) {
      case 'sales-by-document':
        return [
          txtCol('documentNumber', 'Factura', false, 'TOTALES'),
          txtCol('date', 'Fecha', true),
          txtCol('tableName', 'Mesa'),
          numCol('guestsCount', 'Comensales', false, true),
          txtCol('biller', 'Facturador'),
          txtCol('seller', 'Vendedor'),
          txtCol('customer', 'Cliente'),
          txtCol('paymentMethod', 'Medio pago'),
          numCol('grossValue', 'Valor venta', true, true),
          numCol('discount', 'Descuentos', true, true),
          numCol('base', 'Base', true, true),
          numCol('tax', 'Impuestos', true, true),
          numCol('total', 'Total', true, true),
          numCol('tip', 'Propina', true, true),
        ]
      case 'sales-by-category':
        return [
          txtCol('category', 'Categoría', false, 'TOTALES'),
          numCol('gross', 'Valor ventas', true, true),
          numCol('discount', 'Descuentos', true, true),
          numCol('net', 'Neto', true, true),
          numCol('base', 'Base', true, true),
          numCol('tax', 'Impuesto', true, true),
          numCol('total', 'Total', true, true),
        ]
      case 'sales-by-product':
        return [
          txtCol('category', 'Categoría', false, 'TOTALES'),
          txtCol('code', 'Código'),
          txtCol('product', 'Producto'),
          numCol('quantity', 'Cantidad', false, true),
          numCol('price', 'Precio', true),
          txtCol('promotion', 'Promoción'),
          numCol('discount', 'Descuentos', true, true),
          numCol('tax', 'Impuesto', true, true),
          numCol('total', 'Total', true, true),
        ]
      case 'inventory-purchases':
        return [
          txtCol('date', 'Fecha', true, 'TOTALES'),
          txtCol('supplier', 'Proveedor'),
          txtCol('document', 'Documento'),
          txtCol('item', 'Insumo'),
          numCol('price', 'Precio', true),
          numCol('quantity', 'Cantidad', false, true),
          numCol('total', 'Total', true, true),
          numCol('paid', 'Pagos', true, true),
        ]
      case 'productions':
        return [
          txtCol('date', 'Fecha', true, 'TOTALES'),
          txtCol('responsible', 'Responsable'),
          txtCol('note', 'Nota'),
          txtCol('item', 'Ingrediente / Producto'),
          numCol('quantity', 'Cantidad', false, true),
        ]
      case 'transfers':
        return [
          txtCol('date', 'Fecha', true, 'TOTALES'),
          txtCol('sourceStore', 'Negocio origen'),
          txtCol('targetStore', 'Negocio destino'),
          txtCol('responsible', 'Responsable'),
          txtCol('item', 'Producto / Ingrediente'),
          numCol('quantity', 'Cantidad', false, true),
        ]
      case 'wastes':
        return [
          txtCol('date', 'Fecha', true, 'TOTALES'),
          txtCol('item', 'Producto / Ingrediente'),
          numCol('quantity', 'Cantidad', false, true),
          numCol('price', 'Precio', true),
          numCol('total', 'Total', true, true),
          txtCol('note', 'Nota'),
        ]
      case 'expenses':
        return [
          txtCol('expenseDate', 'Fecha', true, 'TOTALES'),
          txtCol('receiptNumber', 'Recibo'),
          txtCol('expenseTypeName', 'Tipo'),
          txtCol('supplierName', 'Proveedor'),
          txtCol('supplierNit', 'NIT Proveedor'),
          txtCol('concept', 'Concepto'),
          txtCol('cashRegisterLabel', 'Caja'),
          numCol('subtotal', 'Subtotal', true, true),
          numCol('taxAmount', 'Impuestos', true, true),
          numCol('total', 'Total', true, true),
        ]
      case 'product-profitability':
        return [
          txtCol('product', 'Producto', false, 'TOTALES'),
          numCol('price', 'Precio', true),
          numCol('avgCost', 'Costo promedio', true),
          numCol('marginAmount', 'Margen ($)', true, true),
          {
            key: 'marginPercent',
            header: 'Margen (%)',
            align: 'right',
            render: (r) => `${r.marginPercent ?? 0}%`,
            exportValue: (r) => `${r.marginPercent ?? 0}%`,
          },
          numCol('generalExpenses', 'Gastos generales', true, true),
          numCol('deliveryCommission', 'Comisión domicilio', true, true),
          numCol('netProfit', 'Utilidad neta ($)', true, true),
          {
            key: 'netProfitPercent',
            header: 'Utilidad neta (%)',
            align: 'right',
            render: (r) => `${r.netProfitPercent ?? 0}%`,
            exportValue: (r) => `${r.netProfitPercent ?? 0}%`,
          },
        ]
    }
  }, [selected])

  return (
    <div className="space-y-4">
      {/* Selector de los 9 informes */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 p-2 dark:border-slate-800 dark:bg-slate-800/40">
        {REPORTS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setSelected(r.id)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
              selected === r.id
                ? 'bg-[#2b66ff] text-white shadow-xs'
                : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
            }`}
          >
            {r.label}
          </button>
        ))}
      </div>

      <AccountingTable
        title={`Informe — ${currentLabel}`}
        exportFilename={`informe_${selected}`}
        data={query.data ?? []}
        columns={columns}
        isLoading={query.isLoading}
        emptyMessage={`No hay datos registrados para "${currentLabel}" en el rango seleccionado.`}
        searchPlaceholder={`Buscar en ${currentLabel.toLowerCase()}...`}
        rowKey={(_r, idx) => `${selected}-${idx}`}
        filtersBar={
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
            <span className="text-xs font-semibold text-slate-500">Rango:</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            <span className="text-xs text-slate-400">a</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            {(from || to) && (
              <button type="button" onClick={() => { setFrom(''); setTo('') }} className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400">
                Limpiar fechas
              </button>
            )}
          </div>
        }
      />
    </div>
  )
}
