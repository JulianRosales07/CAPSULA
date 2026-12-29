import { useMemo, useState, useRef, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { useReactToPrint } from 'react-to-print'
import { Receipt } from '../../../components/Receipt'
import { BarcodeScanner } from '../../../components/BarcodeScanner'
import { listProducts, type Product } from '../../../services/api/products'
import {
  createSale,
  listSales,
  type Sale,
  type PaymentMethod,
  PAYMENT_METHOD_LABELS,
} from '../../../services/api/sales'
import { listCustomers } from '../../../services/api/customers'
import { getCurrentCashRegister, listCashRegisterHistory } from '../../../services/api/cash-registers'
import { listReservations, completeReservation, type CourtReservation } from '../../../services/api/reservations'
import { useReceiptConfig } from '../../../hooks/useReceiptConfig'
import { useStoreContext } from '../../../hooks/useStoreContext'
import { useUiStore } from '../../../store/ui-store'
import { isAdminUser } from '../../../shared/utils/permissions'
import { listSettings, updateSetting, createSetting } from '../../../services/api/settings'
import { emitFactusInvoice } from '../../../services/api/factus'

type CartItem = {
  productId: string
  sku: string
  name: string
  /** Precio de la presentación elegida */
  price: number
  /** Precio original de catálogo para referencia */
  originalPrice?: number
  /** Cantidad en la presentación elegida (no en unidades base) */
  quantity: number
  /** Stock disponible en UNIDADES BASE */
  stock: number
  /** Unidades base que representa la presentación elegida (1 = Unidad) */
  unitFactor: number
  /** Nombre de la presentación (Unidad, Caja x10, etc.) */
  unitLabel: string
  /** id de product_units si no es la unidad base */
  productUnitId: string | null
}

type PresentationOption = {
  label: string
  price: number
  factor: number
  productUnitId: string | null
}

function getPresentations(product: Product): PresentationOption[] {
  return [
    { label: 'Unidad', price: product.price, factor: 1, productUnitId: null },
    ...product.units.map((u) => ({
      label: u.name,
      price: u.price,
      factor: u.factor,
      productUnitId: u.id,
    })),
  ]
}

function money(value: number) {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    maximumFractionDigits: 0,
  }).format(value)
}

function formatTime(dateStr: string) {
  return new Date(dateStr).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
}

function isSameDay(dateStr: string) {
  const d = new Date(dateStr)
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  )
}

type ProductSalesSummary = {
  productName: string
  unitLabel: string
  quantity: number
  total: number
}

export type PosTab = {
  id: string
  ticketNumber: number
  cart: CartItem[]
  searchQuery: string
  paymentAmount: string
  paymentMethod: PaymentMethod
  isSplitPayment: boolean
  paymentMethod2: PaymentMethod
  splitAmount1: string
  splitAmount2: string
  cashReceived: string
  customerName: string
  selectedCustomerId: string | null
  reservationId?: string | null
}

const POS_TABS_STORAGE_KEY = 'pos_tabs_state_v1'

function getLowestAvailableTicketNumber(tabs: PosTab[]): number {
  const used = new Set(tabs.map((t) => t.ticketNumber))
  let num = 1
  while (used.has(num)) {
    num++
  }
  return num
}

function getInitialTabsState(): { tabs: PosTab[]; activeTabId: string } {
  try {
    const saved = localStorage.getItem(POS_TABS_STORAGE_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      if (Array.isArray(parsed.tabs) && parsed.tabs.length > 0) {
        // Normalizar los números de ticket para que no haya saltos arbitrarios (ej. 1 y 5 -> 1 y 2)
        const normalizedTabs: PosTab[] = parsed.tabs.map((t: PosTab, idx: number) => ({
          ...t,
          ticketNumber: idx + 1,
        }))
        const activeTabId = normalizedTabs.some((t) => t.id === parsed.activeTabId)
          ? parsed.activeTabId
          : normalizedTabs[0].id
        return { tabs: normalizedTabs, activeTabId }
      }
    }
  } catch (e) {}

  const initialTab: PosTab = {
    id: 'tab-1',
    ticketNumber: 1,
    cart: [],
    searchQuery: '',
    paymentAmount: '',
    paymentMethod: 'CASH',
    isSplitPayment: false,
    paymentMethod2: 'TRANSFER',
    splitAmount1: '',
    splitAmount2: '',
    cashReceived: '',
    customerName: '',
    selectedCustomerId: null,
  }
  return { tabs: [initialTab], activeTabId: initialTab.id }
}

export function PosPage() {
  const user = useUiStore((state) => state.user)
  const { hasReservations } = useStoreContext()
  const queryClient = useQueryClient()
  const receiptRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const paymentInputRef = useRef<HTMLInputElement>(null)
  const lastCustomerNameRef = useRef<string>('')   // persists across state resets
  const receiptConfig = useReceiptConfig()

  const { data: products = [], isLoading } = useQuery({
    queryKey: ['products'],
    queryFn: listProducts,
  })

  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: listCustomers,
  })

  const { data: dbSettings = [] } = useQuery({
    queryKey: ['settings'],
    queryFn: listSettings,
  })

  const isAdmin = isAdminUser(user)
  const allowCashierPriceEdit = dbSettings.find((s) => s.key === 'allowCashierPriceEdit')?.value === 'true'
  const canEditPrice = isAdmin || allowCashierPriceEdit

  const togglePriceAuthMutation = useMutation({
    mutationFn: async (nextVal: boolean) => {
      const existing = dbSettings.find((s) => s.key === 'allowCashierPriceEdit')
      if (existing) {
        await updateSetting('allowCashierPriceEdit', nextVal ? 'true' : 'false')
      } else {
        await createSetting('allowCashierPriceEdit', nextVal ? 'true' : 'false')
      }
      return nextVal
    },
    onSuccess: (nextVal) => {
      queryClient.invalidateQueries({ queryKey: ['settings'] })
      if (nextVal) {
        toast.success('Autorización concedida: los cajeros pueden modificar precios')
      } else {
        toast.success('Autorización quitada: precios bloqueados para cajeros')
      }
    },
    onError: () => toast.error('Error al actualizar la autorización'),
  })

  const cashRegisterQuery = useQuery({
    queryKey: ['cash-register-current'],
    queryFn: getCurrentCashRegister,
    refetchInterval: 30000,
  })
  const isRegisterOpen = Boolean(cashRegisterQuery.data)

  const [showDailySales, setShowDailySales] = useState(false)
  const [emitElectronicInvoice, setEmitElectronicInvoice] = useState(false)
  const [showScanner, setShowScanner] = useState(false)
  const [showMobileMenu, setShowMobileMenu] = useState(false)
  const mobileMenuRef = useRef<HTMLDivElement>(null)
  const dailySalesQuery = useQuery({
    queryKey: ['sales'],
    queryFn: () => listSales(),
    enabled: showDailySales,
  })
  const registerHistoryQuery = useQuery({
    queryKey: ['cash-register-history'],
    queryFn: listCashRegisterHistory,
    enabled: showDailySales,
  })

  // ===== Estado de pestañas / tickets múltiples =====
  const [tabsState, setTabsState] = useState(() => getInitialTabsState())
  const { tabs, activeTabId } = tabsState

  const activeTab = useMemo(() => {
    return tabs.find((t) => t.id === activeTabId) || tabs[0] || {
      id: 'tab-default',
      ticketNumber: 1,
      cart: [],
      searchQuery: '',
      paymentAmount: '',
      paymentMethod: 'CASH' as PaymentMethod,
      isSplitPayment: false,
      paymentMethod2: 'TRANSFER' as PaymentMethod,
      splitAmount1: '',
      splitAmount2: '',
      cashReceived: '',
      customerName: '',
      selectedCustomerId: null,
    }
  }, [tabs, activeTabId])

  // Persistir pestañas en localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        POS_TABS_STORAGE_KEY,
        JSON.stringify({ tabs, activeTabId }),
      )
    } catch (e) {}
  }, [tabs, activeTabId])

  const updateActiveTab = (updater: Partial<PosTab> | ((current: PosTab) => PosTab)) => {
    setTabsState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((t) => {
        if (t.id !== prev.activeTabId) return t
        if (typeof updater === 'function') {
          return updater(t)
        }
        return { ...t, ...updater }
      }),
    }))
  }

  // Proxies para el ticket activo
  const cart = activeTab.cart
  const searchQuery = activeTab.searchQuery
  const paymentAmount = activeTab.paymentAmount
  const paymentMethod = activeTab.paymentMethod
  const isSplitPayment = activeTab.isSplitPayment
  const paymentMethod2 = activeTab.paymentMethod2
  const splitAmount1 = activeTab.splitAmount1
  const splitAmount2 = activeTab.splitAmount2
  const cashReceived = activeTab.cashReceived
  const customerName = activeTab.customerName
  const selectedCustomerId = activeTab.selectedCustomerId

  const setCart = (action: CartItem[] | ((prev: CartItem[]) => CartItem[])) => {
    setTabsState((prev) => ({
      ...prev,
      tabs: prev.tabs.map((t) => {
        if (t.id !== prev.activeTabId) return t
        const newCart = typeof action === 'function' ? action(t.cart) : action
        return { ...t, cart: newCart }
      }),
    }))
  }

  const setSearchQuery = (val: string) => updateActiveTab({ searchQuery: val })
  const setPaymentAmount = (val: string) => updateActiveTab({ paymentAmount: val })
  const setPaymentMethod = (val: PaymentMethod) => updateActiveTab({ paymentMethod: val })
  const setIsSplitPayment = (val: boolean) => updateActiveTab({ isSplitPayment: val })
  const setPaymentMethod2 = (val: PaymentMethod) => updateActiveTab({ paymentMethod2: val })
  const setSplitAmount1 = (val: string) => updateActiveTab({ splitAmount1: val })
  const setSplitAmount2 = (val: string) => updateActiveTab({ splitAmount2: val })
  const setCashReceived = (val: string) => updateActiveTab({ cashReceived: val })
  const setCustomerName = (val: string) => updateActiveTab({ customerName: val })
  const setSelectedCustomerId = (val: string | null) => updateActiveTab({ selectedCustomerId: val })

  // Acciones de pestañas
  const handleSelectTab = (tabId: string) => {
    setTabsState((prev) => ({ ...prev, activeTabId: tabId }))
    setTimeout(() => searchInputRef.current?.focus(), 50)
  }

  const handleAddNewTab = () => {
    setTabsState((prev) => {
      const newTicketNum = getLowestAvailableTicketNumber(prev.tabs)
      const newTab: PosTab = {
        id: `tab-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        ticketNumber: newTicketNum,
        cart: [],
        searchQuery: '',
        paymentAmount: '',
        paymentMethod: 'CASH',
        isSplitPayment: false,
        paymentMethod2: 'TRANSFER',
        splitAmount1: '',
        splitAmount2: '',
        cashReceived: '',
        customerName: '',
        selectedCustomerId: null,
      }
      const updatedTabs = [...prev.tabs, newTab].sort((a, b) => a.ticketNumber - b.ticketNumber)
      return {
        ...prev,
        tabs: updatedTabs,
        activeTabId: newTab.id,
      }
    })
    setTimeout(() => searchInputRef.current?.focus(), 50)
  }

  const handleCloseTab = (tabId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    const target = tabs.find((t) => t.id === tabId)
    if (!target) return

    if (tabs.length === 1) {
      if (target.cart.length > 0) {
        if (confirm('¿Limpiar los productos de este ticket?')) {
          setCart([])
          setSearchQuery('')
          setPaymentAmount('')
          setPaymentMethod('CASH')
          setIsSplitPayment(false)
          setPaymentMethod2('TRANSFER')
          setSplitAmount1('')
          setSplitAmount2('')
          setCashReceived('')
          setCustomerName('')
          setSelectedCustomerId(null)
        }
      }
      return
    }

    if (target.cart.length > 0) {
      if (!confirm(`El Ticket #${target.ticketNumber} tiene ${target.cart.length} producto(s). ¿Deseas cerrarlo y descartar esta venta?`)) {
        return
      }
    }

    setTabsState((prev) => {
      const newTabs = prev.tabs.filter((t) => t.id !== tabId)
      let newActiveId = prev.activeTabId
      if (prev.activeTabId === tabId) {
        const closedIndex = prev.tabs.findIndex((t) => t.id === tabId)
        const nextIndex = Math.max(0, closedIndex - 1)
        newActiveId = newTabs[nextIndex].id
      }
      return {
        ...prev,
        tabs: newTabs,
        activeTabId: newActiveId,
      }
    })
    setTimeout(() => searchInputRef.current?.focus(), 50)
  }

  const [showCustomerSuggestions, setShowCustomerSuggestions] = useState(false)
  const [completedSale, setCompletedSale] = useState<Sale | null>(null)
  const [showReceipt, setShowReceipt] = useState(false)
  const [lastSale, setLastSale] = useState<Sale | null>(null)
  const [autoPrintEnabled, setAutoPrintEnabled] = useState(true)
  const [presentationPicker, setPresentationPicker] = useState<Product | null>(null)
  const [viewingSale, setViewingSale] = useState<Sale | null>(null)
  const [dailySalesTab, setDailySalesTab] = useState<'PAYMENTS' | 'PRODUCTS'>('PAYMENTS')
  const [dailySalesPaymentFilter, setDailySalesPaymentFilter] = useState<string>('ALL')

  // ===== Estado de Reservas de Canchas =====
  const location = useLocation()
  const [showReservationPicker, setShowReservationPicker] = useState(false)
  const [reservationSearchQuery, setReservationSearchQuery] = useState('')

  const pendingReservationsQuery = useQuery({
    queryKey: ['reservations-pending'],
    queryFn: () => listReservations(),
    enabled: showReservationPicker,
    staleTime: 0,
    refetchOnMount: true,
  })

  const loadReservationIntoCart = (res: CourtReservation) => {
    const balanceToPay = res.pendingBalance > 0 ? res.pendingBalance : res.totalPrice
    const reservationItem: CartItem = {
      productId: `reservation-${res.id}`,
      sku: 'CANCHA',
      name: `Alquiler ${res.courtName} (${res.reservationDate} ${res.startTime}–${res.endTime})`,
      price: balanceToPay,
      originalPrice: balanceToPay,
      quantity: 1,
      stock: 9999,
      unitFactor: 1,
      unitLabel: res.totalAdvanced > 0 ? `Saldo (Abonado ${money(res.totalAdvanced)})` : 'Alquiler',
      productUnitId: null,
    }

    setCart((current) => {
      const filtered = current.filter((it) => !it.productId.startsWith('reservation-'))
      return [...filtered, reservationItem]
    })
    setCustomerName(res.customerName)
    setSelectedCustomerId(res.customerId || null)
    updateActiveTab({ reservationId: res.id })
    setShowReservationPicker(false)
    toast.success(`Cancha "${res.courtName}" cargada (Saldo a cobrar: ${money(balanceToPay)})`)
    setTimeout(() => searchInputRef.current?.focus(), 50)
  }

  useEffect(() => {
    if (location.state && (location.state as any).loadReservation) {
      loadReservationIntoCart((location.state as any).loadReservation)
      window.history.replaceState({}, document.title)
    }
  }, [location.state])

  const createSaleMutation = useMutation({
    mutationFn: createSale,
    onSuccess: (sale) => {
      setCompletedSale(sale)
      setLastSale(sale)
      setShowReceipt(true)

      const currentResId = activeTab.reservationId
      if (currentResId) {
        completeReservation(currentResId, sale.id)
          .then(() => {
            queryClient.invalidateQueries({ queryKey: ['reservations'] })
            queryClient.invalidateQueries({ queryKey: ['reservations-pending'] })
          })
          .catch((err) => console.error('Error completando reserva:', err))
      }

      setTabsState((prev) => {
        if (prev.tabs.length > 1) {
          const remaining = prev.tabs.filter((t) => t.id !== prev.activeTabId)
          const pendingWithProducts = remaining.find((t) => t.cart.length > 0) || remaining[0]
          return {
            ...prev,
            tabs: remaining,
            activeTabId: pendingWithProducts.id,
          }
        } else {
          const newTab: PosTab = {
            id: `tab-${Date.now()}`,
            ticketNumber: 1,
            cart: [],
            searchQuery: '',
            paymentAmount: '',
            paymentMethod: 'CASH',
            isSplitPayment: false,
            paymentMethod2: 'TRANSFER',
            splitAmount1: '',
            splitAmount2: '',
            cashReceived: '',
            customerName: '',
            selectedCustomerId: null,
            reservationId: null,
          }
          return {
            ...prev,
            tabs: [newTab],
            activeTabId: newTab.id,
          }
        }
      })

      queryClient.invalidateQueries({ queryKey: ['products'] })
      queryClient.invalidateQueries({ queryKey: ['sales'] })
      queryClient.invalidateQueries({ queryKey: ['cash-register-current'] })

      const shouldEmitDian = emitElectronicInvoice
      if (shouldEmitDian) {
        setEmitElectronicInvoice(false)
        toast.success('Venta registrada. Enviando factura electrónica a DIAN…')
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
        toast.success('Venta registrada (sin facturación electrónica)')
      }

      if (autoPrintEnabled) {
        setTimeout(() => handlePrint(), 400)
      }
    },
  })

  const handlePrint = useReactToPrint({
    contentRef: receiptRef,
    documentTitle: `Factura-${completedSale?.id || 'POS'}`,
    onAfterPrint: () => {
      setShowReceipt(false)
      setCompletedSale(null)
      searchInputRef.current?.focus()
    },
  })

  useEffect(() => {
    searchInputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (receiptConfig.autoPrint !== undefined) {
      setAutoPrintEnabled(receiptConfig.autoPrint)
    }
  }, [receiptConfig.autoPrint])

  const normalizeText = (text: string) =>
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

  const filteredProducts = useMemo(() => {
    if (!searchQuery.trim()) return []
    const query = normalizeText(searchQuery.trim())
    return products
      .filter((p) => p.isActive !== false)
      .filter((p) => {
        const nameMatch = normalizeText(p.name).includes(query)
        const skuMatch = normalizeText(p.sku || '').includes(query)
        const barcodeMatch = p.barcode ? normalizeText(p.barcode).includes(query) : false
        const descMatch = p.description ? normalizeText(p.description).includes(query) : false
        const unitMatch = p.units?.some(
          (u) => normalizeText(u.name).includes(query) || (u.barcode && normalizeText(u.barcode).includes(query)),
        )
        return nameMatch || skuMatch || barcodeMatch || descMatch || unitMatch
      })
      .sort((a, b) => {
        // Priorizar productos con stock disponible
        const aHasStock = a.stock > 0 ? 1 : 0
        const bHasStock = b.stock > 0 ? 1 : 0
        if (aHasStock !== bHasStock) return bHasStock - aHasStock
        // Priorizar coincidencia al inicio del nombre
        const aStarts = normalizeText(a.name).startsWith(query) ? 1 : 0
        const bStarts = normalizeText(b.name).startsWith(query) ? 1 : 0
        return bStarts - aStarts
      })
      .slice(0, 8)
  }, [products, searchQuery])

  const filteredCustomers = useMemo(() => {
    const query = customerName.trim().toLowerCase()
    if (!query) return []
    return customers
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(query) ||
          c.document?.toLowerCase().includes(query) ||
          c.code.toLowerCase().includes(query),
      )
      .slice(0, 6)
  }, [customers, customerName])

  const playBeep = () => {
    // Se usa Web Audio API (oscilador) en vez de <audio>/new Audio(...) a propósito:
    // un elemento HTMLMediaElement registra una "sesión de medios" en el navegador,
    // lo que hace que Chrome/Edge muestre el popup de "Controles multimedia globales"
    // (◄ ❙❙ ►) flotando sobre la ventana mientras esa sesión siga activa, incluso al
    // navegar a otras páginas de la SPA. Un oscilador no crea esa sesión.
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext
      if (!AudioCtx) return
      const ctx = new AudioCtx()
      const oscillator = ctx.createOscillator()
      const gain = ctx.createGain()
      oscillator.type = 'sine'
      oscillator.frequency.value = 880
      gain.gain.value = 0.05
      oscillator.connect(gain)
      gain.connect(ctx.destination)
      oscillator.start()
      oscillator.stop(ctx.currentTime + 0.08)
      oscillator.onended = () => ctx.close()
    } catch {
      // ignore
    }
  }

  /**
   * Suma en UNIDADES BASE todo lo que ya está reservado en el carrito para un producto,
   * sin importar la presentación (Unidad, Caja x10, etc). Permite excluir una presentación
   * (por su factor) para calcular cuánto queda disponible para ESA línea en particular.
   */
  const getReservedBaseQuantity = (productId: string, excludeFactor?: number) =>
    cart.reduce((sum, item) => {
      if (item.productId !== productId) return sum
      if (excludeFactor !== undefined && item.unitFactor === excludeFactor) return sum
      return sum + item.quantity * item.unitFactor
    }, 0)

  const addToCartWithPresentation = (
    product: Product,
    presentation: PresentationOption,
    quantity: number = 1,
  ) => {
    const existing = cart.find(
      (item) => item.productId === product.id && item.unitFactor === presentation.factor,
    )
    const newQuantity = (existing?.quantity ?? 0) + quantity
    const reservedByOtherLines = getReservedBaseQuantity(product.id, presentation.factor)
    const totalReserved = reservedByOtherLines + newQuantity * presentation.factor

    if (totalReserved > product.stock) {
      toast.error('Stock insuficiente para esa presentación')
      return
    }

    setCart((current) => {
      const existingItem = current.find(
        (item) => item.productId === product.id && item.unitFactor === presentation.factor,
      )
      if (existingItem) {
        return current.map((item) =>
          item === existingItem ? { ...item, quantity: newQuantity } : item,
        )
      }
      return [
        ...current,
        {
          productId: product.id,
          sku: product.sku,
          name: product.name,
          price: presentation.price,
          originalPrice: presentation.price,
          quantity,
          stock: product.stock,
          unitFactor: presentation.factor,
          unitLabel: presentation.label,
          productUnitId: presentation.productUnitId,
        },
      ]
    })

    setSearchQuery('')
    searchInputRef.current?.focus()
    playBeep()
  }

  const addProductToCart = (product: Product, quantity: number = 1) => {
    if (product.stock <= 0) {
      toast.error(`"${product.name}" no tiene stock disponible (0 unidades).`)
      return
    }

    const presentations = getPresentations(product)

    if (presentations.length > 1) {
      // El producto tiene más de una presentación (ej. Unidad + Caja x10): preguntar cuál vender
      setPresentationPicker(product)
      return
    }

    addToCartWithPresentation(product, presentations[0], quantity)
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (filteredProducts.length > 0) {
        addProductToCart(filteredProducts[0])
      } else if (searchQuery.trim()) {
        // Buscar coincidencia exacta por SKU/código de barras del producto o de una presentación
        const exactProduct = products.find(
          (p) => p.sku === searchQuery.trim() || p.barcode === searchQuery.trim(),
        )
        if (exactProduct) {
          addProductToCart(exactProduct)
          return
        }
        const productWithUnit = products.find((p) =>
          p.units.some((u) => u.barcode === searchQuery.trim()),
        )
        if (productWithUnit) {
          const unit = productWithUnit.units.find((u) => u.barcode === searchQuery.trim())!
          addToCartWithPresentation(productWithUnit, {
            label: unit.name,
            price: unit.price,
            factor: unit.factor,
            productUnitId: unit.id,
          })
          return
        }
        toast.error('Producto no encontrado')
      }
    }
  }

  const updateQuantity = (index: number, newQuantity: number) => {
    if (newQuantity <= 0) {
      removeProduct(index)
      return
    }
    const item = cart[index]
    if (item) {
      const reservedByOtherLines = getReservedBaseQuantity(item.productId, item.unitFactor)
      if (reservedByOtherLines + newQuantity * item.unitFactor > item.stock) {
        toast.error('Stock insuficiente')
        return
      }
    }
    setCart((current) =>
      current.map((cartItem, i) => (i === index ? { ...cartItem, quantity: newQuantity } : cartItem)),
    )
  }

  const updatePrice = (index: number, newPrice: number) => {
    const validPrice = Math.max(0, isNaN(newPrice) ? 0 : newPrice)
    setCart((current) =>
      current.map((cartItem, i) => (i === index ? { ...cartItem, price: validPrice } : cartItem)),
    )
  }

  const removeProduct = (index: number) => {
    setCart((current) => current.filter((_, i) => i !== index))
  }

  const clearCart = () => {
    if (cart.length === 0) return
    if (confirm('¿Limpiar toda la venta?')) {
      setCart([])
      setSearchQuery('')
      setPaymentAmount('')
      setPaymentMethod('CASH')
      setIsSplitPayment(false)
      setPaymentMethod2('TRANSFER')
      setSplitAmount1('')
      setSplitAmount2('')
      setCashReceived('')
      setCustomerName('')
      setSelectedCustomerId(null)
      searchInputRef.current?.focus()
      toast.success('Venta limpiada')
    }
  }

  const totalUnits = useMemo(() => cart.reduce((sum, item) => sum + item.quantity, 0), [cart])

  const quickProducts = useMemo(() => {
    return products
      .filter((p) => p.isActive !== false && p.stock > 0)
      .slice(0, 4)
  }, [products])

  const subtotal = useMemo(() => cart.reduce((sum, item) => sum + item.price * item.quantity, 0), [cart])
  const tax = 0
  const discount = 0
  const total = subtotal + tax - discount

  // Cálculos de pago único vs pago mixto
  const singlePaidAmount = paymentAmount.trim() === '' ? total : parseFloat(paymentAmount) || 0

  const parsedSplit1 = parseFloat(splitAmount1) || 0
  const parsedSplit2 = parseFloat(splitAmount2) || 0
  const splitTotal = parsedSplit1 + parsedSplit2

  // Calcular porción de efectivo si aplica en pago mixto
  const hasCashInSplit = isSplitPayment && (paymentMethod === 'CASH' || paymentMethod2 === 'CASH')
  const cashAmountInSplit = isSplitPayment
    ? (paymentMethod === 'CASH' ? parsedSplit1 : 0) + (paymentMethod2 === 'CASH' ? parsedSplit2 : 0)
    : 0

  const cashReceivedAmount = cashReceived.trim() === '' ? cashAmountInSplit : parseFloat(cashReceived) || 0

  const change = isSplitPayment
    ? (hasCashInSplit ? cashReceivedAmount - cashAmountInSplit : 0)
    : (paymentMethod === 'CASH' ? singlePaidAmount - total : 0)

  const focusPayment = () => {
    if (!isRegisterOpen) {
      toast.error('Debes abrir la caja antes de cobrar')
      return
    }
    if (cart.length === 0) {
      toast.error('Agrega productos para cobrar')
      return
    }
    paymentInputRef.current?.focus()
    paymentInputRef.current?.select()
  }

  const customerNameRef = useRef<HTMLInputElement>(null)

  const handleConfirmPayment = () => {
    if (user?.isTrialExpired) {
      toast.error('🔴 El período de prueba ha finalizado. La aplicación está en modo solo lectura. Comunícate con soporte para habilitar el servicio completo.')
      return
    }
    if (!isRegisterOpen) {
      toast.error('Debes abrir la caja antes de cobrar')
      return
    }
    if (cart.length === 0) {
      toast.error('El carrito está vacío')
      return
    }

    // Ventas PENDIENTES requieren el nombre del deudor
    if (paymentMethod === 'PENDING' && !selectedCustomerId && !customerName.trim()) {
      toast.error('⏳ Debes ingresar el nombre de la persona que debe esta factura (Fiado)')
      customerNameRef.current?.focus()
      return
    }

    const currentCustName = customerName.trim()
    lastCustomerNameRef.current = currentCustName

    if (isSplitPayment) {
      if (parsedSplit1 <= 0 || parsedSplit2 <= 0) {
        toast.error('Ingresa ambos montos para el pago mixto')
        return
      }
      if (Math.round(splitTotal) !== Math.round(total)) {
        toast.error(`La suma de los dos pagos (${money(splitTotal)}) debe ser igual al total (${money(total)})`)
        return
      }
      if (paymentMethod === paymentMethod2) {
        toast.error('Selecciona dos medios de pago diferentes')
        return
      }
      if (hasCashInSplit && cashReceivedAmount < cashAmountInSplit) {
        toast.error('El efectivo recibido es menor a la porción requerida en efectivo')
        return
      }

      createSaleMutation.mutate({
        customerId: selectedCustomerId ?? undefined,
        customerName: !selectedCustomerId ? customerName.trim() || undefined : undefined,
        paymentMethod,
        paymentMethod2,
        amountPaid1: parsedSplit1,
        amountPaid2: parsedSplit2,
        items: cart.map((item) => ({
          productId: item.productId,
          customName: item.name,
          quantity: item.quantity,
          unitPrice: item.price,
          unitFactor: item.unitFactor,
          unitLabel: item.unitLabel,
          productUnitId: item.productUnitId ?? undefined,
        })),
        tax,
        discount,
      })
      return
    }

    if (paymentMethod === 'CASH' && singlePaidAmount < total) {
      toast.error('Monto insuficiente')
      return
    }

    createSaleMutation.mutate({
      customerId: selectedCustomerId ?? undefined,
      customerName: !selectedCustomerId ? customerName.trim() || undefined : undefined,
      paymentMethod,
      items: cart.map((item) => ({
        productId: item.productId,
        customName: item.name,
        quantity: item.quantity,
        unitPrice: item.price,
        unitFactor: item.unitFactor,
        unitLabel: item.unitLabel,
        productUnitId: item.productUnitId ?? undefined,
      })),
      tax,
      discount,
    })
  }

  useEffect(() => {
    const handleKeyPress = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      }
      if (e.key === 'F9') {
        e.preventDefault()
        focusPayment()
      }
      if (e.key === 'F8') {
        e.preventDefault()
        clearCart()
      }
      if (e.key === 'F6') {
        e.preventDefault()
        handleAddNewTab()
      }
      if (e.key === 'F7') {
        e.preventDefault()
        setTabsState((prev) => {
          if (prev.tabs.length <= 1) return prev
          const currentIndex = prev.tabs.findIndex((t) => t.id === prev.activeTabId)
          const nextIndex = (currentIndex + 1) % prev.tabs.length
          return { ...prev, activeTabId: prev.tabs[nextIndex].id }
        })
        setTimeout(() => searchInputRef.current?.focus(), 50)
      }
      if (e.key === 'Escape') {
        setShowReceipt(false)
        setShowMobileMenu(false)
      }
    }
    window.addEventListener('keydown', handleKeyPress)
    return () => window.removeEventListener('keydown', handleKeyPress)
  }, [cart, total, tabs, activeTabId])

  // Cerrar menú móvil al hacer clic fuera
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setShowMobileMenu(false)
      }
    }
    if (showMobileMenu) {
      document.addEventListener('mousedown', handleClickOutside)
    }
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [showMobileMenu])

  const reprintLast = () => {
    if (!lastSale) {
      toast.error('No hay ticket anterior')
      return
    }
    setCompletedSale(lastSale)
    setShowReceipt(true)
  }

  const QUICK_CASH_VALUES = [20000, 50000, 100000] as const

  return (
    <>
      <div className="flex h-full flex-col gap-3 overflow-y-auto lg:overflow-hidden bg-slate-100/80 p-2.5 sm:p-3.5 text-slate-900 dark:bg-[#080c14] dark:text-white">
        {/* ===== Barra superior con pestañas multi-ticket ===== */}
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl border border-slate-200/80 bg-white px-3 py-2 shadow-xs dark:border-white/[0.08] dark:bg-[#101726]">
          {/* Pestañas de tickets */}
          <div className="flex flex-1 items-center gap-2 overflow-x-auto py-0.5 min-w-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTabId
              const itemCount = tab.cart.reduce((acc, it) => acc + it.quantity, 0)
              const tabTotal = tab.cart.reduce((acc, it) => acc + it.price * it.quantity, 0)

              return (
                <div
                  key={tab.id}
                  onClick={() => handleSelectTab(tab.id)}
                  role="button"
                  tabIndex={0}
                  className={`group relative flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3.5 py-1.5 text-xs transition select-none ${
                    isActive
                      ? 'bg-[#2b66ff] text-white font-semibold shadow-[0_4px_14px_rgba(43,102,255,0.35)]'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 border border-slate-200/80 dark:bg-white/[0.04] dark:text-slate-300 dark:border-white/[0.07] dark:hover:bg-white/[0.08]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <span>Ticket #{tab.ticketNumber}</span>
                    {itemCount > 0 ? (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300'
                        }`}
                      >
                        {itemCount} · {money(tabTotal)}
                      </span>
                    ) : isActive ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-cyan-300" />
                    ) : null}
                  </span>

                  {/* Botón cerrar pestaña (si hay más de 1) */}
                  {tabs.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => handleCloseTab(tab.id, e)}
                      title="Cerrar este ticket"
                      className={`rounded p-0.5 transition ${
                        isActive
                          ? 'text-white/70 hover:bg-white/20 hover:text-white'
                          : 'text-slate-400 opacity-60 hover:bg-red-100 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-500/20 dark:hover:text-red-400'
                      }`}
                    >
                      ✕
                    </button>
                  )}
                </div>
              )
            })}

            {/* Botón nuevo ticket */}
            <button
              type="button"
              onClick={handleAddNewTab}
              title="Abrir otra venta / nuevo ticket (F6)"
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:border-blue-500 hover:bg-blue-50 hover:text-blue-600 dark:border-white/15 dark:bg-white/[0.03] dark:text-slate-300 dark:hover:border-blue-400/60 dark:hover:bg-blue-500/10 dark:hover:text-blue-300"
            >
              <span className="text-sm font-bold leading-none">+</span>
              <span className="hidden sm:inline">Nuevo ticket</span>
              <kbd className="hidden lg:inline-flex items-center rounded bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/10 dark:text-slate-400">
                F6
              </kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Botones normales: visibles solo en pantallas medianas+ */}
            {hasReservations && (
              <button
                onClick={() => {
                  queryClient.invalidateQueries({ queryKey: ['reservations'] })
                  queryClient.invalidateQueries({ queryKey: ['reservations-pending'] })
                  setShowReservationPicker(true)
                }}
                className="hidden items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300 md:flex"
                title="Cargar una reserva de cancha y liquidar saldo"
              >
                ⚽ Cargar Reserva
              </button>
            )}
            {isAdmin && (
              <button
                type="button"
                onClick={() => togglePriceAuthMutation.mutate(!allowCashierPriceEdit)}
                disabled={togglePriceAuthMutation.isPending}
                className={`hidden items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition border md:flex ${
                  allowCashierPriceEdit
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:border-emerald-500/30 dark:text-emerald-300'
                    : 'bg-amber-50 border-amber-300 text-amber-700 hover:bg-amber-100 dark:bg-amber-500/10 dark:border-amber-500/35 dark:text-amber-300'
                }`}
                title={
                  allowCashierPriceEdit
                    ? 'Autorización activa para cajeros. Clic para quitar autorización y bloquear precios.'
                    : 'Precios bloqueados para cajeros. Clic para dar autorización.'
                }
              >
                <span>{allowCashierPriceEdit ? '🔓' : '🔒'}</span>
                <span>{allowCashierPriceEdit ? 'Precios: Autorizado' : 'Precios: Bloqueado'}</span>
              </button>
            )}
            <button
              onClick={() => setShowDailySales(true)}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-white/[0.07] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08] md:flex"
            >
              📅 Ventas del día
            </button>
            <button
              onClick={clearCart}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-white/[0.07] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08] md:flex"
            >
              🗑️ Limpiar
              <kbd className="rounded bg-slate-200/80 px-1 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-white/10 dark:text-slate-400">
                F8
              </kbd>
            </button>
            <button
              onClick={reprintLast}
              className="hidden items-center gap-1.5 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 dark:border-white/[0.07] dark:bg-white/[0.04] dark:text-slate-200 dark:hover:bg-white/[0.08] md:flex"
            >
              🖨️ Reimprimir
            </button>

            {/* Menú 3 puntos: visible solo en móvil */}
            <div ref={mobileMenuRef} className="relative md:hidden">
              <button
                onClick={() => setShowMobileMenu((v) => !v)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10"
                aria-label="Más opciones"
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5">
                  <circle cx="12" cy="5" r="1.5" />
                  <circle cx="12" cy="12" r="1.5" />
                  <circle cx="12" cy="19" r="1.5" />
                </svg>
              </button>

              {showMobileMenu && (
                <div className="absolute right-0 top-full z-30 mt-1 w-48 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-slate-900">
                  {isAdmin && (
                    <button
                      onClick={() => {
                        togglePriceAuthMutation.mutate(!allowCashierPriceEdit)
                        setShowMobileMenu(false)
                      }}
                      className="flex w-full items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 border-b border-slate-100 dark:border-slate-800"
                    >
                      <span>{allowCashierPriceEdit ? '🔓' : '🔒'}</span>
                      <span>{allowCashierPriceEdit ? 'Quitar autorización precios' : 'Autorizar modificación precios'}</span>
                    </button>
                  )}
                  {hasReservations && (
                    <button
                      onClick={() => {
                        queryClient.invalidateQueries({ queryKey: ['reservations'] })
                        queryClient.invalidateQueries({ queryKey: ['reservations-pending'] })
                        setShowReservationPicker(true)
                        setShowMobileMenu(false)
                      }}
                      className="flex w-full items-center gap-3 px-4 py-3 text-sm font-semibold text-blue-600 transition hover:bg-slate-50 dark:text-blue-400 dark:hover:bg-slate-800"
                    >
                      ⚽ Cargar Reserva
                    </button>
                  )}
                  <button
                    onClick={() => { setShowDailySales(true); setShowMobileMenu(false) }}
                    className="flex w-full items-center gap-3 border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    📅 Ventas del día
                  </button>
                  <button
                    onClick={() => { clearCart(); setShowMobileMenu(false) }}
                    className="flex w-full items-center gap-3 border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    🗑️ Limpiar venta
                  </button>
                  <button
                    onClick={() => { reprintLast(); setShowMobileMenu(false) }}
                    className="flex w-full items-center gap-3 border-t border-slate-100 px-4 py-3 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    🖨️ Reimprimir
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Alerta de caja cerrada */}
        {!cashRegisterQuery.isLoading && !isRegisterOpen && (
          <div className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs sm:text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            <span>⚠️ La caja está cerrada. Debes abrirla antes de poder cobrar.</span>
            <Link
              to="/caja"
              className="shrink-0 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700"
            >
              Abrir caja
            </Link>
          </div>
        )}

        {/* ===== Área Principal Split-Screen (Variante 1 Pro) ===== */}
        <div className="grid flex-1 min-h-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_325px] xl:grid-cols-[minmax(0,1fr)_360px]">
          {/* ─── COLUMNA IZQUIERDA: Buscador + Carrito + Productos Rápidos ─── */}
          <div className="flex min-h-[380px] lg:min-h-0 min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs dark:border-white/[0.08] dark:bg-[#101726]">
            {/* Buscador Hero */}
            <div className="relative shrink-0 border-b border-slate-100 p-3 dark:border-white/[0.06]">
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5 transition focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/20 dark:border-blue-500/40 dark:bg-[#0b1120] dark:focus-within:border-blue-400 dark:focus-within:bg-[#0d1526]">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-4 w-4 shrink-0 text-slate-400"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Buscar por nombre, principio activo o código de barras…"
                  className="flex-1 bg-transparent py-1 text-sm sm:text-base text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white dark:placeholder:text-slate-500"
                  autoComplete="off"
                />
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  title="Escanear con cámara"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-500/15 dark:hover:text-blue-300"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 3.75 9.375v-4.5ZM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 0 1-1.125-1.125v-4.5ZM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 13.5 9.375v-4.5Z" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 14.625h1.5v1.5h-1.5v-1.5ZM18 14.625h2.25v2.25H18v-2.25ZM13.5 18.75h2.25v1.5h-2.25v-1.5ZM18 18.75h2.25v1.5H18v-1.5Z" />
                  </svg>
                </button>
                <div className="hidden items-center gap-1 sm:flex">
                  <kbd className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                    F2
                  </kbd>
                  <kbd className="rounded-md bg-slate-200/80 px-1.5 py-0.5 font-mono text-[10px] font-medium text-slate-500 dark:bg-white/10 dark:text-slate-400">
                    Enter
                  </kbd>
                </div>
              </div>

              {/* Resultados de autocompletado */}
              {searchQuery && filteredProducts.length > 0 && (
                <div className="absolute left-3 right-3 top-full z-30 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#131c2e]">
                  {filteredProducts.map((product) => {
                    const isOutOfStock = product.stock <= 0
                    return (
                      <button
                        key={product.id}
                        onClick={() => addProductToCart(product)}
                        className={`flex w-full items-center justify-between gap-4 border-b border-slate-100 px-4 py-2.5 text-left transition last:border-0 hover:bg-slate-50 dark:border-white/[0.06] dark:hover:bg-white/[0.05] ${
                          isOutOfStock ? 'opacity-65 bg-slate-50/40 dark:bg-slate-900/30' : ''
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-[11px] font-mono text-slate-400">{product.sku}</p>
                          <p className="truncate text-sm font-medium text-slate-900 dark:text-white flex items-center gap-1.5">
                            {product.name}
                            {isOutOfStock && (
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                                Agotado
                              </span>
                            )}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-4">
                          <span
                            className={`text-xs ${
                              isOutOfStock
                                ? 'font-semibold text-rose-500'
                                : product.stock <= product.minStock
                                ? 'font-semibold text-amber-500'
                                : 'text-slate-400'
                            }`}
                          >
                            {isOutOfStock ? 'Sin stock (0)' : `Stock: ${product.stock}`}
                          </span>
                          {product.units.length > 0 ? (
                            <span className="rounded-lg bg-blue-50 px-2 py-1 text-xs font-medium text-blue-600 dark:bg-blue-500/15 dark:text-blue-300">
                              {product.units.length + 1} presentaciones
                            </span>
                          ) : (
                            <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-white">
                              {money(product.price)}
                            </span>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {searchQuery && filteredProducts.length === 0 && (
                <div className="absolute left-3 right-3 top-full z-30 mt-1.5 rounded-xl border border-slate-200 bg-white p-3 text-center text-sm text-slate-400 shadow-xl dark:border-slate-700 dark:bg-[#131c2e]">
                  Sin resultados para “{searchQuery}”
                </div>
              )}
            </div>

            {/* Tabla del Carrito */}
            <div className="flex-1 min-h-0 overflow-y-auto">
              {cart.length === 0 ? (
                <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-2.5 px-4 text-center text-slate-400">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-2xl dark:bg-white/[0.04]">
                    🧾
                  </div>
                  <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    Escanea o busca un producto para iniciar la venta
                  </p>
                  <p className="text-xs text-slate-400 dark:text-slate-500">
                    Presiona <kbd className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-[10px] dark:bg-white/10">F2</kbd> para buscar o elige un producto rápido abajo
                  </p>
                  {isLoading && <p className="text-xs text-blue-500">Cargando catálogo…</p>}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full table-fixed text-xs sm:text-sm">
                    <thead className="sticky top-0 z-10 border-b border-slate-100 bg-slate-50/90 text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 backdrop-blur-xs dark:border-white/[0.06] dark:bg-[#131b2c]/95 dark:text-slate-400">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Producto</th>
                        <th className="w-[88px] xl:w-[106px] px-1.5 py-2.5 text-left">Presentación</th>
                        <th className="w-[92px] xl:w-[104px] px-1.5 py-2.5 text-center">Cant.</th>
                        <th className="w-[88px] xl:w-[102px] px-1.5 py-2.5 text-right">Precio Unit.</th>
                        <th className="w-[78px] xl:w-[92px] px-2 py-2.5 text-right">Subtotal</th>
                        <th className="w-[36px] px-1 py-2.5" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                      {cart.map((item, index) => {
                        const catalogProduct = products.find((p) => p.id === item.productId)
                        const hasMultiplePresentations = Boolean(catalogProduct && catalogProduct.units.length > 0)

                        return (
                          <tr
                            key={`${item.productId}-${item.unitFactor}`}
                            className="group transition hover:bg-slate-50/80 dark:hover:bg-white/[0.03]"
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="hidden xl:flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
                                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-3.5 w-3.5">
                                    <path d="m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7Z" />
                                    <path d="m8.5 8.5 7 7" />
                                  </svg>
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-xs sm:text-[13px] font-semibold text-slate-900 dark:text-white" title={item.name}>
                                    {item.name}
                                  </p>
                                  <p className="truncate text-[10px] sm:text-[11px] text-slate-400 dark:text-slate-500">
                                    {item.sku} · Stock: {item.stock}
                                  </p>
                                </div>
                              </div>
                            </td>

                            <td className="px-1.5 py-2.5">
                              {hasMultiplePresentations && catalogProduct ? (
                                <button
                                  type="button"
                                  onClick={() => setPresentationPicker(catalogProduct)}
                                  title="Cambiar presentación"
                                  className="inline-flex max-w-full items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 transition hover:border-blue-400 hover:text-blue-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-200 dark:hover:border-blue-400/50"
                                >
                                  <span className="truncate">{item.unitLabel}</span>
                                  <span className="shrink-0 text-[10px] opacity-60">▾</span>
                                </button>
                              ) : (
                                <span className="inline-flex max-w-full items-center truncate rounded-lg border border-slate-200/80 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600 dark:border-white/10 dark:bg-white/[0.04] dark:text-slate-300" title={item.unitLabel}>
                                  <span className="truncate">{item.unitLabel}</span>
                                </span>
                              )}
                            </td>

                            <td className="px-1.5 py-2.5 text-center">
                              <div className="mx-auto inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-white/10 dark:bg-[#0b1120]">
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(index, item.quantity - 1)}
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                                >
                                  −
                                </button>
                                <input
                                  type="number"
                                  value={item.quantity}
                                  onChange={(e) => updateQuantity(index, parseInt(e.target.value) || 1)}
                                  className="w-8 bg-transparent py-0.5 text-center text-xs font-semibold tabular-nums text-slate-900 focus:outline-none dark:text-white"
                                  min={1}
                                  max={Math.floor(
                                    (item.stock - getReservedBaseQuantity(item.productId, item.unitFactor)) /
                                      item.unitFactor,
                                  )}
                                />
                                <button
                                  type="button"
                                  onClick={() => updateQuantity(index, item.quantity + 1)}
                                  disabled={
                                    getReservedBaseQuantity(item.productId, item.unitFactor) +
                                      (item.quantity + 1) * item.unitFactor >
                                    item.stock
                                  }
                                  className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-white hover:text-slate-900 disabled:opacity-35 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
                                >
                                  +
                                </button>
                              </div>
                            </td>

                            <td className="px-1.5 py-2.5 text-right">
                              <div className="flex flex-col items-end">
                                {canEditPrice ? (
                                  <div className="relative flex w-full items-center justify-end">
                                    <span className="pointer-events-none absolute left-1.5 text-[11px] text-slate-400">$</span>
                                    <input
                                      type="number"
                                      value={item.price === 0 ? '' : item.price}
                                      placeholder="0"
                                      onChange={(e) => {
                                        const val = e.target.value === '' ? 0 : parseFloat(e.target.value)
                                        updatePrice(index, isNaN(val) ? 0 : val)
                                      }}
                                      onFocus={(e) => e.target.select()}
                                      className="w-full max-w-[84px] rounded-lg border border-slate-200 bg-white py-1 pl-4 pr-1.5 text-right text-xs font-semibold tabular-nums text-slate-800 transition hover:border-blue-400 focus:border-blue-500 focus:outline-none dark:border-white/10 dark:bg-[#0b1120] dark:text-slate-100"
                                      title="Editar precio de venta para este ticket (no modifica el catálogo)"
                                    />
                                  </div>
                                ) : (
                                  <div
                                    onClick={() => {
                                      toast('Modificación de precio bloqueada. El administrador debe autorizarla desde su panel con el botón de autorización.', { icon: '🔒' })
                                    }}
                                    className="flex items-center justify-end gap-1 rounded px-1 py-1 text-right text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300 cursor-not-allowed select-none whitespace-nowrap"
                                    title="Precio bloqueado. Requiere autorización del Administrador."
                                  >
                                    <span>{money(item.price)}</span>
                                    <span className="text-[10px] opacity-60">🔒</span>
                                  </div>
                                )}
                                {item.originalPrice !== undefined && item.price !== item.originalPrice && (
                                  <span className="mt-0.5 text-[10px] text-slate-400 line-through" title="Precio original de catálogo">
                                    {money(item.originalPrice)}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="whitespace-nowrap px-2 py-2.5 text-right text-xs sm:text-[13px] font-bold tabular-nums text-slate-900 dark:text-white">
                              {money(item.quantity * item.price)}
                            </td>

                            <td className="px-1 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => removeProduct(index)}
                                title="Quitar producto"
                                className="mx-auto flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition hover:bg-rose-50 hover:text-rose-500 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m2 0v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6h12Z" />
                                </svg>
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Franja de resumen y atajos */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-2 text-[11px] text-slate-500 dark:border-white/[0.06] dark:text-slate-400">
              <span className="font-medium">
                {cart.length} {cart.length === 1 ? 'producto' : 'productos'} · {totalUnits}{' '}
                {totalUnits === 1 ? 'unidad' : 'unidades'}
              </span>
              <div className="hidden items-center gap-2 sm:flex">
                <span><kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-white/10">F2</kbd> Buscar</span>
                <span>·</span>
                <span><kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-white/10">F6</kbd> Nuevo</span>
                <span>·</span>
                <span><kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-white/10">F8</kbd> Limpiar</span>
                <span>·</span>
                <span><kbd className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[10px] dark:bg-white/10">F9</kbd> Cobrar</span>
              </div>
            </div>

            {/* Productos rápidos */}
            {quickProducts.length > 0 && (
              <div className="shrink-0 border-t border-slate-100 bg-slate-50/70 px-4 py-3 dark:border-white/[0.06] dark:bg-[#0c1220]/80">
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Productos rápidos
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {quickProducts.map((product) => (
                    <button
                      key={product.id}
                      type="button"
                      onClick={() => addProductToCart(product)}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 text-left transition hover:border-blue-400 hover:bg-blue-50/50 dark:border-white/[0.07] dark:bg-[#131b2e] dark:hover:border-blue-500/50 dark:hover:bg-blue-500/10"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {product.name}
                        </p>
                        <p className="text-[11px] font-medium tabular-nums text-slate-400 group-hover:text-blue-600 dark:text-slate-400 dark:group-hover:text-blue-300">
                          {money(product.price)}
                        </p>
                      </div>
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-500 transition group-hover:bg-blue-600 group-hover:text-white dark:bg-white/[0.06] dark:text-slate-300">
                        +
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* ─── COLUMNA DERECHA: Panel "Resumen de Cobro" ─── */}
          <div className="flex min-h-0 flex-col gap-3.5 overflow-y-auto rounded-2xl border border-slate-200/80 bg-white p-4 shadow-xs dark:border-white/[0.08] dark:bg-[#101726]">
            {/* Cabecera del panel */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-base">🧾</span>
                <h2 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                  Resumen de Cobro
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isRegisterOpen
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300'
                    : 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${isRegisterOpen ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                {isRegisterOpen ? 'Caja abierta' : 'Caja cerrada'}
              </span>
            </div>

            {/* Cliente */}
            <div className="relative">
              <label className={`mb-1.5 block text-xs font-medium ${paymentMethod === 'PENDING' ? 'text-amber-600 dark:text-amber-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>
                {paymentMethod === 'PENDING' ? '⏳ Deudor (obligatorio) *' : 'Cliente'}
              </label>
              <div
                className={`flex items-center gap-2 rounded-xl border px-3 py-2 transition ${
                  paymentMethod === 'PENDING'
                    ? 'border-amber-400 bg-amber-50/40 dark:border-amber-500/50 dark:bg-amber-500/10'
                    : 'border-slate-200 bg-slate-50/70 focus-within:border-blue-500 focus-within:bg-white dark:border-white/[0.08] dark:bg-[#0b1120] dark:focus-within:border-blue-400 dark:focus-within:bg-[#0d1526]'
                }`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4 shrink-0 text-slate-400">
                  <circle cx="12" cy="8" r="3.5" />
                  <path d="M4.5 20a7.5 7.5 0 0 1 15 0" />
                </svg>
                <input
                  ref={customerNameRef}
                  type="text"
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value)
                    setSelectedCustomerId(null)
                    setShowCustomerSuggestions(true)
                  }}
                  onFocus={() => setShowCustomerSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowCustomerSuggestions(false), 120)}
                  onKeyDown={(e) => e.key === 'Enter' && !showCustomerSuggestions && focusPayment()}
                  placeholder={paymentMethod === 'PENDING' ? 'Nombre del deudor…' : 'Buscar o seleccionar cliente (opcional)'}
                  className="flex-1 bg-transparent text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {selectedCustomerId && (
                  <span className="shrink-0 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                    Registrado
                  </span>
                )}
                {customerName && (
                  <button
                    type="button"
                    onClick={() => {
                      setCustomerName('')
                      setSelectedCustomerId(null)
                    }}
                    className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    tabIndex={-1}
                  >
                    ✕
                  </button>
                )}
              </div>

              {showCustomerSuggestions && filteredCustomers.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-700 dark:bg-[#131c2e]">
                  {filteredCustomers.map((customer) => (
                    <button
                      key={customer.id}
                      type="button"
                      onClick={() => {
                        setCustomerName(customer.fullName)
                        setSelectedCustomerId(customer.id)
                        setShowCustomerSuggestions(false)
                      }}
                      className="flex w-full items-center justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left text-xs transition last:border-0 hover:bg-slate-50 dark:border-white/[0.06] dark:hover:bg-white/[0.05]"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-white">{customer.fullName}</p>
                        <p className="text-[11px] text-slate-400">
                          {customer.code}
                          {customer.document ? ` · ${customer.document}` : ''}
                        </p>
                      </div>
                      {customer.phone && (
                        <span className="shrink-0 text-[11px] text-slate-400">{customer.phone}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Método de pago */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isSplitPayment ? 'Pago mixto (2 medios)' : 'Método de pago'}
                </span>
                {!isSplitPayment && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('OTHER')}
                    className={`text-[11px] font-medium transition ${
                      paymentMethod === 'OTHER'
                        ? 'text-blue-600 dark:text-blue-400 font-semibold'
                        : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300'
                    }`}
                  >
                    Otro método
                  </button>
                )}
              </div>

              {!isSplitPayment && (
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { key: 'CASH', label: 'Efectivo', icon: '💵' },
                      { key: 'CARD', label: 'Tarjeta', icon: '💳' },
                      { key: 'TRANSFER', label: 'Transferencia', icon: '⇄' },
                      { key: 'PENDING', label: 'Fiado', icon: '⏳' },
                    ] as const
                  ).map((m) => {
                    const active = paymentMethod === m.key
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => setPaymentMethod(m.key)}
                        className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition ${
                          active
                            ? m.key === 'PENDING'
                              ? 'border-amber-500 bg-amber-500 text-white shadow-[0_4px_14px_rgba(245,158,11,0.3)]'
                              : 'border-[#2b66ff] bg-[#2b66ff] text-white shadow-[0_4px_14px_rgba(43,102,255,0.35)]'
                            : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0b1120] dark:text-slate-200 dark:hover:border-white/20 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <span>{m.icon}</span>
                        <span>{m.label}</span>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Toggle 2 medios de pago */}
              <button
                type="button"
                onClick={() => {
                  const next = !isSplitPayment
                  setIsSplitPayment(next)
                  if (next) {
                    setPaymentMethod('TRANSFER')
                    setPaymentMethod2('CASH')
                    setSplitAmount1('')
                    setSplitAmount2('')
                    setCashReceived('')
                  } else {
                    setPaymentMethod('CASH')
                  }
                }}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  isSplitPayment
                    ? 'border-blue-400 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'border-slate-200 bg-slate-50/60 text-slate-600 hover:border-slate-300 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0b1120] dark:text-slate-300 dark:hover:bg-white/[0.05]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <span>{isSplitPayment ? '↺' : '💳'}</span>
                  <span>{isSplitPayment ? 'Volver a pago único' : '2 medios de pago'}</span>
                </span>
                <span className="opacity-60">›</span>
              </button>
            </div>

            {/* Billetes rápidos (solo en pago único en efectivo) */}
            {!isSplitPayment && paymentMethod === 'CASH' && (
              <div className="grid grid-cols-4 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaymentAmount(total > 0 ? String(total) : '')}
                  className={`rounded-xl border px-2 py-1.5 text-[11px] font-semibold transition ${
                    paymentAmount === '' || Number(paymentAmount) === total
                      ? 'border-blue-500/60 bg-blue-50 text-blue-700 dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-300'
                      : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0b1120] dark:text-slate-300 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  Exacto
                </button>
                {QUICK_CASH_VALUES.map((val) => {
                  const isSelected = Number(paymentAmount) === val && paymentAmount !== ''
                  return (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setPaymentAmount(String(val))}
                      className={`rounded-xl border px-1.5 py-1.5 text-[11px] font-semibold tabular-nums transition ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-500/20 dark:text-blue-200'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-white/[0.08] dark:bg-[#0b1120] dark:text-slate-300 dark:hover:bg-white/[0.06]'
                      }`}
                    >
                      ${(val / 1000).toFixed(0)}.000
                    </button>
                  )
                })}
              </div>
            )}

            {/* Pago Mixto vs Bloque Total/Pagó con/Cambio */}
            {isSplitPayment ? (
              <div className="space-y-2.5 rounded-xl border border-blue-200/80 bg-blue-50/40 p-3 dark:border-blue-500/25 dark:bg-[#0a101d]">
                <div className="grid grid-cols-1 gap-2">
                  {/* Medio 1 */}
                  <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-white/10 dark:bg-[#131b2e]">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Medio 1</span>
                      <select
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-800 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                          <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-400">$</span>
                      <input
                        type="number"
                        value={splitAmount1}
                        onChange={(e) => {
                          const val = e.target.value
                          setSplitAmount1(val)
                          const n = parseFloat(val) || 0
                          if (n <= total && total > 0) {
                            setSplitAmount2(String(Math.max(0, total - n)))
                          }
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && handleConfirmPayment()}
                        placeholder="Monto 1"
                        className="w-full bg-transparent text-base font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white"
                      />
                    </div>
                  </div>

                  {/* Medio 2 */}
                  <div className="rounded-lg border border-slate-200 bg-white p-2 dark:border-white/10 dark:bg-[#131b2e]">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Medio 2</span>
                      <select
                        value={paymentMethod2}
                        onChange={(e) => setPaymentMethod2(e.target.value as PaymentMethod)}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-800 focus:outline-none dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                      >
                        {(Object.keys(PAYMENT_METHOD_LABELS) as PaymentMethod[]).map((m) => (
                          <option key={m} value={m}>{PAYMENT_METHOD_LABELS[m]}</option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-semibold text-slate-400">$</span>
                      <input
                        type="number"
                        value={splitAmount2}
                        onChange={(e) => setSplitAmount2(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleConfirmPayment()}
                        placeholder="Monto 2"
                        className="w-full bg-transparent text-base font-bold tabular-nums text-slate-900 focus:outline-none dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Total venta</span>
                  <span className="text-base font-bold tabular-nums text-slate-900 dark:text-white">{money(total)}</span>
                </div>

                {hasCashInSplit ? (
                  <div className="space-y-2 border-t border-slate-200/70 pt-2 dark:border-white/10">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs text-slate-500 dark:text-slate-400">Efectivo recibido</label>
                      <input
                        type="number"
                        value={cashReceived}
                        onChange={(e) => setCashReceived(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleConfirmPayment()}
                        placeholder={String(cashAmountInSplit)}
                        className="w-28 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-right text-sm font-bold tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/10 dark:bg-[#131b2e] dark:text-white"
                      />
                    </div>
                    <div
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs font-bold ${
                        change < 0
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      <span>Cambio (efectivo)</span>
                      <span className="tabular-nums">{money(change < 0 ? change : Math.max(change, 0))}</span>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between border-t border-slate-200/70 pt-2 text-xs dark:border-white/10">
                    <span className="text-slate-500 dark:text-slate-400">Suma de pagos</span>
                    <span
                      className={`font-bold tabular-nums ${
                        Math.round(splitTotal) === Math.round(total) && splitTotal > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {money(splitTotal)}{' '}
                      {Math.round(splitTotal) !== Math.round(total) && `(Faltan ${money(total - splitTotal)})`}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              /* Tarjeta destacada Total / Pagó con / Cambio */
              <div className="space-y-2.5 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 dark:border-white/[0.07] dark:bg-[#0a101d]">
                <div className="flex items-center justify-between text-[11px] text-slate-400 dark:text-slate-500">
                  <span>Subtotal {money(subtotal)}</span>
                  <span>Descuento {money(discount)}</span>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-semibold text-slate-600 dark:text-slate-300">Total</span>
                  <span className="text-2xl font-extrabold tracking-tight tabular-nums text-slate-900 dark:text-white">
                    {money(total)}
                  </span>
                </div>

                {paymentMethod === 'CASH' && (
                  <>
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <label className="text-xs font-medium text-slate-500 dark:text-slate-400">Pagó con</label>
                      <div className="relative flex items-center">
                        <span className="pointer-events-none absolute left-2.5 text-xs font-semibold text-slate-400">$</span>
                        <input
                          ref={paymentInputRef}
                          type="number"
                          value={paymentAmount}
                          onChange={(e) => setPaymentAmount(e.target.value)}
                          onKeyDown={(e) => e.key === 'Enter' && handleConfirmPayment()}
                          placeholder={total > 0 ? String(total) : '0'}
                          className="w-32 rounded-lg border border-slate-200 bg-white py-1.5 pl-6 pr-2.5 text-right text-sm font-bold tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none dark:border-white/10 dark:bg-[#131b2e] dark:text-white"
                        />
                      </div>
                    </div>

                    <div
                      className={`flex items-center justify-between rounded-lg px-3 py-2 text-xs font-bold ${
                        change < 0
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      <span>Cambio</span>
                      <span className="text-sm tabular-nums">
                        {money(change < 0 ? change : Math.max(change, 0))}
                      </span>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Footer del panel: Switches opcionales + Botón Cobrar F9 */}
            <div className="mt-auto space-y-2.5 pt-1">
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-xs text-slate-600 select-none dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-300">
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={emitElectronicInvoice}
                    onClick={() => setEmitElectronicInvoice((v) => !v)}
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                      emitElectronicInvoice ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                        emitElectronicInvoice ? 'translate-x-[18px]' : 'translate-x-1'
                      }`}
                    />
                  </button>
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

              <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400 select-none">
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoPrintEnabled}
                  onClick={() => setAutoPrintEnabled((v) => !v)}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
                    autoPrintEnabled ? 'bg-[#2b66ff]' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition ${
                      autoPrintEnabled ? 'translate-x-[18px]' : 'translate-x-1'
                    }`}
                  />
                </button>
                <span>Imprimir automáticamente al cobrar</span>
              </label>

              <button
                type="button"
                onClick={handleConfirmPayment}
                disabled={!isRegisterOpen || cart.length === 0 || createSaleMutation.isPending || user?.isTrialExpired}
                className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-[#2b66ff] to-[#4f46e5] px-6 text-base font-bold text-white shadow-[0_8px_24px_rgba(43,102,255,0.35)] transition hover:from-[#2457e6] hover:to-[#4338ca] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
              >
                <span>{createSaleMutation.isPending ? 'Procesando…' : 'Cobrar'}</span>
                <kbd className="rounded-md bg-white/20 px-1.5 py-0.5 font-mono text-xs font-semibold text-white">
                  F9
                </kbd>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ===== Modal de ventas del día ===== */}
      {showDailySales && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-sm">
          <div className="flex h-[92vh] sm:h-[88vh] w-full max-w-3xl flex-col rounded-2xl bg-white p-4 sm:p-6 shadow-2xl dark:bg-slate-900 overflow-hidden">
            <div className="mb-3 sm:mb-4 flex shrink-0 items-center justify-between">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">Ventas del día</h2>
              <button
                onClick={() => setShowDailySales(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                ✕
              </button>
            </div>

            {dailySalesQuery.isLoading || registerHistoryQuery.isLoading ? (
              <div className="flex-1 py-10 text-center text-sm text-slate-400">Cargando ventas…</div>
            ) : (
              (() => {
                const currentRegister = cashRegisterQuery.data
                // Último turno cerrado hoy (si existe), para usar como respaldo cuando la caja está cerrada.
                const lastClosedToday = (registerHistoryQuery.data ?? [])
                  .filter((r) => r.status === 'CLOSED' && r.closedAt && isSameDay(r.closedAt))
                  .sort((a, b) => new Date(b.closedAt!).getTime() - new Date(a.closedAt!).getTime())[0]

                // Alcance del resumen: SIEMPRE un turno específico, nunca el día completo mezclado.
                // 1) Si hay caja abierta: ventas desde que se abrió ese turno.
                // 2) Si no hay caja abierta: ventas del último turno cerrado hoy (desde su apertura hasta su cierre).
                // 3) Si no hay ningún turno hoy: no hay ventas que mostrar.
                const scopeStart = currentRegister?.openedAt ?? lastClosedToday?.openedAt ?? null
                const scopeEnd = currentRegister ? null : lastClosedToday?.closedAt ?? null

                const scopedSales = scopeStart
                  ? (dailySalesQuery.data ?? []).filter((sale) => {
                      const createdAt = new Date(sale.created_at).getTime()
                      if (createdAt < new Date(scopeStart).getTime()) return false
                      if (scopeEnd && createdAt > new Date(scopeEnd).getTime()) return false
                      return true
                    })
                  : []

                const scopedSalesTotal = scopedSales.reduce((sum, sale) => sum + Number(sale.total || 0), 0)
                const totalToday = scopedSalesTotal
                const itemsToday = scopedSales.reduce(
                  (sum, sale) => sum + (sale.sale_items || []).reduce((iSum, item) => iSum + item.unit_quantity, 0),
                  0,
                )

                // Desglose por método de pago calculado de forma consistente con las ventas del turno
                const byMethod: Record<string, number> = { CASH: 0, CARD: 0, TRANSFER: 0, PENDING: 0, OTHER: 0 }
                for (const sale of scopedSales) {
                  const saleTotal = Number(sale.total || 0)
                  if (sale.payment_method_2) {
                    const pm1 = sale.payment_method || 'CASH'
                    const pm2 = sale.payment_method_2 || 'TRANSFER'
                    let amt1 = sale.amount_paid_1 != null ? Number(sale.amount_paid_1) : null
                    let amt2 = sale.amount_paid_2 != null ? Number(sale.amount_paid_2) : null

                    if ((amt1 === null || isNaN(amt1)) && (amt2 === null || isNaN(amt2))) {
                      amt1 = saleTotal
                      amt2 = 0
                    } else if (amt1 === null || isNaN(amt1)) {
                      amt1 = Math.max(0, saleTotal - (amt2 || 0))
                    } else if (amt2 === null || isNaN(amt2)) {
                      amt2 = Math.max(0, saleTotal - (amt1 || 0))
                    } else {
                      const sum = amt1 + amt2
                      if (sum === 0 && saleTotal > 0) {
                        amt1 = saleTotal
                        amt2 = 0
                      } else if (sum > 0 && Math.abs(sum - saleTotal) > 0.01) {
                        const ratio1 = amt1 / sum
                        amt1 = Math.round(saleTotal * ratio1 * 100) / 100
                        amt2 = Math.round((saleTotal - amt1) * 100) / 100
                      }
                    }

                    if (byMethod[pm1] !== undefined) byMethod[pm1] += (amt1 || 0)
                    else byMethod.OTHER += (amt1 || 0)

                    if (byMethod[pm2] !== undefined) byMethod[pm2] += (amt2 || 0)
                    else byMethod.OTHER += (amt2 || 0)
                  } else {
                    const pm = sale.payment_method || 'CASH'
                    if (byMethod[pm] !== undefined) byMethod[pm] += saleTotal
                    else byMethod.OTHER += saleTotal
                  }
                }

                // Redondear métodos
                for (const k of Object.keys(byMethod)) {
                  byMethod[k] = Math.round((byMethod[k] || 0) * 100) / 100
                }

                // Agrupar por producto + presentación vendida
                const productSummaryMap = new Map<string, ProductSalesSummary>()
                for (const sale of scopedSales) {
                  for (const item of sale.sale_items) {
                    const key = `${item.product_id}-${item.unit_label}`
                    const existing = productSummaryMap.get(key)
                    if (existing) {
                      existing.quantity += item.unit_quantity
                      existing.total += item.line_total
                    } else {
                      productSummaryMap.set(key, {
                        productName: item.products.name,
                        unitLabel: item.unit_label,
                        quantity: item.unit_quantity,
                        total: item.line_total,
                      })
                    }
                  }
                }
                const productSummary = Array.from(productSummaryMap.values()).sort(
                  (a, b) => b.total - a.total,
                )

                return (
                  <div className="flex min-h-0 flex-1 flex-col overflow-y-auto pr-1">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-slate-800">
                      <p className="text-xs text-slate-400">
                        {currentRegister
                          ? `Turno actual desde las ${formatTime(currentRegister.openedAt)}`
                          : lastClosedToday
                            ? `Último turno (${formatTime(lastClosedToday.openedAt)} – ${formatTime(lastClosedToday.closedAt!)})`
                            : 'Sin turno hoy'}
                      </p>

                      {/* 2 Botones para alternar vistas */}
                      <div className="flex rounded-lg bg-slate-100 p-0.5 dark:bg-slate-800">
                        <button
                          type="button"
                          onClick={() => setDailySalesTab('PAYMENTS')}
                          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            dailySalesTab === 'PAYMENTS'
                              ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-blue-400'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          💳 Ingresos por método
                        </button>
                        <button
                          type="button"
                          onClick={() => setDailySalesTab('PRODUCTS')}
                          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                            dailySalesTab === 'PRODUCTS'
                              ? 'bg-white text-blue-600 shadow-sm dark:bg-slate-700 dark:text-blue-400'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                          }`}
                        >
                          📦 Productos y facturas
                        </button>
                      </div>
                    </div>

                    {/* Resumen principal */}
                    <div className="mb-4 grid grid-cols-3 gap-2 sm:gap-3">
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 sm:p-3 text-center dark:border-slate-800 dark:bg-slate-800/60">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Ventas</p>
                        <p className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white">{scopedSales.length}</p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 sm:p-3 text-center dark:border-slate-800 dark:bg-slate-800/60">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Unidades</p>
                        <p className="mt-0.5 text-base sm:text-lg font-bold text-slate-900 dark:text-white">{itemsToday}</p>
                      </div>
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 sm:p-3 text-center dark:border-slate-800 dark:bg-slate-800/60">
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Total neto</p>
                        <p className="mt-0.5 text-base sm:text-lg font-bold text-blue-600 dark:text-blue-400">{money(totalToday)}</p>
                      </div>
                    </div>

                    {dailySalesTab === 'PAYMENTS' ? (
                      /* VISTA 1: INGRESOS POR CADA MÉTODO DE PAGO */
                      <div className="space-y-4">
                        <div>
                          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Ingresos por cada método de pago
                          </h3>
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {([
                              ['CASH', '💵', 'Efectivo', 'emerald'],
                              ['TRANSFER', '🏦', 'Transferencia', 'purple'],
                              ['CARD', '💳', 'Tarjeta', 'blue'],
                              ['PENDING', '⏳', 'Pendiente (Fiado)', 'amber'],
                              ['OTHER', '🔄', 'Otro', 'slate'],
                            ] as const).map(([key, icon, label]) => {
                              const val = byMethod[key] || 0
                              const isSelected = dailySalesPaymentFilter === key
                              return (
                                <button
                                  type="button"
                                  key={key}
                                  onClick={() => setDailySalesPaymentFilter((prev) => (prev === key ? 'ALL' : key))}
                                  className={`rounded-xl border p-3 text-left transition ${
                                    isSelected
                                      ? 'border-blue-500 bg-blue-50/50 ring-2 ring-blue-400/30 dark:border-blue-500 dark:bg-blue-950/40'
                                      : key === 'PENDING' && val > 0
                                      ? 'border-amber-200 bg-amber-50/50 hover:border-amber-300 dark:border-amber-800 dark:bg-amber-900/10'
                                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/80 dark:hover:border-slate-600'
                                  }`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="text-xs text-slate-500 dark:text-slate-400">{icon} {label}</span>
                                    {totalToday > 0 && val > 0 && (
                                      <span className="text-[10px] font-medium text-slate-400">
                                        {Math.round((val / totalToday) * 100)}%
                                      </span>
                                    )}
                                  </div>
                                  <p className={`mt-1 text-base font-bold ${
                                    key === 'PENDING' && val > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'
                                  }`}>{money(val)}</p>
                                </button>
                              )
                            })}
                          </div>
                        </div>

                        {/* Lista de facturas filtradas por método */}
                        <div>
                          <div className="mb-2 flex items-center justify-between">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                              {dailySalesPaymentFilter === 'ALL'
                                ? 'Facturas del turno'
                                : `Facturas pagadas con ${PAYMENT_METHOD_LABELS[dailySalesPaymentFilter as PaymentMethod] || dailySalesPaymentFilter}`}
                            </h3>
                            {dailySalesPaymentFilter !== 'ALL' && (
                              <button
                                onClick={() => setDailySalesPaymentFilter('ALL')}
                                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
                              >
                                Ver todos los métodos
                              </button>
                            )}
                          </div>

                          <div className="max-h-60 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800">
                            {(() => {
                              const filtered = scopedSales.filter((sale) => {
                                if (dailySalesPaymentFilter === 'ALL') return true
                                return sale.payment_method === dailySalesPaymentFilter || sale.payment_method_2 === dailySalesPaymentFilter
                              })

                              if (filtered.length === 0) {
                                return (
                                  <div className="py-6 text-center text-xs text-slate-400">
                                    No hay ventas con este método de pago.
                                  </div>
                                )
                              }

                              return (
                                <table className="w-full text-xs">
                                  <thead className="sticky top-0 bg-slate-50 uppercase text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                    <tr>
                                      <th className="px-3 py-2 text-left font-medium">Factura</th>
                                      <th className="px-3 py-2 text-left font-medium">Hora</th>
                                      <th className="px-3 py-2 text-left font-medium">Cliente / Deudor</th>
                                      <th className="px-3 py-2 text-left font-medium">Método</th>
                                      <th className="px-3 py-2 text-right font-medium">Total</th>
                                      <th className="px-3 py-2 text-center" />
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {filtered
                                      .slice()
                                      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                                      .map((sale) => (
                                        <tr key={sale.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                                          <td className="px-3 py-2 font-mono font-medium text-slate-700 dark:text-slate-300">
                                            #{sale.id.substring(0, 8).toUpperCase()}
                                          </td>
                                          <td className="px-3 py-2 text-slate-400">{formatTime(sale.created_at)}</td>
                                          <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                                            {sale.customers?.full_name || sale.notes?.replace('Cliente: ', '') || 'Venta de mostrador'}
                                          </td>
                                          <td className="px-3 py-2 text-slate-600 dark:text-slate-300">
                                            {sale.payment_method_2 ? (
                                              <span className="font-medium">
                                                {PAYMENT_METHOD_LABELS[sale.payment_method]} + {PAYMENT_METHOD_LABELS[sale.payment_method_2]}
                                              </span>
                                            ) : sale.payment_method === 'PENDING' ? (
                                              <span className="rounded bg-amber-100 px-1.5 py-0.5 font-bold text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
                                                FIADO
                                              </span>
                                            ) : (
                                              PAYMENT_METHOD_LABELS[sale.payment_method] || sale.payment_method
                                            )}
                                          </td>
                                          <td className="px-3 py-2 text-right font-bold text-slate-900 dark:text-white">
                                            {money(sale.total)}
                                          </td>
                                          <td className="px-3 py-2 text-center">
                                            <button
                                              onClick={() => setViewingSale(sale)}
                                              className="text-xs font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400"
                                            >
                                              Ver
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                  </tbody>
                                </table>
                              )
                            })()}
                          </div>
                        </div>
                      </div>
                    ) : (
                      /* VISTA 2: PRODUCTOS VENDIDOS Y FACTURAS */
                      <div className="space-y-4">
                        <div>
                          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Productos vendidos
                          </h3>
                          <div className="max-h-48 overflow-y-auto overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                            {productSummary.length === 0 ? (
                              <div className="py-6 text-center text-xs text-slate-400">
                                Aún no se ha vendido ningún producto.
                              </div>
                            ) : (
                              <table className="w-full min-w-[320px] text-xs">
                                <thead className="sticky top-0 bg-slate-50 uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                  <tr>
                                    <th className="px-3 py-2 text-left font-medium">Producto</th>
                                    <th className="px-3 py-2 text-center font-medium">Cant.</th>
                                    <th className="px-3 py-2 text-right font-medium">Total</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {productSummary.map((item) => (
                                    <tr
                                      key={`${item.productName}-${item.unitLabel}`}
                                      className="border-b border-slate-100 last:border-0 dark:border-slate-800"
                                    >
                                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                                        {item.productName}
                                        {item.unitLabel !== 'Unidad' && (
                                          <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-medium text-blue-600 dark:bg-blue-500/10 dark:text-blue-300">
                                            {item.unitLabel}
                                          </span>
                                        )}
                                      </td>
                                      <td className="px-3 py-2 text-center text-slate-500 dark:text-slate-400">
                                        {item.quantity}
                                      </td>
                                      <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white">
                                        {money(item.total)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </div>

                        <div>
                          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Tickets / Facturas emitidas
                          </h3>
                          <div className="max-h-48 overflow-y-auto overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                            {scopedSales.length === 0 ? (
                              <div className="py-6 text-center text-xs text-slate-400">
                                Aún no hay ventas registradas.
                              </div>
                            ) : (
                              <table className="w-full min-w-[400px] text-xs">
                                <thead className="sticky top-0 bg-slate-50 uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                  <tr>
                                    <th className="px-3 py-2 text-left font-medium">Factura</th>
                                    <th className="px-3 py-2 text-left font-medium">Hora</th>
                                    <th className="px-3 py-2 text-left font-medium">Cliente</th>
                                    <th className="px-3 py-2 text-center font-medium">Ítems</th>
                                    <th className="px-3 py-2 text-right font-medium">Total</th>
                                    <th className="px-3 py-2 text-center font-medium" />
                                  </tr>
                                </thead>
                                <tbody>
                                  {scopedSales
                                    .slice()
                                    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                                    .map((sale) => (
                                      <tr
                                        key={sale.id}
                                        className={`border-b border-slate-100 last:border-0 dark:border-slate-800 ${
                                          sale.payment_method === 'PENDING' ? 'bg-amber-50/60 dark:bg-amber-900/10' : ''
                                        }`}
                                      >
                                        <td className="px-3 py-2 font-mono font-medium text-slate-500 dark:text-slate-400">
                                          #{sale.id.substring(0, 8).toUpperCase()}
                                          {sale.payment_method === 'PENDING' && (
                                            <span className="ml-1 inline-block rounded bg-amber-100 px-1 py-0.5 text-[10px] font-bold text-amber-700 dark:bg-amber-800/40 dark:text-amber-400">FIADO</span>
                                          )}
                                        </td>
                                        <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                                          {formatTime(sale.created_at)}
                                        </td>
                                        <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                                          {sale.customers?.full_name || sale.notes?.replace('Cliente: ', '') || 'Venta de mostrador'}
                                        </td>
                                        <td className="px-3 py-2 text-center text-slate-500 dark:text-slate-400">
                                          {sale.sale_items.reduce((sum, item) => sum + item.unit_quantity, 0)}
                                        </td>
                                        <td className={`px-3 py-2 text-right font-semibold ${
                                          sale.payment_method === 'PENDING' ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'
                                        }`}>
                                          {money(sale.total)}
                                        </td>
                                        <td className="px-3 py-2 text-center">
                                          <button
                                            onClick={() => setViewingSale(sale)}
                                            className="rounded-md px-2 py-1 text-xs font-medium text-blue-600 transition hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10"
                                          >
                                            Ver
                                          </button>
                                        </td>
                                      </tr>
                                    ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()
            )}
          </div>
        </div>
      )}

      {/* ===== Modal de detalle de una venta (factura + productos vendidos) ===== */}
      {viewingSale && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] sm:max-h-[85vh] w-full max-w-lg flex-col rounded-2xl bg-white p-4 sm:p-6 shadow-2xl dark:bg-slate-900 overflow-hidden">
            <div className="mb-1 flex shrink-0 items-center justify-between">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                Factura #{viewingSale.id.substring(0, 8).toUpperCase()}
              </h2>
              <button
                onClick={() => setViewingSale(null)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                ✕
              </button>
            </div>
            <p className="mb-3 text-xs text-slate-400">
              {new Date(viewingSale.created_at).toLocaleString('es-CO', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
              {' · '}
              {viewingSale.customers?.full_name || 'Venta de mostrador'}
            </p>

            <div className="flex-1 overflow-y-auto overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full min-w-[320px] text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 text-left font-medium">Producto</th>
                    <th className="px-3 py-2 text-center font-medium">Cant.</th>
                    <th className="px-3 py-2 text-right font-medium">Precio</th>
                    <th className="px-3 py-2 text-right font-medium">Importe</th>
                  </tr>
                </thead>
                <tbody>
                  {viewingSale.sale_items.map((item) => (
                    <tr key={item.id} className="border-b border-slate-100 last:border-0 dark:border-slate-800">
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300">
                        {item.products.name}
                        {item.unit_label !== 'Unidad' && (
                          <span className="ml-2 rounded bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-600 dark:bg-blue-500/10 dark:text-blue-300">
                            {item.unit_label}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center text-slate-500 dark:text-slate-400">
                        {item.unit_quantity}
                      </td>
                      <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">
                        {money(item.unit_price)}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-white">
                        {money(item.line_total)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm dark:border-slate-800">
              <div className="flex justify-between text-slate-500 dark:text-slate-400">
                <span>Subtotal</span>
                <span>{money(viewingSale.subtotal)}</span>
              </div>
              {viewingSale.discount > 0 && (
                <div className="flex justify-between text-slate-500 dark:text-slate-400">
                  <span>Descuento</span>
                  <span>-{money(viewingSale.discount)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-semibold text-slate-900 dark:text-white">
                <span>Total</span>
                <span>{money(viewingSale.total)}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400 pt-1">
                <span>Medio de pago</span>
                <span>
                  {viewingSale.payment_method_2 ? (
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {PAYMENT_METHOD_LABELS[viewingSale.payment_method]} ({money(viewingSale.amount_paid_1 || 0)}) +{' '}
                      {PAYMENT_METHOD_LABELS[viewingSale.payment_method_2]} ({money(viewingSale.amount_paid_2 || 0)})
                    </span>
                  ) : (
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {PAYMENT_METHOD_LABELS[viewingSale.payment_method] || viewingSale.payment_method}
                    </span>
                  )}
                </span>
              </div>
            </div>

            <button
              onClick={() => setViewingSale(null)}
              className="mt-4 w-full rounded-lg px-4 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 text-center"
            >
              Cerrar
            </button>
          </div>
        </div>
      )}

      {/* ===== Modal de selección de presentación ===== */}
      {presentationPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl bg-white p-4 sm:p-6 shadow-2xl dark:bg-slate-900 max-h-[92vh] overflow-y-auto">
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">{presentationPicker.name}</h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-400">Elige la presentación a vender</p>

            <div className="mt-4 space-y-2">
              {getPresentations(presentationPicker).map((presentation) => (
                <button
                  key={presentation.label}
                  onClick={() => {
                    addToCartWithPresentation(presentationPicker, presentation)
                    setPresentationPicker(null)
                  }}
                  disabled={
                    getReservedBaseQuantity(presentationPicker.id) + presentation.factor >
                    presentationPicker.stock
                  }
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 sm:px-4 sm:py-3 text-left transition hover:border-blue-500 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:hover:bg-blue-500/10"
                >
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white text-sm">{presentation.label}</p>
                    <p className="text-xs text-slate-400">
                      {presentation.factor > 1 ? `${presentation.factor} unidades` : '1 unidad'}
                    </p>
                  </div>
                  <span className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">{money(presentation.price)}</span>
                </button>
              ))}
            </div>

            <button
              onClick={() => setPresentationPicker(null)}
              className="mt-4 w-full rounded-lg px-4 py-2 text-sm font-medium text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 text-center"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* ===== Modal de recibo ===== */}
      {showReceipt && completedSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-2 sm:p-4 backdrop-blur-sm">
          <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-2xl bg-white p-4 sm:p-6 shadow-2xl dark:bg-slate-900 overflow-hidden">
            <div className="mb-3 sm:mb-4 flex shrink-0 items-center justify-between">
              <h2 className="flex items-center gap-2 text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                <span className="flex h-7 w-7 sm:h-8 sm:w-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400 text-sm">
                  ✓
                </span>
                Venta completada
              </h2>
              <button
                onClick={() => {
                  setShowReceipt(false)
                  setCompletedSale(null)
                  searchInputRef.current?.focus()
                }}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-300"
              >
                ✕
              </button>
            </div>

            <div className="mb-4 flex-1 overflow-auto rounded-xl bg-slate-50 p-2.5 sm:p-3 dark:bg-slate-800">
              <Receipt
                ref={receiptRef}
                saleId={completedSale.id}
                date={completedSale.created_at}
                customerName={
                  completedSale.customers?.full_name ||
                  (completedSale.notes ? completedSale.notes.replace('Cliente: ', '') : undefined) ||
                  lastCustomerNameRef.current ||
                  undefined
                }
                config={receiptConfig}
                paymentMethod={completedSale.payment_method}
                paymentMethod2={completedSale.payment_method_2}
                amountPaid1={completedSale.amount_paid_1}
                amountPaid2={completedSale.amount_paid_2}
                items={completedSale.sale_items.map((item) => ({
                  name:
                    item.custom_name ||
                    (item.unit_label && item.unit_label !== 'Unidad'
                      ? `${item.products?.name || 'Servicio'} (${item.unit_label})`
                      : item.products?.name || 'Servicio'),
                  quantity: item.unit_quantity,
                  unitPrice: item.unit_price,
                  lineTotal: item.line_total,
                }))}
                subtotal={completedSale.subtotal}
                tax={completedSale.tax}
                discount={completedSale.discount}
                total={completedSale.total}
              />
            </div>

            <div className="flex shrink-0 flex-col-reverse sm:flex-row gap-2 sm:gap-3">
              <button
                onClick={() => {
                  setShowReceipt(false)
                  setCompletedSale(null)
                  searchInputRef.current?.focus()
                }}
                className="w-full sm:flex-1 rounded-lg px-4 py-2.5 font-medium text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 text-center text-sm"
              >
                Cerrar
              </button>
              <button
                onClick={handlePrint}
                className="w-full sm:flex-1 rounded-lg bg-slate-900 px-4 py-2.5 font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200 text-center text-sm"
              >
                🖨️ Imprimir
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal Seleccionar Reserva de Cancha ===== */}
      {showReservationPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-3 sm:p-4 backdrop-blur-xs">
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 overflow-hidden">
            <div className="mb-4 flex shrink-0 items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>⚽</span> Cargar Reserva a la Venta
              </h2>
              <button
                onClick={() => setShowReservationPicker(false)}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                ✕
              </button>
            </div>

            {/* Buscador de reservas */}
            <div className="mb-3 shrink-0">
              <input
                type="text"
                value={reservationSearchQuery}
                onChange={(e) => setReservationSearchQuery(e.target.value)}
                placeholder="Buscar por cliente, cancha o teléfono..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            {/* Lista de reservas pendientes */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
              {pendingReservationsQuery.isLoading ? (
                <div className="py-12 text-center text-sm text-slate-400">Cargando reservas pendientes...</div>
              ) : (pendingReservationsQuery.data || []).filter((r) => r.status !== 'COMPLETED' && r.status !== 'CANCELLED' && r.pendingBalance > 0).length === 0 ? (
                <div className="py-12 text-center text-slate-400">
                  <div className="text-3xl mb-1">📅</div>
                  <p className="text-sm font-medium">No hay reservas pendientes de liquidar</p>
                  <Link
                    to="/reservas"
                    className="mt-2 inline-block text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                  >
                    Ir al módulo de Reservas →
                  </Link>
                </div>
              ) : (
                (pendingReservationsQuery.data || [])
                  .filter((r) => r.status !== 'COMPLETED' && r.status !== 'CANCELLED' && r.pendingBalance > 0)
                  .filter((r) => {
                    if (!reservationSearchQuery.trim()) return true
                    const q = reservationSearchQuery.toLowerCase()
                    return (
                      r.customerName.toLowerCase().includes(q) ||
                      r.courtName.toLowerCase().includes(q) ||
                      r.customerPhone?.toLowerCase().includes(q)
                    )
                  })
                  .map((res) => (
                    <div
                      key={res.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 px-2 rounded-xl transition"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900 dark:text-white">{res.customerName}</span>
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-900/30 dark:text-blue-300">
                            {res.courtName}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          📅 {res.reservationDate} · ⏰ {res.startTime}–{res.endTime}
                          {res.customerPhone && ` · 📞 ${res.customerPhone}`}
                        </div>
                        <div className="text-xs text-slate-500 mt-1 flex items-center gap-3">
                          <span>Total: <b>{money(res.totalPrice)}</b></span>
                          {res.totalAdvanced > 0 && (
                            <span className="text-emerald-600 dark:text-emerald-400">
                              Abonado: <b>{money(res.totalAdvanced)}</b> ({res.advances.length} abono)
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                        <div className="text-sm font-bold text-amber-600 dark:text-amber-400">
                          Saldo: {money(res.pendingBalance)}
                        </div>
                        <button
                          type="button"
                          onClick={() => loadReservationIntoCart(res)}
                          className="rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700"
                        >
                          Cargar al Ticket →
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>

            <div className="mt-4 flex shrink-0 justify-between items-center border-t border-slate-100 pt-3 dark:border-slate-800">
              <Link
                to="/reservas"
                className="text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                + Crear nueva reserva o registrar abono
              </Link>
              <button
                type="button"
                onClick={() => setShowReservationPicker(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===== Modal de escáner de cámara ===== */}
      {showScanner && (
        <BarcodeScanner
          onDetected={(code) => {
            setShowScanner(false)
            // Buscar coincidencia exacta por SKU o código de barras del producto
            const exactProduct = products.find(
              (p) => p.sku === code.trim() || p.barcode === code.trim(),
            )
            if (exactProduct) {
              addProductToCart(exactProduct)
              return
            }
            // Buscar en presentaciones por unidad
            const productWithUnit = products.find((p) =>
              p.units.some((u) => u.barcode === code.trim()),
            )
            if (productWithUnit) {
              const unit = productWithUnit.units.find((u) => u.barcode === code.trim())!
              addToCartWithPresentation(productWithUnit, {
                label: unit.name,
                price: unit.price,
                factor: unit.factor,
                productUnitId: unit.id,
              })
              return
            }
            // Si no se encontró, dejar el código en el buscador para búsqueda manual
            setSearchQuery(code.trim())
            toast('Producto no encontrado. Puedes buscar manualmente.', { icon: '🔍' })
            setTimeout(() => searchInputRef.current?.focus(), 100)
          }}
          onClose={() => setShowScanner(false)}
        />
      )}
    </>
  )
}
