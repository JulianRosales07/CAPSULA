import { apiClient } from './client'

export type FactusStatus = 'PENDIENTE' | 'APROBADA' | 'ERROR' | 'ANULADA' | null

export interface FactusEmitResult {
  alreadyApproved?: boolean
  numero_factura: string | null
  cufe: string | null
  estado_factura: FactusStatus
  url_pdf: string | null
  url_qr: string | null
  error_factura?: string | null
}

export async function getFactusNumberingRanges() {
  const { data } = await apiClient.get<{ success: boolean; data: any }>('/factus/numbering-ranges')
  return data.data
}

export async function emitFactusInvoice(
  saleId: string,
  options?: { sendEmail?: boolean; operationType?: '10' | '12'; taxRate?: number },
): Promise<FactusEmitResult> {
  const { data } = await apiClient.post<{ success: boolean; data: FactusEmitResult }>(
    `/factus/sales/${saleId}/emit`,
    options ?? {},
    { timeout: 65000 },
  )
  return data.data
}

export async function retryFactusInvoice(saleId: string): Promise<FactusEmitResult> {
  const { data } = await apiClient.post<{ success: boolean; data: FactusEmitResult }>(
    `/factus/sales/${saleId}/retry`,
    {},
    { timeout: 65000 },
  )
  return data.data
}

export async function emitFactusCreditNote(saleId: string, reason: string) {
  const { data } = await apiClient.post<{
    success: boolean
    data: { estado_factura: string; nota_credito_numero: string | null; nota_credito_cufe: string | null }
  }>(`/factus/sales/${saleId}/credit-note`, { reason }, { timeout: 65000 })
  return data.data
}

export async function downloadFactusPdf(billNumber: string) {
  const { data } = await apiClient.get<{ success: boolean; data: any }>(
    `/factus/bills/${encodeURIComponent(billNumber)}/pdf`,
  )
  const payload = data.data?.data ?? data.data
  const base64 = payload?.pdf_base_64_encoded
  const fileName = `${payload?.file_name || billNumber}.pdf`
  if (!base64) throw new Error('Factus no devolvió el PDF codificado')
  triggerBase64Download(base64, 'application/pdf', fileName)
}

export async function downloadFactusXml(billNumber: string) {
  const { data } = await apiClient.get<{ success: boolean; data: any }>(
    `/factus/bills/${encodeURIComponent(billNumber)}/xml`,
  )
  const payload = data.data?.data ?? data.data
  const base64 = payload?.xml_base_64_encoded
  const fileName = `${payload?.file_name || billNumber}.xml`
  if (!base64) throw new Error('Factus no devolvió el XML codificado')
  triggerBase64Download(base64, 'application/xml', fileName)
}

function triggerBase64Download(base64: string, mimeType: string, fileName: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  const blob = new Blob([bytes], { type: mimeType })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
