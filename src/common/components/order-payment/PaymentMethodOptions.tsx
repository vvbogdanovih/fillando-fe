'use client'

import {
	CUSTOMER_SELECTABLE_PAYMENT_METHODS,
	paymentMethodRestriction,
	type CustomerSelectablePaymentMethod
} from '@/common/constants/payment.constants'
import { PAYMENT_METHOD_LABELS } from '@/app/(root)/profile/orders/orders.constants'
import type { DeliveryMethod, PaymentMethod } from '@/app/(root)/profile/orders/orders.schema'
import { COD_MIN_PREPAYMENT_UAH } from '@/app/(root)/checkout/checkout.constants'
import { cn } from '@/common/utils/shad-cn.utils'

const DESCRIPTIONS: Record<CustomerSelectablePaymentMethod, string> = {
	COD: `Оплата при отриманні у відділенні. Потрібна часткова передоплата від ${COD_MIN_PREPAYMENT_UAH} ₴ — менеджер уточнить суму.`,
	IBAN: 'Реквізити для переказу надійдуть на пошту після підтвердження замовлення.',
	CASH: 'Оплата готівкою при самовивозі.'
}

interface PaymentMethodOptionsProps {
	value: CustomerSelectablePaymentMethod | null
	onChange: (method: CustomerSelectablePaymentMethod) => void
	/** Decides which methods fit: COD needs a carrier, CASH needs pickup. */
	deliveryMethod: DeliveryMethod
	/** What the buyer pays (`total_price`): COD needs at least `COD_MIN_ORDER_TOTAL_UAH`. */
	orderTotal: number
	/** The method the order has now; offered as "поточний", not selectable. */
	currentMethod: PaymentMethod
	idPrefix?: string
}

/**
 * The three offline methods a buyer may switch an unpaid order to (TD-0009 §5.4.4). Purposely
 * not the checkout's radios: those are bound to the form and its COD confirmation dialog; this
 * is a plain list with the same compatibility rule and the same hints.
 */
export function PaymentMethodOptions({
	value,
	onChange,
	deliveryMethod,
	orderTotal,
	currentMethod,
	idPrefix = 'pm-'
}: PaymentMethodOptionsProps) {
	return (
		<div role='radiogroup' aria-label='Спосіб оплати' className='space-y-2'>
			{CUSTOMER_SELECTABLE_PAYMENT_METHODS.map(method => {
				const isCurrent = method === currentMethod
				const restriction = paymentMethodRestriction(method, deliveryMethod, orderTotal)
				const disabled = isCurrent || restriction !== null
				const id = `${idPrefix}${method}`
				const hint = isCurrent ? 'Поточний спосіб оплати' : restriction
				return (
					<label
						key={method}
						htmlFor={id}
						className={cn(
							'flex items-start gap-3 rounded-lg border p-3 text-left transition-colors',
							disabled
								? 'border-border/50 text-muted-foreground cursor-not-allowed opacity-70'
								: 'hover:border-primary/60 cursor-pointer',
							value === method && !disabled && 'border-primary bg-primary/5'
						)}
					>
						<input
							id={id}
							type='radio'
							name={`${idPrefix}payment-method`}
							value={method}
							checked={value === method}
							disabled={disabled}
							onChange={() => onChange(method)}
							className='mt-1 accent-current'
						/>
						<span className='min-w-0 flex-1'>
							<span className='block text-sm font-medium'>
								{PAYMENT_METHOD_LABELS[method]}
							</span>
							<span className='text-muted-foreground block text-xs leading-relaxed'>
								{hint ?? DESCRIPTIONS[method]}
							</span>
						</span>
					</label>
				)
			})}
		</div>
	)
}
