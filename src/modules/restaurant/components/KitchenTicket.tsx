import { forwardRef } from 'react'
import {
  type ReceiptConfig,
  RECEIPT_CONFIG_DEFAULTS,
  getPaddingH,
  getPaddingV,
} from '../../../hooks/useReceiptConfig'

export interface KitchenTicketItem {
  name: string
  quantity: number
  unitLabel?: string
  note?: string
}

interface KitchenTicketProps {
  storeName?: string
  tableName: string
  zoneName?: string
  waiterName?: string
  customerName?: string
  orderNumber?: string
  isAddition?: boolean
  date?: string
  items: KitchenTicketItem[]
  config?: Partial<ReceiptConfig>
}

export const KitchenTicket = forwardRef<HTMLDivElement, KitchenTicketProps>(
  (
    {
      storeName,
      tableName,
      zoneName,
      waiterName,
      customerName,
      orderNumber,
      isAddition = false,
      date,
      items,
      config,
    },
    ref,
  ) => {
    const cfg: ReceiptConfig = { ...RECEIPT_CONFIG_DEFAULTS, ...config }
    const paddingH = getPaddingH(cfg)
    const paddingV = getPaddingV(cfg)
    const paperWidth = cfg.paperWidth === 'A4' ? '80mm' : cfg.paperWidth

    const formattedDate = new Date(date || Date.now()).toLocaleString('es-CO', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })

    const totalItems = items.reduce((sum, it) => sum + it.quantity, 0)

    return (
      <div
        ref={ref}
        style={{
          width: paperWidth,
          paddingLeft: paddingH,
          paddingRight: paddingH,
          paddingTop: paddingV,
          paddingBottom: paddingV,
          backgroundColor: '#ffffff',
          color: '#000000',
          fontFamily: "'Courier New', Courier, monospace",
          fontSize: '13px',
          lineHeight: 1.35,
          boxSizing: 'border-box',
        }}
      >
        {/* Encabezado Comanda */}
        <div style={{ textAlign: 'center', borderBottom: '2px solid #000', paddingBottom: '8px', marginBottom: '8px' }}>
          <div style={{ fontSize: '11px', fontWeight: 700, letterSpacing: '1px' }}>
            {storeName || cfg.storeName || 'RESTAURANTE'}
          </div>
          <div
            style={{
              marginTop: '4px',
              backgroundColor: '#000',
              color: '#fff',
              padding: '3px 6px',
              fontSize: '14px',
              fontWeight: 900,
              letterSpacing: '1px',
            }}
          >
            {isAddition ? 'COMANDA ADICIONAL' : 'COMANDA DE COCINA'}
          </div>
          <div style={{ marginTop: '6px', fontSize: '20px', fontWeight: 900, textTransform: 'uppercase' }}>
            {tableName}
          </div>
          {zoneName && (
            <div style={{ fontSize: '11px', fontWeight: 700 }}>{zoneName}</div>
          )}
        </div>

        {/* Metadatos del pedido */}
        <div style={{ fontSize: '11px', borderBottom: '1px dashed #000', paddingBottom: '6px', marginBottom: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>FECHA:</span>
            <strong>{formattedDate}</strong>
          </div>
          {orderNumber && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>ORDEN:</span>
              <strong>#{orderNumber.substring(0, 8).toUpperCase()}</strong>
            </div>
          )}
          {waiterName && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>MESERO:</span>
              <strong>{waiterName}</strong>
            </div>
          )}
          {customerName && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>CLIENTE:</span>
              <strong>{customerName}</strong>
            </div>
          )}
        </div>

        {/* Detalle de platos (SIN PRECIOS — enfocado en cocina) */}
        <div style={{ borderBottom: '2px solid #000', paddingBottom: '8px', marginBottom: '8px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '11px',
              fontWeight: 700,
              borderBottom: '1px solid #000',
              paddingBottom: '3px',
              marginBottom: '6px',
            }}
          >
            <span>CANT</span>
            <span style={{ flex: 1, marginLeft: '10px' }}>PRODUCTO / PREPARACIÓN</span>
          </div>

          {items.map((item, idx) => (
            <div
              key={idx}
              style={{
                paddingBottom: '6px',
                marginBottom: '6px',
                borderBottom: idx < items.length - 1 ? '1px dashed #999' : 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <span
                  style={{
                    fontSize: '16px',
                    fontWeight: 900,
                    minWidth: '28px',
                    display: 'inline-block',
                  }}
                >
                  {item.quantity}x
                </span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: '14px', fontWeight: 800, textTransform: 'uppercase' }}>
                    {item.name}
                  </div>
                  {item.unitLabel && item.unitLabel !== 'Unidad' && (
                    <div style={{ fontSize: '11px', fontWeight: 700 }}>
                      [{item.unitLabel}]
                    </div>
                  )}
                </div>
              </div>

              {item.note && item.note.trim() && (
                <div
                  style={{
                    marginTop: '4px',
                    marginLeft: '36px',
                    padding: '3px 6px',
                    border: '1.5px solid #000',
                    fontSize: '12px',
                    fontWeight: 800,
                    textTransform: 'uppercase',
                  }}
                >
                  NOTA: {item.note.trim()}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Pie de Comanda */}
        <div style={{ textAlign: 'center', fontSize: '12px', fontWeight: 800 }}>
          TOTAL PLATOS / ÍTEMS: {totalItems}
        </div>
        <div style={{ textAlign: 'center', fontSize: '10px', marginTop: '6px' }}>
          *** NO VÁLIDO COMO FACTURA ***
        </div>
      </div>
    )
  },
)

KitchenTicket.displayName = 'KitchenTicket'
