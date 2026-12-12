import type { CheckoutFormValues } from './checkout.schema'

export const DELIVERY_METHOD_LABELS: Record<CheckoutFormValues['delivery_method'], string> = {
	NOVA_POST: 'Нова Пошта (відділення)',
	COURIER: "Кур'єр Нова Пошта (адресна доставка)",
	PICKUP: 'Самовивіз'
}

/**
 * Two choices, not three: `BRANCH` is post and cargo branches in one list. A buyer does not know
 * which kind their branch is, and a town with cargo branches only showed an empty list under
 * «Поштове». The weight limit of a branch is part of its name in the list.
 */
export const WAREHOUSE_TYPES = ['PARCEL_LOCKER', 'BRANCH'] as const
export type WarehouseType = (typeof WAREHOUSE_TYPES)[number]

export const WAREHOUSE_TYPE_LABELS: Record<WarehouseType, string> = {
	PARCEL_LOCKER: 'Поштомат (до 20 кг)',
	BRANCH: 'Відділення'
}

// The delivery/payment compatibility rule now lives in `common/constants/payment.constants.ts`,
// shared with the payment-method change on the success page and in the account (TD-0009).
export {
	COD_ALLOWED_DELIVERY,
	COD_MIN_ORDER_TOTAL_UAH,
	COD_MIN_TOTAL_HINT,
	isCodTotalAllowed,
	isPaymentMethodAllowed
} from '@/common/constants/payment.constants'

export const COD_MIN_PREPAYMENT_UAH = 200

/**
 * The COD terms dialog. Buyers took the old one («Погоджуюсь / Скасувати») for a cookie banner and
 * clicked through, then were surprised by the prepayment call (owner, 2026-12-12): the amount is in
 * the title, the consequence is in a highlighted box, and the steps say what happens next. (A
 * required checkbox was tried and dropped the same day — too much friction.)
 */
export const COD_MODAL = {
	title: `Накладний платіж — з передоплатою від ${COD_MIN_PREPAYMENT_UAH} ₴`,
	description: 'Більшу частину суми ви сплатите на пошті, а невелику передоплату — заздалегідь.',
	warning: `Ми відправимо посилку, щойно отримаємо передоплату — щонайменше ${COD_MIN_PREPAYMENT_UAH} ₴. На жаль, без неї відправити замовлення не зможемо.`,
	steps: [
		'Ви оформлюєте замовлення.',
		"Менеджер зв'язується з вами й надсилає реквізити для передоплати.",
		'Після передоплати відправляємо посилку. Решту суми ви сплачуєте на пошті при отриманні.'
	],
	why: 'Дякуємо за розуміння: передоплата допомагає нам бути певними, що посилку заберуть з відділення.',
	confirm: 'Так, внесу передоплату',
	cancel: 'Обрати інший спосіб оплати',
	reminder: `Нагадуємо: посилку відправимо після передоплати від ${COD_MIN_PREPAYMENT_UAH} ₴ — менеджер зв'яжеться з вами й підкаже, як її внести.`
} as const
