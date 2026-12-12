import type { DeliveryMethod, PaymentMethod } from '@/app/(root)/profile/orders/orders.schema'

/** Накладний платіж requires the parcel to travel with Nova Post. */
export const COD_ALLOWED_DELIVERY: DeliveryMethod[] = ['NOVA_POST', 'COURIER']

/**
 * The smallest order total (after the coupon) payable by Накладний платіж (owner, 2026-12-12).
 * Mirrors `COD_MIN_ORDER_TOTAL_UAH` on the backend, which refuses a smaller COD order with
 * `400 COD_MIN_ORDER_TOTAL`.
 */
export const COD_MIN_ORDER_TOTAL_UAH = 200

export const isCodTotalAllowed = (orderTotal: number) => orderTotal >= COD_MIN_ORDER_TOTAL_UAH

export const COD_MIN_TOTAL_HINT = `Доступно для замовлень від ${COD_MIN_ORDER_TOTAL_UAH} ₴`

/**
 * Payment methods that only work with some delivery methods. Mirrors
 * `OrderService.ALLOWED_DELIVERY_BY_PAYMENT` on the backend, which enforces the same pairs.
 */
export function isPaymentMethodAllowed(
	paymentMethod: PaymentMethod,
	deliveryMethod: DeliveryMethod
): boolean {
	if (paymentMethod === 'CASH') return deliveryMethod === 'PICKUP'
	if (paymentMethod === 'COD') return COD_ALLOWED_DELIVERY.includes(deliveryMethod)
	return true
}

/**
 * The methods a buyer may switch an unpaid order to (TD-0009 §5.3). Card is not among them:
 * moving an offline order onto LiqPay stays an admin action.
 */
export const CUSTOMER_SELECTABLE_PAYMENT_METHODS = ['IBAN', 'COD', 'CASH'] as const
export type CustomerSelectablePaymentMethod = (typeof CUSTOMER_SELECTABLE_PAYMENT_METHODS)[number]

/** Why a method is greyed out in the payment-method picker; `null` when it is selectable. */
export function paymentMethodRestriction(
	method: CustomerSelectablePaymentMethod,
	deliveryMethod: DeliveryMethod,
	orderTotal: number
): string | null {
	if (!isPaymentMethodAllowed(method, deliveryMethod)) {
		if (method === 'CASH') return 'Доступно лише при самовивозі'
		if (method === 'COD') return 'Доступно лише для доставки Новою Поштою або кур’єром'
	}
	if (method === 'COD' && !isCodTotalAllowed(orderTotal)) return COD_MIN_TOTAL_HINT
	return null
}
