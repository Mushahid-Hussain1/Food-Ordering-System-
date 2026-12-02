import type { Order, StoreSettings } from '../types'
import { APP_NAME, PAYMENT_STATUS_META, STATUS_META } from './constants'
import { formatDate, formatPrice, shortId } from './format'

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}

/** Opens a printable receipt for an order in a new window. */
export function printReceipt(order: Order, settings: StoreSettings): void {
  const win = window.open('', '_blank', 'width=420,height=640')
  if (!win) {
    window.alert('Please allow pop-ups to print the receipt.')
    return
  }

  const rows = order.order_items
    .map(
      (item) => `<tr>
        <td>${item.quantity} × ${escapeHtml(item.product_name)}</td>
        <td class="r">${formatPrice(item.unit_price * item.quantity)}</td>
      </tr>`,
    )
    .join('')

  win.document.write(`<!doctype html>
<html><head><meta charset="utf-8"><title>Receipt ${shortId(order.id)}</title>
<style>
  body { font-family: 'Courier New', monospace; font-size: 13px; color: #111; margin: 0; padding: 18px; }
  .wrap { max-width: 340px; margin: 0 auto; }
  h1 { font-size: 18px; text-align: center; margin: 0 0 2px; }
  .c { text-align: center; } .r { text-align: right; } .muted { color: #555; }
  hr { border: none; border-top: 1px dashed #999; margin: 10px 0; }
  table { width: 100%; border-collapse: collapse; } td { padding: 3px 0; vertical-align: top; }
  .total td { font-weight: bold; font-size: 15px; padding-top: 6px; }
  @media print { button { display: none; } }
</style></head>
<body><div class="wrap">
  <h1>${APP_NAME}</h1>
  <div class="c muted">Tel: ${escapeHtml(settings.contact_phone)}</div>
  <hr>
  <div>Order: <b>${shortId(order.id)}</b></div>
  <div>Date: ${formatDate(order.created_at)}</div>
  <div>Customer: ${escapeHtml(order.customer_name || 'Customer')}</div>
  <div>Phone: ${escapeHtml(order.phone)}</div>
  <div>Address: ${escapeHtml(order.address)}</div>
  ${order.notes ? `<div>Notes: ${escapeHtml(order.notes)}</div>` : ''}
  <hr>
  <table>${rows}</table>
  <hr>
  <table>
    <tr><td>Subtotal</td><td class="r">${formatPrice(order.subtotal)}</td></tr>
    <tr><td>Delivery</td><td class="r">${order.delivery_fee === 0 ? 'Free' : formatPrice(order.delivery_fee)}</td></tr>
    ${order.discount > 0 ? `<tr><td>Discount${order.coupon_code ? ` (${escapeHtml(order.coupon_code)})` : ''}</td><td class="r">- ${formatPrice(order.discount)}</td></tr>` : ''}
    <tr class="total"><td>TOTAL</td><td class="r">${formatPrice(order.total)}</td></tr>
  </table>
  <hr>
  <div>Payment: ${order.payment_method === 'cod' ? 'Cash on delivery' : 'Card on delivery'} (${PAYMENT_STATUS_META[order.payment_status].label})</div>
  <div>Status: ${STATUS_META[order.status].label}</div>
  <hr>
  <div class="c">Thank you for ordering!</div>
  <p class="c"><button onclick="window.print()">Print</button></p>
</div>
<script>window.onload = function () { window.print(); };</script>
</body></html>`)
  win.document.close()
}
