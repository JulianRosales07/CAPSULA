import { apiClient } from './client'

export interface ExpenseTypeRecord {
  id: string
  name: string
  isDefault: boolean
  createdAt: string
}

export interface ExpenseRecord {
  id: string
  expenseDate: string
  createdAt: string
  receiptNumber: string
  expenseTypeId: string | null
  expenseTypeName: string
  supplierId: string | null
  supplierName: string
  supplierNit: string | null
  invoiceNumber: string
  paymentMethod: string
  concept: string
  subtotal: number
  taxAmount: number
  total: number
  responsibleUserId: string | null
  responsibleName: string
  deductFromCashRegister: boolean
  cashRegisterId: string | null
  cashRegisterLabel: string
  notes: string
}

export interface TaxRecord {
  id: string
  taxType: string
  name: string
  rate: number
  isDefault: boolean
  createdAt: string
}

export interface CustomerCreditRecord {
  id: string
  source: 'CREDIT' | 'SALE_PENDING'
  saleId: string | null
  date: string
  documentNumber: string
  customerId: string | null
  customerName: string
  customerDocument: string
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE'
  dueDate: string | null
  installments: number
  paidAmount: number
  totalAmount: number
  debtAmount: number
  payments: Array<{
    id: string
    amount: number
    payment_method: string
    note: string | null
    created_at: string
  }>
}

export type AccountingReportType =
  | 'sales-by-document'
  | 'sales-by-category'
  | 'sales-by-product'
  | 'inventory-purchases'
  | 'productions'
  | 'transfers'
  | 'wastes'
  | 'expenses'
  | 'product-profitability'

// Tipos de gasto
export async function listExpenseTypes(): Promise<ExpenseTypeRecord[]> {
  const { data } = await apiClient.get<{ success: boolean; data: ExpenseTypeRecord[] }>('/accounting/expense-types')
  return data.data ?? []
}

export async function createExpenseType(name: string): Promise<ExpenseTypeRecord> {
  const { data } = await apiClient.post<{ success: boolean; data: ExpenseTypeRecord }>('/accounting/expense-types', { name })
  return data.data
}

export async function updateExpenseType(id: string, name: string): Promise<ExpenseTypeRecord> {
  const { data } = await apiClient.put<{ success: boolean; data: ExpenseTypeRecord }>(`/accounting/expense-types/${id}`, { name })
  return data.data
}

export async function deleteExpenseType(id: string): Promise<void> {
  await apiClient.delete(`/accounting/expense-types/${id}`)
}

// Gastos
export async function listExpenses(params?: {
  from?: string
  to?: string
  expenseTypeId?: string
  supplierId?: string
  cashRegisterId?: string
}): Promise<ExpenseRecord[]> {
  const { data } = await apiClient.get<{ success: boolean; data: ExpenseRecord[] }>('/accounting/expenses', { params })
  return data.data ?? []
}

export async function createExpense(payload: {
  expenseDate: string
  receiptNumber?: string
  expenseTypeId?: string | null
  supplierId?: string | null
  invoiceNumber?: string
  paymentMethod: string
  concept: string
  subtotal: number
  taxAmount: number
  total: number
  deductFromCashRegister: boolean
  cashRegisterId?: string | null
  notes?: string
}) {
  const { data } = await apiClient.post('/accounting/expenses', payload)
  return data.data
}

export async function updateExpense(id: string, payload: Record<string, unknown>) {
  const { data } = await apiClient.put(`/accounting/expenses/${id}`, payload)
  return data.data
}

export async function deleteExpense(id: string): Promise<void> {
  await apiClient.delete(`/accounting/expenses/${id}`)
}

// Impuestos
export async function listTaxes(): Promise<TaxRecord[]> {
  const { data } = await apiClient.get<{ success: boolean; data: TaxRecord[] }>('/accounting/taxes')
  return data.data ?? []
}

export async function createTax(name: string, rate: number): Promise<TaxRecord> {
  const { data } = await apiClient.post<{ success: boolean; data: TaxRecord }>('/accounting/taxes', { name, rate })
  return data.data
}

export async function deleteTax(id: string): Promise<void> {
  await apiClient.delete(`/accounting/taxes/${id}`)
}

// Créditos a clientes
export async function listCustomerCredits(includePaid = false): Promise<CustomerCreditRecord[]> {
  const { data } = await apiClient.get<{ success: boolean; data: CustomerCreditRecord[] }>('/accounting/credits', {
    params: { includePaid: includePaid ? 'true' : 'false' },
  })
  return data.data ?? []
}

export async function registerCreditPayment(
  creditId: string,
  payload: { amount: number; paymentMethod: string; note?: string },
) {
  const { data } = await apiClient.post(`/accounting/credits/${creditId}/payments`, payload)
  return data.data
}

// Informes
export async function getAccountingReport<T = Record<string, unknown>>(
  type: AccountingReportType,
  params?: { from?: string; to?: string },
): Promise<T[]> {
  const { data } = await apiClient.get<{ success: boolean; data: T[] }>(`/accounting/reports/${type}`, { params })
  return data.data ?? []
}
