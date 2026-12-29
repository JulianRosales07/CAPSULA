import * as XLSX from 'xlsx'

export function moneyCOP(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(Math.round(Number(value) || 0))
}

export function formatShortDate(iso?: string | null): string {
  if (!iso) return '—'
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

export function exportRowsToExcel(
  filename: string,
  sheetName: string,
  rows: Array<Record<string, unknown>>,
) {
  const safeRows = rows.length > 0 ? rows : [{ Mensaje: 'Sin datos para exportar' }]
  const ws = XLSX.utils.json_to_sheet(safeRows)
  const keys = Object.keys(safeRows[0] ?? {})
  ws['!cols'] = keys.map((k) => ({ wch: Math.max(14, k.length + 4) }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31))
  const today = new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `${filename}_${today}.xlsx`)
}

export function printTableDocument(
  title: string,
  headers: string[],
  rows: Array<Array<string | number>>,
  totalsRow?: Array<string | number>,
) {
  const win = window.open('', '_blank', 'width=1050,height=720')
  if (!win) return

  const headHtml = headers.map((h) => `<th>${h}</th>`).join('')
  const bodyHtml =
    rows.length === 0
      ? `<tr><td colspan="${headers.length}" style="text-align:center;padding:24px;color:#64748b;">No hay registros para mostrar.</td></tr>`
      : rows
          .map(
            (r) =>
              `<tr>${r.map((cell) => `<td>${String(cell ?? '—')}</td>`).join('')}</tr>`,
          )
          .join('')
  const footHtml = totalsRow
    ? `<tfoot><tr>${totalsRow.map((cell) => `<td><strong>${String(cell ?? '')}</strong></td>`).join('')}</tr></tfoot>`
    : ''

  win.document.write(`<!doctype html>
  <html lang="es">
    <head>
      <meta charset="utf-8" />
      <title>${title}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; padding: 24px; color: #0f172a; }
        h1 { font-size: 18px; margin: 0 0 4px 0; }
        p { font-size: 12px; color: #64748b; margin: 0 0 16px 0; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
        th { background: #f1f5f9; font-weight: 700; }
        tfoot td { background: #f8fafc; font-weight: 700; }
        @media print { body { padding: 0; } }
      </style>
    </head>
    <body>
      <h1>${title}</h1>
      <p>Generado el ${new Date().toLocaleString('es-CO')}</p>
      <table>
        <thead><tr>${headHtml}</tr></thead>
        <tbody>${bodyHtml}</tbody>
        ${footHtml}
      </table>
      <script>window.onload = function(){ window.print(); }</script>
    </body>
  </html>`)
  win.document.close()
}
