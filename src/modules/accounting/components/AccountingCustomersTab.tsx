import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import * as XLSX from 'xlsx'
import toast from 'react-hot-toast'
import { createCustomer, listCustomers, type Customer } from '../../../services/api/customers'
import { AccountingTable, type AccountingColumn } from './AccountingTable'
import { formatShortDate, moneyCOP } from '../utils/accountingExport'

export function AccountingCustomersTab() {
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [importing, setImporting] = useState(false)
  const [form, setForm] = useState({
    fullName: '',
    documentType: 'CC',
    document: '',
    fiscalResponsibility: 'No responsable de IVA',
    email: '',
    phone: '',
    address: '',
    city: '',
    notes: '',
    loyaltyPoints: '0',
    creditLimit: '0',
  })

  const query = useQuery({ queryKey: ['customers'], queryFn: listCustomers })

  const createMutation = useMutation({
    mutationFn: () =>
      createCustomer({
        code: `CLI-${Date.now().toString().slice(-6)}`,
        fullName: form.fullName.trim(),
        documentType: form.documentType,
        document: form.document.trim() || null,
        fiscalResponsibility: form.fiscalResponsibility,
        email: form.email.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
        city: form.city.trim() || null,
        notes: form.notes.trim() || null,
        loyaltyPoints: Number(form.loyaltyPoints || 0),
        creditLimit: Number(form.creditLimit || 0),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      toast.success('Cliente creado correctamente')
      setModalOpen(false)
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error creando cliente'),
  })

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setImporting(true)
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array' })
      const sheet = wb.Sheets[wb.SheetNames[0]]
      const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '' })
      let created = 0
      for (const r of rows) {
        const fullName = String(r.Nombre || r.NombreCompleto || r['Nombre o razón social'] || r.fullName || '').trim()
        if (!fullName) continue
        try {
          await createCustomer({
            code: `CLI-${Date.now().toString().slice(-5)}-${created}`,
            fullName,
            documentType: String(r.TipoDocumento || r['Tipo documento'] || 'CC').trim(),
            document: String(r.Documento || r.NumeroDocumento || r.NIT || '').trim() || null,
            fiscalResponsibility: String(r.ResponsabilidadFiscal || 'No responsable de IVA').trim(),
            email: String(r.Email || r.Correo || '').trim() || null,
            phone: String(r.Telefono || r.Teléfono || '').trim() || null,
            address: String(r.Direccion || r.Dirección || '').trim() || null,
            city: String(r.Ciudad || '').trim() || null,
            notes: String(r.Notas || '').trim() || null,
            loyaltyPoints: Number(r.Puntos || 0) || 0,
            creditLimit: Number(r.CupoCredito || r['Cupo de crédito'] || 0) || 0,
          })
          created++
        } catch {
          // continuar con siguiente fila
        }
      }
      queryClient.invalidateQueries({ queryKey: ['customers'] })
      toast.success(`Importación completada: ${created} clientes creados`)
    } catch {
      toast.error('No se pudo leer el archivo Excel')
    } finally {
      setImporting(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const columns = useMemo<AccountingColumn<Customer>[]>(
    () => [
      { key: 'createdAt', header: 'Creación', render: (r) => formatShortDate(r.createdAt), exportValue: (r) => formatShortDate(r.createdAt) },
      { key: 'fiscal', header: 'Resp. fiscal', render: (r) => r.fiscalResponsibility || 'No responsable de IVA', exportValue: (r) => r.fiscalResponsibility || 'No responsable de IVA' },
      { key: 'fullName', header: 'Nombre / Razón social', render: (r) => <span className="font-semibold text-slate-900 dark:text-white">{r.fullName}</span>, exportValue: (r) => r.fullName },
      { key: 'doc', header: 'Tipo y Nº Documento', render: (r) => `${r.documentType || 'CC'} ${r.document || '—'}`, exportValue: (r) => `${r.documentType || 'CC'} ${r.document || ''}`.trim() },
      { key: 'email', header: 'Email', render: (r) => r.email || '—', exportValue: (r) => r.email || '' },
      { key: 'phone', header: 'Teléfono', render: (r) => r.phone || '—', exportValue: (r) => r.phone || '' },
      { key: 'address', header: 'Dirección', render: (r) => r.address || '—', exportValue: (r) => r.address || '' },
      { key: 'city', header: 'Ciudad', render: (r) => r.city || '—', exportValue: (r) => r.city || '' },
      { key: 'notes', header: 'Notas', render: (r) => r.notes || '—', exportValue: (r) => r.notes || '' },
      { key: 'points', header: 'Puntos', align: 'right', render: (r) => r.loyaltyPoints ?? 0, exportValue: (r) => r.loyaltyPoints ?? 0 },
      { key: 'creditLimit', header: 'Cupo crédito', align: 'right', render: (r) => moneyCOP(r.creditLimit ?? 0), exportValue: (r) => r.creditLimit ?? 0 },
    ],
    [],
  )

  return (
    <>
      <input ref={fileInputRef} type="file" accept=".xlsx,.xls" onChange={handleImportFile} className="hidden" />
      <AccountingTable
        title="Clientes"
        exportFilename="clientes_contabilidad"
        data={query.data ?? []}
        columns={columns}
        isLoading={query.isLoading}
        emptyMessage="No hay clientes registrados. Usa 'Nuevo cliente' o 'Importar desde archivo'."
        searchPlaceholder="Buscar por nombre o número de documento..."
        searchMatcher={(r, q) =>
          r.fullName.toLowerCase().includes(q) || (r.document ?? '').toLowerCase().includes(q)
        }
        rowKey={(r) => r.id}
        toolbarExtra={
          <>
            <button
              type="button"
              disabled={importing}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {importing ? 'Importando…' : '📥 Importar archivo'}
            </button>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="rounded-xl bg-[#2b66ff] px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700"
            >
              + Nuevo cliente
            </button>
          </>
        }
      />

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs" onClick={() => setModalOpen(false)}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 space-y-3 text-xs max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Nuevo cliente</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <input type="text" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Nombre o razón social *" className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <select value={form.documentType} onChange={(e) => setForm({ ...form, documentType: e.target.value })} className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                <option value="CC">CC - Cédula</option>
                <option value="NIT">NIT</option>
                <option value="CE">CE - Extranjería</option>
                <option value="PAS">Pasaporte</option>
              </select>
              <input type="text" value={form.document} onChange={(e) => setForm({ ...form, document: e.target.value })} placeholder="Número de documento" className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="text" value={form.fiscalResponsibility} onChange={(e) => setForm({ ...form, fiscalResponsibility: e.target.value })} placeholder="Responsabilidad fiscal" className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Email" className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="text" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="Teléfono" className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Dirección" className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="text" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Ciudad" className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="number" min="0" value={form.loyaltyPoints} onChange={(e) => setForm({ ...form, loyaltyPoints: e.target.value })} placeholder="Puntos" className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="number" min="0" value={form.creditLimit} onChange={(e) => setForm({ ...form, creditLimit: e.target.value })} placeholder="Cupo de crédito ($)" className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
              <input type="text" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Notas" className="sm:col-span-2 rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700 dark:bg-slate-800 dark:text-white" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="rounded-xl border border-slate-200 px-4 py-1.5 font-semibold text-slate-600 dark:border-slate-700 dark:text-slate-300">Cancelar</button>
              <button
                type="button"
                disabled={createMutation.isPending}
                onClick={() => {
                  if (!form.fullName.trim()) { toast.error('El nombre es obligatorio'); return }
                  createMutation.mutate()
                }}
                className="rounded-xl bg-[#2b66ff] px-4 py-1.5 font-bold text-white hover:bg-blue-700"
              >
                Guardar cliente
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
