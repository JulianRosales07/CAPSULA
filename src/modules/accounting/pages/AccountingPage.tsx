import { useState } from 'react'
import { ExpensesTab } from '../components/ExpensesTab'
import { ExpenseTypesTab } from '../components/ExpenseTypesTab'
import { TaxesTab } from '../components/TaxesTab'
import { AccountingCustomersTab } from '../components/AccountingCustomersTab'
import { CustomerCreditsTab } from '../components/CustomerCreditsTab'
import { AccountingReportsTab } from '../components/AccountingReportsTab'

type AccountingSection =
  | 'expenses'
  | 'expense-types'
  | 'taxes'
  | 'customers'
  | 'credits'
  | 'reports'

const SECTIONS: Array<{ id: AccountingSection; label: string; icon: string }> = [
  { id: 'expenses', label: 'Gastos', icon: '💸' },
  { id: 'expense-types', label: 'Tipos de gasto', icon: '🏷️' },
  { id: 'taxes', label: 'Impuestos', icon: '🧾' },
  { id: 'customers', label: 'Clientes', icon: '👤' },
  { id: 'credits', label: 'Créditos a clientes', icon: '💳' },
  { id: 'reports', label: 'Informes', icon: '📊' },
]

export function AccountingPage() {
  const [section, setSection] = useState<AccountingSection>('expenses')

  return (
    <div className="space-y-5">
      {/* Encabezado + Subnavegación del módulo Contabilidad */}
      <div className="flex flex-col gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Contabilidad
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Administra gastos, tipos de gasto, impuestos, clientes, créditos e informes contables exportables.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200/80 bg-white p-1.5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
          {SECTIONS.map((s) => {
            const active = section === s.id
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition ${
                  active
                    ? 'bg-[#2b66ff] text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <span>{s.icon}</span>
                <span>{s.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Vista activa */}
      {section === 'expenses' && <ExpensesTab />}
      {section === 'expense-types' && <ExpenseTypesTab />}
      {section === 'taxes' && <TaxesTab />}
      {section === 'customers' && <AccountingCustomersTab />}
      {section === 'credits' && <CustomerCreditsTab />}
      {section === 'reports' && <AccountingReportsTab />}
    </div>
  )
}
