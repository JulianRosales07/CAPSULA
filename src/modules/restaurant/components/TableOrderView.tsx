import { useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useReactToPrint } from 'react-to-print'
import toast from 'react-hot-toast'
import { Receipt } from '../../../components/Receipt'
import { KitchenTicket, type KitchenTicketItem } from './KitchenTicket'
import { listProducts, type Product } from '../../../services/api/products'
import { listCustomers } from '../../../services/api/customers'
import { createSale, type PaymentMethod, type Sale } from '../../../services/api/sales'
import { emitFactusInvoice } from '../../../services/api/factus'
import {
  closeTableOrder,
  upsertTableOrder,
  type RestaurantOrderItem,
  type RestaurantTableRecord,
} from '../../../services/api/restaurant'
import { useReceiptConfig } from '../../../hooks/useReceiptConfig'
import { useUiStore } from '../../../store/ui-store'
import { SearchIcon } from '../../../components/icons'

function money(value: number) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value)
}

interface Props {
  table: RestaurantTableRecord | null // null = Venta rápida sin mesa
  isRegisterOpen: boolean
  initialFocusCheckout?: boolean
  onBack: () => void
}

export function TableOrderView({
  table,
  isRegisterOpen,
  onBack,
}: Props) {
  const queryClient = useQueryClient()
  const user = useUiStore((s) => s.user)
  const receiptConfig = useReceiptConfig()
  const receiptRef = useRef<HTMLDivElement>(null)
  const preCheckRef = useRef<HTMLDivElement>(null)
  const kitchenTicketRef = useRef<HTMLDivElement>(null)

  const initialSavedItems = useMemo(() => table?.activeOrder?.items ?? [], [table?.activeOrder?.items])
  const [items, setItems] = useState<RestaurantOrderItem[]>(() => table?.activeOrder?.items ?? [])
  const [customerName, setCustomerName] = useState(table?.activeOrder?.customerName ?? '')
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(
    table?.activeOrder?.customerId ?? null,
  )
  const [showCustomerList, setShowCustomerList] = useState(false)
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASH')
  const [paymentAmount, setPaymentAmount] = useState('')
  const [autoPrint, setAutoPrint] = useState(receiptConfig.autoPrint ?? true)
  const [emitElectronicInvoice, setEmitElectronicInvoice] = useState(false)
  const [completedSale, setCompletedSale] = useState<Sale | null>(null)
  const [showReceiptModal, setShowReceiptModal] = useState(false)
  const [showComandaModal, setShowComandaModal] = useState(false)
  const [comandaMode, setComandaMode] = useState<'ALL' | 'NEW_ONLY'>('ALL')

  const { data: products = [], isLoading: loadingProducts } = useQuery({
    queryKey: ['products'],
    queryFn: listProducts,
  })

  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: listCustomers,
  })

  const categories = useMemo(() => {
    const set = new Set<string>()
    for (const p of products) {
      if (p.isActive !== false && p.categoryName) {
        set.add(p.categoryName)
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'))
  }, [products])

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products
      .filter((p) => p.isActive !== false)
      .filter((p) => {
        if (selectedCategory !== 'ALL' && (p.categoryName || 'Sin categoría') !== selectedCategory) {
          return false
        }
        if (!q) return true
        return (
          p.name.toLowerCase().includes(q) ||
          (p.sku || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q) ||
          (p.categoryName || '').toLowerCase().includes(q)
        )
      })
      .sort((a, b) => (b.stock > 0 ? 1 : 0) - (a.stock > 0 ? 1 : 0))
  }, [products, search, selectedCategory])

  const filteredCustomers = useMemo(() => {
    const q = customerName.trim().toLowerCase()
    if (!q) return []
    return customers
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.document?.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q),
      )
      .slice(0, 5)
  }, [customers, customerName])

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + it.price * it.quantity, 0),
    [items],
  )
  const total = subtotal
  const paidNum = paymentAmount.trim() === '' ? total : parseFloat(paymentAmount) || 0
  const change = paymentMethod === 'CASH' ? paidNum - total : 0

  const addProduct = (product: Product) => {
    if (product.stock <= 0) {
      toast.error(`"${product.name}" no tiene stock disponible`)
      return
    }
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.productId === product.id && it.unitFactor === 1)
      if (idx >= 0) {
        const nextQty = prev[idx].quantity + 1
        if (nextQty > product.stock) {
          toast.error('Stock insuficiente')
          return prev
        }
        return prev.map((it, i) => (i === idx ? { ...it, quantity: nextQty } : it))
      }
      return [
        ...prev,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          price: product.price,
          originalPrice: product.price,
          quantity: 1,
          stock: product.stock,
          unitFactor: 1,
          unitLabel: 'Unidad',
          productUnitId: null,
          note: '',
        },
      ]
    })
  }

  const updateQty = (index: number, nextQty: number) => {
    if (nextQty <= 0) {
      setItems((prev) => prev.filter((_, i) => i !== index))
      return
    }
    const target = items[index]
    if (target && nextQty * target.unitFactor > target.stock) {
      toast.error('Stock insuficiente')
      return
    }
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, quantity: nextQty } : it)))
  }

  const updateNote = (index: number, note: string) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, note } : it)))
  }

  // Calcula los platos nuevos agregados respecto a lo que ya estaba guardado en la mesa
  const newlyAddedItems = useMemo<KitchenTicketItem[]>(() => {
    if (initialSavedItems.length === 0) return []
    const prevQtyMap = new Map<string, number>()
    for (const prev of initialSavedItems) {
      const k = `${prev.productId}-${prev.unitFactor}-${(prev.note ?? '').trim()}`
      prevQtyMap.set(k, (prevQtyMap.get(k) ?? 0) + prev.quantity)
    }
    const diff: KitchenTicketItem[] = []
    for (const curr of items) {
      const k = `${curr.productId}-${curr.unitFactor}-${(curr.note ?? '').trim()}`
      const prevQty = prevQtyMap.get(k) ?? 0
      if (curr.quantity > prevQty) {
        diff.push({
          name: curr.name,
          quantity: curr.quantity - prevQty,
          unitLabel: curr.unitLabel,
          note: curr.note,
        })
      }
    }
    return diff
  }, [initialSavedItems, items])

  const comandaItems: KitchenTicketItem[] = useMemo(() => {
    if (comandaMode === 'NEW_ONLY' && newlyAddedItems.length > 0) {
      return newlyAddedItems
    }
    return items.map((it) => ({
      name: it.name,
      quantity: it.quantity,
      unitLabel: it.unitLabel,
      note: it.note,
    }))
  }, [comandaMode, newlyAddedItems, items])

  const handlePrintKitchenTicket = useReactToPrint({
    contentRef: kitchenTicketRef,
    documentTitle: `Comanda-${table?.name || 'Cocina'}`,
  })

  const saveOrderMutation = useMutation({
    mutationFn: async (params: { status: 'OPEN' | 'BILL_REQUESTED'; printComanda?: boolean }) => {
      if (!table) return null
      return upsertTableOrder(table.id, {
        items,
        customerId: selectedCustomerId,
        customerName: customerName.trim() || null,
        status: params.status,
      })
    },
    onSuccess: (_res, params) => {
      queryClient.invalidateQueries({ queryKey: ['restaurant-tables'] })
      if (items.length === 0) {
        toast.success(`${table?.name} liberada`)
        onBack()
        return
      }
      if (params.printComanda) {
        toast.success(`Pedido guardado en ${table?.name} — imprimiendo comanda`)
        setComandaMode(newlyAddedItems.length > 0 ? 'NEW_ONLY' : 'ALL')
        setShowComandaModal(true)
        return
      }
      if (params.status === 'BILL_REQUESTED') {
        toast.success(`${table?.name} marcada como "Cuenta pedida"`)
      } else {
        toast.success(`Pedido guardado en ${table?.name}`)
      }
      onBack()
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al guardar pedido'),
  })

  const handlePrintReceipt = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: `Factura-${completedSale?.id || 'Restaurante'}`,
    onAfterPrint: () => {
      setShowReceiptModal(false)
      setCompletedSale(null)
      onBack()
    },
  })

  const handlePrintPreCheck = useReactToPrint({
    contentRef: preCheckRef,
    documentTitle: `PreCuenta-${table?.name || 'Mesa'}`,
  })

  const checkoutMutation = useMutation({
    mutationFn: async () => {
      const sale = await createSale({
        customerId: selectedCustomerId ?? undefined,
        customerName:
          !selectedCustomerId
            ? customerName.trim() || (table ? table.name : undefined)
            : undefined,
        paymentMethod,
        items: items.map((it) => ({
          productId: it.productId,
          customName: it.note ? `${it.name} (${it.note})` : it.name,
          quantity: it.quantity,
          unitPrice: it.price,
          unitFactor: it.unitFactor,
          unitLabel: it.unitLabel,
          productUnitId: it.productUnitId ?? undefined,
        })),
        tax: 0,
        discount: 0,
      })

      if (table) {
        await closeTableOrder(table.id, { saleId: sale.id })
      }
      return sale
    },
    onSuccess: (sale) => {
      queryClient.invalidateQueries({ queryKey: ['restaurant-tables'] })
      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['sales'] })
      queryClient.invalidateQueries({ queryKey: ['cash-register-current'] })

      const shouldEmitDian = emitElectronicInvoice
      if (shouldEmitDian) {
        setEmitElectronicInvoice(false)
        toast.success(
          table
            ? `${table.name} cobrada. Enviando factura electrónica a DIAN…`
            : 'Venta registrada. Enviando factura electrónica a DIAN…',
        )
        emitFactusInvoice(sale.id)
          .then((res) => {
            queryClient.invalidateQueries({ queryKey: ['sales'] })
            if (res.estado_factura === 'APROBADA') {
              setCompletedSale((prev) =>
                prev && prev.id === sale.id
                  ? {
                      ...prev,
                      numero_factura: res.numero_factura,
                      cufe: res.cufe,
                      estado_factura: res.estado_factura,
                      url_pdf: res.url_pdf,
                      url_qr: res.url_qr,
                    }
                  : prev,
              )
              toast.success(`Factura electrónica DIAN aprobada (${res.numero_factura ?? ''})`)
            } else {
              toast.error(
                res.error_factura ||
                  'La venta se guardó, pero la factura DIAN quedó pendiente. Puedes reintentarla en Facturas.',
              )
            }
          })
          .catch((err: any) => {
            queryClient.invalidateQueries({ queryKey: ['sales'] })
            toast.error(
              err?.response?.data?.message ||
                'La venta se guardó, pero falló el envío a DIAN. Puedes reintentarlo en Facturas.',
            )
          })
      } else {
        toast.success(table ? `${table.name} cobrada y liberada` : 'Venta rápida registrada')
      }

      setCompletedSale(sale)
      setShowReceiptModal(true)
      if (autoPrint) {
        setTimeout(() => handlePrintReceipt(), 350)
      }
    },
    onError: (err: any) => toast.error(err?.response?.data?.message ?? 'Error al registrar cobro'),
  })

  const handleCheckout = () => {
    if (user?.isTrialExpired) {
      toast.error('Tu período de prueba ha finalizado (modo solo lectura)')
      return
    }
    if (!isRegisterOpen) {
      toast.error('Debes abrir la caja antes de cobrar')
      return
    }
    if (items.length === 0) {
      toast.error('Agrega al menos un producto al pedido')
      return
    }
    if (paymentMethod === 'PENDING' && !selectedCustomerId && !customerName.trim()) {
      toast.error('Ingresa el nombre del cliente para ventas fiadas')
      return
    }
    if (paymentMethod === 'CASH' && paidNum < total) {
      toast.error('Monto recibido insuficiente')
      return
    }
    checkoutMutation.mutate()
  }

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto lg:overflow-hidden bg-slate-100/80 p-3 text-slate-900 dark:bg-[#080c14] dark:text-white">
      {/* Barra superior */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-4 py-2.5 shadow-xs dark:border-white/[0.08] dark:bg-[#101726]">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200 dark:hover:bg-white/10"
          >
            ← Mapa de mesas
          </button>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              {table ? `${table.name} · ${table.zone}` : 'Venta rápida (Caja)'}
            </h2>
            <p className="text-[11px] text-slate-400">
              {items.reduce((s, i) => s + i.quantity, 0)} ítems · {money(total)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {items.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => {
                  setComandaMode(newlyAddedItems.length > 0 ? 'NEW_ONLY' : 'ALL')
                  setShowComandaModal(true)
                }}
                className="rounded-xl border border-orange-300 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 transition hover:bg-orange-100 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300"
              >
                🍳 Comanda cocina
              </button>
              <button
                type="button"
                onClick={() => handlePrintPreCheck()}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-white/10 dark:bg-white/[0.05] dark:text-slate-200"
              >
                🖨️ Pre-cuenta
              </button>
            </>
          )}
          {table && (
            <button
              type="button"
              disabled={saveOrderMutation.isPending}
              onClick={() => saveOrderMutation.mutate({ status: 'BILL_REQUESTED' })}
              className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-300"
            >
              🧾 Pedir cuenta
            </button>
          )}
        </div>
      </div>

      {/* Split-Screen: Menú / Catálogo (izquierda) + Comanda / Cobro (derecha) */}
      <div className="grid flex-1 min-h-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Izquierda: Buscador + Categorías + Grilla de productos */}
        <div className="flex min-h-[380px] lg:min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#101726]">
          <div className="shrink-0 space-y-2.5 border-b border-slate-100 p-3 dark:border-white/[0.06]">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 focus-within:border-blue-500 focus-within:bg-white dark:border-white/10 dark:bg-[#0b1120] dark:focus-within:border-blue-400 dark:focus-within:bg-[#0d1526]">
              <SearchIcon className="h-4 w-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar plato, bebida o producto..."
                className="flex-1 bg-transparent py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="text-xs text-slate-400 hover:text-slate-600"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Categorías */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setSelectedCategory('ALL')}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                  selectedCategory === 'ALL'
                    ? 'bg-[#2b66ff] text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/10'
                }`}
              >
                Todos ({products.filter((p) => p.isActive !== false).length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    selectedCategory === cat
                      ? 'bg-[#2b66ff] text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/[0.05] dark:text-slate-300 dark:hover:bg-white/10'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Grilla táctil de productos */}
          <div className="flex-1 overflow-y-auto p-3">
            {loadingProducts ? (
              <div className="py-12 text-center text-sm text-slate-400">Cargando menú...</div>
            ) : filteredProducts.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No se encontraron productos en esta categoría.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-4">
                {filteredProducts.map((product) => {
                  const out = product.stock <= 0
                  return (
                    <button
                      key={product.id}
                      type="button"
                      disabled={out}
                      onClick={() => addProduct(product)}
                      className={`group flex flex-col justify-between rounded-2xl border p-3 text-left transition ${
                        out
                          ? 'cursor-not-allowed border-slate-100 bg-slate-50/50 opacity-50 dark:border-white/[0.04] dark:bg-white/[0.02]'
                          : 'border-slate-200/80 bg-white hover:border-[#2b66ff] hover:bg-blue-50/40 hover:shadow-xs dark:border-white/[0.07] dark:bg-[#131b2e] dark:hover:border-blue-500/60 dark:hover:bg-blue-500/10'
                      }`}
                    >
                      <div>
                        <p className="line-clamp-2 text-xs font-bold text-slate-900 dark:text-white">
                          {product.name}
                        </p>
                        <p className="mt-0.5 text-[10px] text-slate-400">
                          {product.categoryName || 'General'} · Stock {product.stock}
                        </p>
                      </div>
                      <div className="mt-2.5 flex items-center justify-between">
                        <span className="text-xs font-extrabold tabular-nums text-[#2b66ff] dark:text-blue-400">
                          {money(product.price)}
                        </span>
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600 transition group-hover:bg-[#2b66ff] group-hover:text-white dark:bg-white/[0.08] dark:text-slate-200">
                          +
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>

        {/* Derecha: Comanda de la mesa + Cobro */}
        <div className="flex min-h-0 flex-col gap-3 overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#101726]">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {table ? `Pedido · ${table.name}` : 'Pedido actual'}
            </h3>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm('¿Vaciar los productos de este pedido?')) setItems([])
                }}
                className="text-xs font-medium text-rose-500 hover:underline"
              >
                Vaciar
              </button>
            )}
          </div>

          {/* Lista de ítems de la mesa */}
          <div className="flex-1 min-h-[140px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/[0.06]">
            {items.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center py-8 text-center text-xs text-slate-400">
                Toca los platos o bebidas de la izquierda para agregarlos a la mesa.
              </div>
            ) : (
              items.map((item, idx) => (
                <div key={`${item.productId}-${idx}`} className="py-2.5 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {money(item.price)} c/u
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/10 dark:bg-[#0b1120]">
                        <button
                          type="button"
                          onClick={() => updateQty(idx, item.quantity - 1)}
                          className="flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-white dark:hover:bg-white/10"
                        >
                          −
                        </button>
                        <span className="w-6 text-center text-xs font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQty(idx, item.quantity + 1)}
                          className="flex h-6 w-6 items-center justify-center rounded text-slate-500 hover:bg-white dark:hover:bg-white/10"
                        >
                          +
                        </button>
                      </div>
                      <span className="w-16 text-right text-xs font-bold tabular-nums text-slate-900 dark:text-white">
                        {money(item.price * item.quantity)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={item.note ?? ''}
                    onChange={(e) => updateNote(idx, e.target.value)}
                    placeholder="Nota cocina (ej: sin cebolla, término medio)..."
                    className="w-full rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1 text-[11px] text-slate-700 placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:outline-none dark:border-white/[0.06] dark:bg-[#0b1120] dark:text-slate-200 dark:focus:bg-[#0d1526]"
                  />
                </div>
              ))
            )}
          </div>

          {/* Cliente */}
          <div className="relative">
            <input
              type="text"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value)
                setSelectedCustomerId(null)
                setShowCustomerList(true)
              }}
              onFocus={() => setShowCustomerList(true)}
              onBlur={() => setTimeout(() => setShowCustomerList(false), 120)}
              placeholder={paymentMethod === 'PENDING' ? 'Nombre del deudor (obligatorio)...' : 'Cliente (opcional)...'}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none dark:border-white/10 dark:bg-[#0b1120] dark:text-white dark:focus:bg-[#0d1526]"
            />
            {showCustomerList && filteredCustomers.length > 0 && (
              <div className="absolute bottom-full left-0 right-0 z-20 mb-1 max-h-40 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-800">
                {filteredCustomers.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setCustomerName(c.fullName)
                      setSelectedCustomerId(c.id)
                      setShowCustomerList(false)
                    }}
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-700"
                  >
                    <span className="font-semibold text-slate-800 dark:text-white">{c.fullName}</span>
                    <span className="text-[10px] text-slate-400">{c.document || c.code}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Métodos de pago */}
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { key: 'CASH', label: 'Efectivo' },
                { key: 'CARD', label: 'Tarjeta' },
                { key: 'TRANSFER', label: 'Transf.' },
                { key: 'PENDING', label: 'Fiado' },
              ] as const
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setPaymentMethod(m.key)}
                className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                  paymentMethod === m.key
                    ? 'border-[#2b66ff] bg-[#2b66ff] text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/10 dark:bg-[#0b1120] dark:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Total y cambio */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3 dark:border-white/[0.07] dark:bg-[#0a101d] space-y-2">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">Total cuenta</span>
              <span className="text-xl font-extrabold tabular-nums text-slate-900 dark:text-white">
                {money(total)}
              </span>
            </div>
            {paymentMethod === 'CASH' && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Pagó con</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={paymentAmount}
                    onChange={(e) => setPaymentAmount(e.target.value)}
                    placeholder={String(total)}
                    className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right text-xs font-bold tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/10 dark:bg-[#131b2e] dark:text-white"
                  />
                  <span
                    className={`rounded-lg px-2 py-1 text-xs font-bold tabular-nums ${
                      change < 0
                        ? 'bg-rose-500/15 text-rose-500'
                        : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    Cambio {money(change < 0 ? change : Math.max(0, change))}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Botones de acción */}
          <div className="space-y-2">
            <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5 text-[11px] text-slate-600 select-none dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300">
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={emitElectronicInvoice}
                  onChange={(e) => setEmitElectronicInvoice(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="font-medium">Factura electrónica (DIAN)</span>
              </span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                  emitElectronicInvoice
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                    : 'bg-slate-200/80 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                }`}
              >
                {emitElectronicInvoice ? 'Activa' : 'Opcional'}
              </span>
            </label>

            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              <input
                type="checkbox"
                checked={autoPrint}
                onChange={(e) => setAutoPrint(e.target.checked)}
                className="rounded border-slate-300"
              />
              Imprimir ticket automáticamente al cobrar
            </label>

            <div className={`grid gap-2 ${table ? 'grid-cols-2' : 'grid-cols-1'}`}>
              {table && (
                <button
                  type="button"
                  disabled={saveOrderMutation.isPending}
                  onClick={() => saveOrderMutation.mutate({ status: 'OPEN', printComanda: items.length > 0 })}
                  className="rounded-xl border border-orange-300 bg-orange-50 px-3 py-2.5 text-xs font-bold text-orange-800 transition hover:bg-orange-100 dark:border-orange-500/35 dark:bg-orange-500/15 dark:text-orange-300"
                >
                  {saveOrderMutation.isPending ? 'Guardando…' : '🍳 Guardar y Comanda'}
                </button>
              )}
              <button
                type="button"
                disabled={!isRegisterOpen || items.length === 0 || checkoutMutation.isPending || user?.isTrialExpired}
                onClick={handleCheckout}
                className="rounded-xl bg-gradient-to-r from-[#2b66ff] to-[#4f46e5] px-4 py-2.5 text-xs font-bold text-white shadow-[0_6px_18px_rgba(43,102,255,0.3)] transition hover:from-[#2457e6] hover:to-[#4338ca] disabled:opacity-40"
              >
                {checkoutMutation.isPending ? 'Cobrando…' : table ? 'Cobrar Mesa' : 'Cobrar Venta'}
              </button>
            </div>
            {table && (
              <button
                type="button"
                disabled={saveOrderMutation.isPending}
                onClick={() => saveOrderMutation.mutate({ status: 'OPEN', printComanda: false })}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-slate-600 transition hover:bg-slate-50 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300 dark:hover:bg-white/10"
              >
                Solo guardar cuenta (sin imprimir comanda)
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Contenedor oculto para imprimir Pre-cuenta */}
      <div className="hidden">
        <div ref={preCheckRef} className="p-4 text-xs text-black font-mono">
          <div className="text-center font-bold text-sm mb-1">
            {receiptConfig.storeName || user?.storeName || 'Restaurante'}
          </div>
          <div className="text-center text-[11px] mb-2">
            PRE-CUENTA · {table?.name || 'Mostrador'}
          </div>
          <div className="border-t border-b border-dashed border-black py-1 my-1 space-y-1">
            {items.map((it, i) => (
              <div key={i} className="flex justify-between">
                <span>
                  {it.quantity}x {it.name}
                </span>
                <span>{money(it.price * it.quantity)}</span>
              </div>
            ))}
          </div>
          <div className="flex justify-between font-bold text-sm mt-2">
            <span>TOTAL A PAGAR</span>
            <span>{money(total)}</span>
          </div>
          <p className="text-center text-[10px] mt-3">Documento informativo — No válido como factura</p>
        </div>
      </div>

      {/* Modal de Comanda de Cocina */}
      {showComandaModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
          onClick={() => setShowComandaModal(false)}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  🍳 Comanda de Cocina
                </h2>
                <p className="text-xs text-slate-400">
                  Ticket sin precios para preparación en cocina
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowComandaModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {newlyAddedItems.length > 0 && (
              <div className="mb-3 flex rounded-xl bg-slate-100 p-1 text-xs dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setComandaMode('NEW_ONLY')}
                  className={`flex-1 rounded-lg py-1.5 font-semibold transition ${
                    comandaMode === 'NEW_ONLY'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Solo nuevos ({newlyAddedItems.reduce((s, i) => s + i.quantity, 0)})
                </button>
                <button
                  type="button"
                  onClick={() => setComandaMode('ALL')}
                  className={`flex-1 rounded-lg py-1.5 font-semibold transition ${
                    comandaMode === 'ALL'
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  Pedido completo ({items.reduce((s, i) => s + i.quantity, 0)})
                </button>
              </div>
            )}

            <div className="mb-4 flex-1 overflow-auto rounded-xl bg-slate-100 p-3 flex justify-center dark:bg-slate-800">
              <KitchenTicket
                ref={kitchenTicketRef}
                storeName={receiptConfig.storeName || user?.storeName || undefined}
                tableName={table?.name || 'Venta rápida'}
                zoneName={table?.zone}
                waiterName={table?.activeOrder?.waiterName || user?.fullName}
                customerName={customerName.trim() || undefined}
                orderNumber={table?.activeOrder?.id}
                isAddition={comandaMode === 'NEW_ONLY' && newlyAddedItems.length > 0}
                items={comandaItems}
                config={receiptConfig}
              />
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowComandaModal(false)
                  onBack()
                }}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Volver al salón
              </button>
              <button
                type="button"
                onClick={() => handlePrintKitchenTicket()}
                className="flex-1 rounded-xl bg-orange-600 py-2 text-xs font-bold text-white hover:bg-orange-700"
              >
                🖨️ Imprimir Comanda
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de recibo al cobrar */}
      {showReceiptModal && completedSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                ✓ Cobro completado
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowReceiptModal(false)
                  setCompletedSale(null)
                  onBack()
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>
            <div className="mb-4 flex-1 overflow-auto rounded-xl bg-slate-50 p-3 dark:bg-slate-800">
              <Receipt
                ref={receiptRef}
                saleId={completedSale.id}
                date={completedSale.created_at}
                customerName={completedSale.customers?.full_name || customerName || table?.name}
                config={receiptConfig}
                paymentMethod={completedSale.payment_method}
                items={completedSale.sale_items.map((it) => ({
                  name: it.custom_name || it.products?.name || 'Plato',
                  quantity: it.unit_quantity,
                  unitPrice: it.unit_price,
                  lineTotal: it.line_total,
                }))}
                subtotal={completedSale.subtotal}
                tax={completedSale.tax}
                discount={completedSale.discount}
                total={completedSale.total}
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowReceiptModal(false)
                  setCompletedSale(null)
                  onBack()
                }}
                className="flex-1 rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                Volver al salón
              </button>
              <button
                type="button"
                onClick={() => handlePrintReceipt()}
                className="flex-1 rounded-xl bg-slate-900 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900"
              >
                🖨️ Imprimir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
