'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import {
	AlertTriangle,
	Banknote,
	Building2,
	CreditCard,
	MapPin,
	Minus,
	Package,
	Plus,
	Store,
	Truck
} from 'lucide-react'
import { useAuthStore } from '@/common/store/useAuthStore'
import { useCartStore } from '@/common/store/useCartStore'
import { trackBeginCheckout } from '@/common/lib/ga4-events'
import { orderAttribution, rememberOrderContact } from '@/common/lib/ads-attribution'
import { UI_URLS } from '@/common/constants'
import { cn } from '@/common/utils/shad-cn.utils'
import { Button } from '@/common/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/common/components/ui/card'
import { Input } from '@/common/components/ui/input'
import { Label } from '@/common/components/ui/label'
import { Textarea } from '@/common/components/ui/textarea'
import { Badge } from '@/common/components/ui/badge'
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle
} from '@/common/components/ui/dialog'
import { useLenisModalLock } from '@/common/hooks/useLenisModalLock'
import {
	buildCreateOrderPayload,
	checkoutFormSchema,
	type CheckoutFormValues
} from './checkout.schema'
import {
	createOrder,
	fetchActivePaymentProvider,
	fetchNovaPostCities,
	fetchNovaPostWarehouses,
	initLiqpayCheckout,
	validateCouponCode,
	type LiqpayCheckout
} from './checkout.api'
import {
	COD_ALLOWED_DELIVERY,
	COD_MIN_ORDER_TOTAL_UAH,
	COD_MIN_TOTAL_HINT,
	COD_MIN_PREPAYMENT_UAH,
	COD_MODAL,
	isCodTotalAllowed,
	DELIVERY_METHOD_LABELS,
	isPaymentMethodAllowed,
	WAREHOUSE_TYPE_LABELS,
	WAREHOUSE_TYPES
} from './checkout.constants'
import { submitLiqpayForm } from './liqpay.utils'
import { couponDiscountAmount, effectivePrice, isPromoActive } from '@/common/utils/price.utils'

type DisplayLine = {
	variant_id: string
	/** Analytics item id; undefined for a guest line stored before lines kept it. */
	sku?: string
	quantity: number
	name: string
	/** What the shopper pays for one unit — the sale price while a promotion is on (TD-0012). */
	price: number
	/** The regular price a coupon is measured from; equals `price` without a promotion. */
	listPrice: number
	/** A promo line: a coupon adds only what its percent gives beyond the sale, never on top of it. */
	onPromo: boolean
	thumbnail: string | null
	stock?: number
}

const DEBOUNCE_MS = 320
const couponCodeRegex = /^[A-Z0-9]{10}$/

type OrderError = Error & {
	status?: number
	/** Raw error body from the API; `code` makes the stock error machine-readable. */
	details?: { code?: string; variant_id?: string; sku?: string; available?: number }
}

type StockIssue = { variant_id: string; available: number }

/** The backend answers 409 INSUFFICIENT_STOCK with the variant it is about — that is what
 *  lets the message sit under the right cart line instead of only in a toast. */
function stockIssueOf(err: OrderError): StockIssue | null {
	const d = err.details
	if (d?.code !== 'INSUFFICIENT_STOCK' || typeof d.variant_id !== 'string') return null
	return {
		variant_id: d.variant_id,
		available: typeof d.available === 'number' ? d.available : 0
	}
}

/** `httpService` surfaces backend errors as `Error { message, status }`; coupon failures at
 *  order creation arrive as these two English strings from the backend's order.service. */
function mapServerCouponError(message: string) {
	switch (message) {
		case 'Invalid coupon code':
			return 'Купон не знайдено або він неактивний'
		case 'Coupon is expired':
			return 'Термін дії купона минув'
		default:
			return message
	}
}

/** What each machine-readable order-creation failure means for the shopper. Keyed on the
 *  `code` the backend puts in `details`, never on its sentence: a variant archived while the
 *  cart sat in localStorage used to reach the toast as «Variant FL-000123 is not available». */
const ORDER_ERROR_BY_CODE: Record<string, string> = {
	VARIANT_NOT_AVAILABLE:
		'Цього товару вже немає у продажу. Приберіть його з кошика, щоб оформити замовлення.',
	VARIANT_NOT_FOUND:
		'Одного з товарів кошика вже не існує. Оновіть кошик, щоб оформити замовлення.',
	// The shortfall speaks under its own cart line (see `stockIssueOf`); this is the wording
	// for the case where the line cannot be found — a cart the page no longer displays.
	INSUFFICIENT_STOCK: 'Товару не вистачає на складі. Зменште кількість і спробуйте ще раз.',
	COD_MIN_ORDER_TOTAL: `Накладний платіж доступний для замовлень від ${COD_MIN_ORDER_TOTAL_UAH} ₴. Оберіть інший спосіб оплати.`
}

const STALE_CART_MESSAGE =
	'Не вдалося оформити замовлення: у кошику є товар, якого вже немає у продажу. Оновіть кошик і спробуйте ще раз.'

/** The backend writes Ukrainian wherever it has something specific to say (stock, coupons,
 *  delivery); an English sentence means we are relaying an internal message instead. */
const isUkrainian = (message: string) => /[а-яіїєґ]/i.test(message)

function humanizeOrderError(err: OrderError) {
	const byCode = err.details?.code ? ORDER_ERROR_BY_CODE[err.details.code] : undefined
	if (byCode) return byCode
	if (err.status === 429) return 'Занадто багато спроб. Зачекайте хвилину і спробуйте ще раз.'
	if (err.message && isUkrainian(err.message)) return err.message
	// 400/404 on order creation is always about the items: a draft/archived variant, or one
	// that no longer exists. Both are fixed in the cart, so say that instead of the sentence.
	if (err.status === 400 || err.status === 404) return STALE_CART_MESSAGE
	if (err.status !== undefined && err.status >= 500) {
		return 'Сервер тимчасово не відповідає. Спробуйте ще раз за хвилину.'
	}
	// Last resort only: an unexpected status where the server's own sentence is the sole clue.
	if (err.message && err.message !== 'Unknown error') return err.message
	return 'Не вдалося оформити замовлення. Спробуйте ще раз.'
}

/** RHF's `shouldFocusError` only reaches registered native inputs; the Nova Post
 *  city/warehouse fields are set via `setValue` and have no ref, so bring the first
 *  invalid control into view ourselves. Deferred so the error state has been painted. */
function scrollFirstInvalidIntoView() {
	window.setTimeout(() => {
		const el = document.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]')
		el?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
	}, 0)
}

function mapCouponReason(reason: 'NOT_FOUND' | 'INACTIVE' | 'EXPIRED') {
	switch (reason) {
		case 'NOT_FOUND':
			return 'Купон не знайдено'
		case 'INACTIVE':
			return 'Купон неактивний'
		case 'EXPIRED':
			return 'Термін дії купона завершився'
		default:
			return 'Купон недійсний'
	}
}

export function CheckoutPage() {
	const router = useRouter()
	const user = useAuthStore(s => s.user)
	const isAuth = !!user
	const items = useCartStore(s => s.items)
	const guestItems = useCartStore(s => s.guestItems)
	const isLoadingCart = useCartStore(s => s.isLoading)
	const hasFetchedCart = useCartStore(s => s.hasFetched)
	const clearAfterOrder = useCartStore(s => s.clearAfterOrder)
	const updateQuantity = useCartStore(s => s.updateQuantity)
	const setGuestItemQuantity = useCartStore(s => s.setGuestItemQuantity)
	const removeItem = useCartStore(s => s.removeItem)
	const removeGuestItem = useCartStore(s => s.removeGuestItem)

	const displayItems: DisplayLine[] = useMemo(() => {
		if (isAuth) {
			return items.map(i => ({
				variant_id: i.variant_id,
				sku: i.variant.sku,
				quantity: i.quantity,
				name: i.variant.name,
				price: effectivePrice(i.variant),
				listPrice: i.variant.price,
				onPromo: isPromoActive(i.variant),
				thumbnail: i.variant.thumbnail,
				stock: i.variant.stock
			}))
		}
		// A guest line is a snapshot: `isPromoActive` with a clock lets one captured before the
		// end date fall back to the regular price locally; the server re-prices everything at
		// POST /orders. (Guest items only exist after hydration, so the clock is safe here.)
		const now = Date.now()
		return guestItems.map(i => ({
			variant_id: i.variant_id,
			sku: i._meta?.sku,
			quantity: i.quantity,
			name: i._meta?.name ?? i.variant_id,
			price: i._meta ? effectivePrice(i._meta, now) : 0,
			listPrice: i._meta?.price ?? 0,
			onPromo: i._meta ? isPromoActive(i._meta, now) : false,
			thumbnail: i._meta?.thumbnail ?? null,
			stock: undefined
		}))
	}, [isAuth, items, guestItems])

	const total = useMemo(
		() => displayItems.reduce((s, i) => s + i.price * i.quantity, 0),
		[displayItems]
	)

	const [citySearchInput, setCitySearchInput] = useState('')
	const [debouncedCityQuery, setDebouncedCityQuery] = useState('')
	const [cityOpen, setCityOpen] = useState(false)
	const [warehouseOpen, setWarehouseOpen] = useState(false)
	const [warehouseSearchInput, setWarehouseSearchInput] = useState('')
	const [debouncedWarehouseQuery, setDebouncedWarehouseQuery] = useState('')
	const [debouncedCouponCode, setDebouncedCouponCode] = useState('')
	const [codModalOpen, setCodModalOpen] = useState(false)
	/** Keeps the submit button busy between order creation and leaving the page. */
	const [isRedirecting, setIsRedirecting] = useState(false)
	/** Set once the order exists: clearing the cart afterwards must not bounce the
	 *  customer to the catalog while we are redirecting to the success page / LiqPay. */
	const orderPlacedRef = useRef(false)
	/** Payment method to restore if the customer declines the COD conditions. */
	const codFallbackMethod = useRef<CheckoutFormValues['payment_method']>('IBAN')
	const cityWrapRef = useRef<HTMLDivElement>(null)
	const warehouseWrapRef = useRef<HTMLDivElement>(null)
	const warehouseInputRef = useRef<HTMLInputElement>(null)
	const prevCityRefForWarehouseFocus = useRef('')

	useEffect(() => {
		const t = setTimeout(() => setDebouncedCityQuery(citySearchInput.trim()), DEBOUNCE_MS)
		return () => clearTimeout(t)
	}, [citySearchInput])

	useEffect(() => {
		const t = setTimeout(
			() => setDebouncedWarehouseQuery(warehouseSearchInput.trim()),
			DEBOUNCE_MS
		)
		return () => clearTimeout(t)
	}, [warehouseSearchInput])

	// The cart store uses skipHydration and is rehydrated by <Providers> after mount. Child
	// effects run first, so on a hard load guestItems is still [] here — without this gate a
	// guest with a full cart was bounced to the catalogue. `persist` is optional on purpose:
	// zustand skips the middleware on the server (no localStorage), so during SSR the API is
	// undefined and we simply render the loading state.
	const [cartHydrated, setCartHydrated] = useState(
		() => useCartStore.persist?.hasHydrated() ?? false
	)
	useEffect(() => {
		const persistApi = useCartStore.persist
		if (!persistApi || persistApi.hasHydrated()) {
			setCartHydrated(true)
			return
		}
		return persistApi.onFinishHydration(() => setCartHydrated(true))
	}, [])

	// A logged-in user's cart lives on the server: after a hard load `items` is [] until
	// Providers finishes checkAuth() → fetchCart(), so wait for the first cart response too.
	const cartReady = cartHydrated && (!isAuth || hasFetchedCart)

	useEffect(() => {
		if (!cartReady) return
		if (!isLoadingCart && displayItems.length === 0 && !orderPlacedRef.current) {
			router.replace(UI_URLS.CATALOG.ROOT)
		}
	}, [cartReady, displayItems.length, isLoadingCart, router])

	// GA4 begin_checkout once per visit, and only once the cart is really known — before
	// `cartReady` the lines are still [] for a guest on a hard load.
	const beginCheckoutSent = useRef(false)
	useEffect(() => {
		if (!cartReady || isLoadingCart || displayItems.length === 0) return
		if (beginCheckoutSent.current) return
		beginCheckoutSent.current = true
		trackBeginCheckout({
			value: total,
			// The SKU, as view_item / add_to_cart and the feed's `g:id` — never the Mongo id.
			items: displayItems.map(i => ({
				...(i.sku ? { item_id: i.sku } : {}),
				item_name: i.name,
				price: i.price,
				quantity: i.quantity
			}))
		})
	}, [cartReady, isLoadingCart, displayItems, total])

	const form = useForm<CheckoutFormValues>({
		resolver: zodResolver(checkoutFormSchema),
		mode: 'onChange',
		defaultValues: {
			customer: { name: '', phone: '', email: '' },
			delivery_method: 'NOVA_POST',
			payment_method: 'IBAN',
			comment: '',
			coupon_code: '',
			city_ref: '',
			city_name: '',
			warehouse_type: 'PARCEL_LOCKER',
			warehouse_number: undefined,
			warehouse_description: '',
			courier_city_name: '',
			courier_street: '',
			courier_building: '',
			courier_apartment: ''
		}
	})

	const {
		register,
		handleSubmit,
		watch,
		setValue,
		getValues,
		setError,
		setFocus,
		clearErrors,
		trigger,
		formState
	} = form
	const { errors, isSubmitting, isValid } = formState
	const deliveryMethod = watch('delivery_method')
	const paymentMethod = watch('payment_method')
	const isCodDeliveryOk = COD_ALLOWED_DELIVERY.includes(deliveryMethod)
	const codField = register('payment_method')
	const cityRef = watch('city_ref')
	const warehouseType = watch('warehouse_type')
	const couponCode = watch('coupon_code')

	useLenisModalLock(codModalOpen)

	/** Closing the dialog without agreeing undoes the COD selection. */
	const declineCod = useCallback(() => {
		setCodModalOpen(false)
		if (getValues('payment_method') === 'COD') {
			setValue('payment_method', codFallbackMethod.current, { shouldValidate: true })
		}
	}, [getValues, setValue])

	useEffect(() => {
		const t = setTimeout(() => {
			setDebouncedCouponCode((couponCode ?? '').trim().toUpperCase())
		}, DEBOUNCE_MS)
		return () => clearTimeout(t)
	}, [couponCode])

	const prevDelivery = useRef(deliveryMethod)
	useEffect(() => {
		if (prevDelivery.current === deliveryMethod) return
		prevDelivery.current = deliveryMethod
		if (!isPaymentMethodAllowed(getValues('payment_method'), deliveryMethod)) {
			setValue('payment_method', 'IBAN', { shouldValidate: true })
		}
		if (deliveryMethod !== 'NOVA_POST') {
			setValue('city_ref', '')
			setValue('city_name', '')
			setValue('warehouse_number', undefined)
			setValue('warehouse_description', '')
			setCitySearchInput('')
			setCityOpen(false)
			setWarehouseOpen(false)
			setWarehouseSearchInput('')
			setDebouncedWarehouseQuery('')
		}
		if (deliveryMethod !== 'COURIER') {
			setValue('courier_city_name', '')
			setValue('courier_street', '')
			setValue('courier_building', '')
			setValue('courier_apartment', '')
		}
	}, [deliveryMethod, getValues, setValue])

	const prevWarehouseType = useRef(warehouseType)
	useEffect(() => {
		if (prevWarehouseType.current === warehouseType) return
		prevWarehouseType.current = warehouseType
		setValue('warehouse_number', undefined)
		setValue('warehouse_description', '')
		setWarehouseOpen(false)
		setWarehouseSearchInput('')
		setDebouncedWarehouseQuery('')
	}, [warehouseType, setValue])

	useEffect(() => {
		setWarehouseSearchInput('')
		setDebouncedWarehouseQuery('')
	}, [cityRef])

	useEffect(() => {
		const hadCity = Boolean(prevCityRefForWarehouseFocus.current)
		if (deliveryMethod === 'NOVA_POST' && cityRef && !hadCity) {
			warehouseInputRef.current?.focus()
			setWarehouseOpen(true)
		}
		prevCityRefForWarehouseFocus.current = cityRef ?? ''
	}, [cityRef, deliveryMethod])

	useEffect(() => {
		if (!user) return
		setValue('customer.name', user.name)
		setValue('customer.email', user.email)
		if (user.phone) {
			setValue('customer.phone', user.phone)
		}
	}, [user, setValue])

	const { data: cities = [], isFetching: citiesLoading } = useQuery({
		queryKey: ['checkout', 'nova-cities', debouncedCityQuery],
		queryFn: () => fetchNovaPostCities(debouncedCityQuery),
		enabled: deliveryMethod === 'NOVA_POST' && debouncedCityQuery.length >= 2
	})

	const { data: warehouses = [], isFetching: warehousesLoading } = useQuery({
		queryKey: ['checkout', 'nova-warehouses', cityRef, warehouseType, debouncedWarehouseQuery],
		queryFn: () =>
			fetchNovaPostWarehouses(cityRef!, warehouseType!, debouncedWarehouseQuery || undefined),
		enabled: deliveryMethod === 'NOVA_POST' && Boolean(cityRef) && Boolean(warehouseType)
	})

	const shouldValidateCoupon = couponCodeRegex.test(debouncedCouponCode)
	const {
		data: couponValidation,
		isFetching: couponValidationLoading,
		isError: couponValidationError
	} = useQuery({
		queryKey: ['checkout', 'coupon-validate', debouncedCouponCode],
		queryFn: () => validateCouponCode(debouncedCouponCode),
		enabled: shouldValidateCoupon
	})

	useEffect(() => {
		if (
			!shouldValidateCoupon ||
			!couponValidation ||
			couponValidationLoading ||
			couponValidationError
		)
			return
		if (couponValidation.valid) {
			clearErrors('coupon_code')
			return
		}
		setError('coupon_code', {
			type: 'server',
			message: mapCouponReason(couponValidation.reason)
		})
	}, [
		shouldValidateCoupon,
		couponValidation,
		couponValidationLoading,
		couponValidationError,
		setError,
		clearErrors
	])

	const getOrderItems = useCallback(() => {
		return displayItems.map(i => ({ variant_id: i.variant_id, quantity: i.quantity }))
	}, [displayItems])

	/** The cart line the last order attempt failed on; cleared once that line is edited. */
	const [stockIssue, setStockIssue] = useState<StockIssue | null>(null)

	const applyQuantity = useCallback(
		(variantId: string, raw: number, stock?: number) => {
			const normalizedBase = Math.max(1, Math.floor(raw))
			const normalized =
				stock !== undefined ? Math.min(normalizedBase, stock) : normalizedBase
			setStockIssue(prev => (prev?.variant_id === variantId ? null : prev))
			if (isAuth) {
				void updateQuantity(variantId, normalized)
			} else {
				setGuestItemQuantity(variantId, normalized)
			}
		},
		[isAuth, setGuestItemQuantity, updateQuantity]
	)

	/** The only way out of a sold-out line: the stepper cannot go below 1, so «зменште
	 *  кількість» is not an instruction the shopper can follow when nothing is left. */
	const removeLine = useCallback(
		(variantId: string) => {
			setStockIssue(prev => (prev?.variant_id === variantId ? null : prev))
			if (isAuth) {
				void removeItem(variantId)
			} else {
				removeGuestItem(variantId)
			}
		},
		[isAuth, removeGuestItem, removeItem]
	)

	const { data: liqpayProvider } = useQuery({
		queryKey: ['payment-provider', 'LIQPAY'],
		queryFn: () => fetchActivePaymentProvider('LIQPAY'),
		staleTime: 5 * 60 * 1000
	})
	const isLiqpayAvailable = Boolean(liqpayProvider)

	const orderMutation = useMutation({
		mutationFn: async (values: CheckoutFormValues) => {
			// The coupon always goes to the server, even when the page's own preview says it buys
			// nothing: that preview is computed from a guest snapshot that may be stale (a promo
			// that ended since the item was added, or a backend that lost it). The server
			// re-prices the cart and answers 400 COUPON_NOT_APPLICABLE when it really applies to
			// nothing — shown under the coupon field — rather than the page silently dropping a
			// coupon that would in fact have saved money (TD-0012).
			return createOrder({
				...buildCreateOrderPayload(values, getOrderItems()),
				// The buyer's cookie choice and, under «Прийняти», the ad click id of the visit.
				attribution: orderAttribution()
			})
		},
		onSuccess: async (data, values) => {
			orderPlacedRef.current = true
			setIsRedirecting(true)
			// For the success page's enhanced conversion; kept only for a consenting buyer.
			rememberOrderContact(String(data.order_number), values.customer)

			// LiqPay: redirect the browser to the hosted checkout page. The order is
			// already created as PENDING; the server callback flips it to PAID.
			if (values.payment_method === 'LIQPAY') {
				let checkout: LiqpayCheckout
				try {
					checkout = await initLiqpayCheckout(String(data.order_number))
				} catch {
					// The order exists but the payment page could not be opened. Send the
					// customer to the success page, which can still start the payment.
					toast.error(
						'Замовлення створено, але не вдалося відкрити сторінку оплати. Ви можете оплатити його зі сторінки замовлення.'
					)
					await clearAfterOrder()
					const params = new URLSearchParams({
						order: String(data.order_number),
						payment: 'LIQPAY'
					})
					if (data.payment_access_token) params.set('token', data.payment_access_token)
					router.push(`${UI_URLS.CHECKOUT_SUCCESS}?${params.toString()}`)
					return
				}
				await clearAfterOrder()
				submitLiqpayForm(checkout.action_url, checkout.data, checkout.signature)
				return
			}

			await clearAfterOrder()

			const params = new URLSearchParams()
			params.set('order', String(data.order_number))
			params.set('payment', values.payment_method)
			if (data.subtotal_price !== undefined) {
				params.set('subtotal', String(data.subtotal_price))
			}
			if (data.total_price !== undefined) {
				params.set('total', String(data.total_price))
			}
			if (data.applied_discount) {
				params.set('discountCode', data.applied_discount.code)
				params.set('discountPercent', String(data.applied_discount.discount_percent))
				params.set('discountAmount', String(data.applied_discount.discount_amount))
			}
			router.push(`${UI_URLS.CHECKOUT_SUCCESS}?${params.toString()}`)
		},
		onError: (err: OrderError) => {
			// A field-level error is shown only where changing that field can fix it: coupon
			// failures under the coupon input, a stock shortfall under its own cart line.
			// Everything else stays a toast.
			const isCouponError =
				/coupon/i.test(err.message) || err.details?.code === 'COUPON_NOT_APPLICABLE'
			if (isCouponError) {
				setError('coupon_code', {
					type: 'server',
					message: mapServerCouponError(err.message)
				})
				setFocus('coupon_code')
			}
			const issue = stockIssueOf(err)
			if (issue) {
				setStockIssue(issue)
				scrollFirstInvalidIntoView()
			}
			if (isCouponError) {
				toast.error(mapServerCouponError(err.message))
			} else if (!issue) {
				// A stock shortfall is already stated under its own cart line; the toast used
				// to repeat it with the technical SKU in brackets (artboard «Чекаут: помилки»).
				toast.error(humanizeOrderError(err))
			}
		}
	})

	const onSubmit = (values: CheckoutFormValues) => {
		orderMutation.mutate(values)
	}

	const onInvalid = () => {
		scrollFirstInvalidIntoView()
	}

	const subtotal = total
	const appliedDiscountPercent =
		couponValidation && couponValidation.valid ? couponValidation.coupon.discount_percent : 0
	// The same rule the server applies at POST /orders (TD-0012, revised 2026-10-05): a coupon
	// never stacks on a promotion — on each line the larger discount wins, both taken off the
	// regular price. Previewed here so the figure the shopper sees is the one
	// `applied_discount.discount_amount` will carry.
	const previewDiscountAmount =
		appliedDiscountPercent > 0 ? couponDiscountAmount(displayItems, appliedDiscountPercent) : 0
	// For the line under the coupon field: which promo lines the coupon lifts, and which keep their sale.
	const promoLines = displayItems.filter(l => l.onPromo)
	const promoLinesLifted = promoLines.filter(
		l => couponDiscountAmount([l], appliedDiscountPercent) > 0
	).length
	const promoLinesKept = promoLines.length - promoLinesLifted
	const previewTotal = Math.max(0, Number((subtotal - previewDiscountAmount).toFixed(2)))
	// The total the server checks is the one after the coupon (owner, 2026-12-12).
	const isCodTotalOk = isCodTotalAllowed(previewTotal)
	const isCodAvailable = isCodDeliveryOk && isCodTotalOk

	// A COD pick stops being valid when the total drops under the minimum — a line removed, a
	// quantity lowered, a coupon applied. Fall back to IBAN, as a delivery change does; while the
	// cart is still loading the total is not known yet, so leave the choice alone.
	useEffect(() => {
		if (!cartReady || isLoadingCart || displayItems.length === 0) return
		if (isCodTotalOk || getValues('payment_method') !== 'COD') return
		setCodModalOpen(false)
		setValue('payment_method', 'IBAN', { shouldValidate: true })
	}, [cartReady, isLoadingCart, displayItems.length, isCodTotalOk, getValues, setValue])

	useEffect(() => {
		const onDocClick = (e: MouseEvent) => {
			const t = e.target as Node
			if (cityWrapRef.current && !cityWrapRef.current.contains(t)) setCityOpen(false)
			if (warehouseWrapRef.current && !warehouseWrapRef.current.contains(t)) {
				setWarehouseOpen(false)
			}
		}
		document.addEventListener('mousedown', onDocClick)
		return () => document.removeEventListener('mousedown', onDocClick)
	}, [])

	// Once the order is placed the cart is emptied on purpose — keep the form mounted
	// (in its busy state) instead of flashing the loader while we leave the page.
	if (!orderPlacedRef.current && (!cartReady || isLoadingCart || displayItems.length === 0)) {
		return (
			<div className='text-muted-foreground flex min-h-[40vh] items-center justify-center text-sm'>
				Завантаження…
			</div>
		)
	}

	const pending = isSubmitting || orderMutation.isPending || isRedirecting
	const normalizedCoupon = couponCode?.trim().toUpperCase() ?? ''
	const hasCouponInput = normalizedCoupon.length > 0
	const couponLooksValid = couponCodeRegex.test(normalizedCoupon)
	const hasAppliedDiscount = previewDiscountAmount > 0
	const couponValidationMessage =
		couponValidation && !couponValidation.valid
			? mapCouponReason(couponValidation.reason)
			: null
	/** A validated coupon is on the page — the three messages under the field share this gate. */
	const showCouponPreview =
		hasCouponInput && couponLooksValid && !couponValidationLoading && !!couponValidation?.valid

	return (
		<div className='mx-auto max-w-3xl px-4 py-8 md:py-12'>
			<div className='mb-8'>
				<h1 className='text-2xl font-bold tracking-tight md:text-3xl'>
					Оформлення замовлення
				</h1>
				<p className='text-muted-foreground mt-1 text-sm'>
					Перевірте дані та підтвердіть замовлення.
				</p>
			</div>

			<form onSubmit={handleSubmit(onSubmit, onInvalid)} className='space-y-8'>
				{/* Контактні дані */}
				<Card>
					<CardHeader>
						<CardTitle className='text-lg'>Контактні дані</CardTitle>
					</CardHeader>
					<CardContent className='space-y-4'>
						<div className='space-y-2'>
							<Label htmlFor='customer.name'>ПІБ</Label>
							<Input
								id='customer.name'
								autoComplete='name'
								{...register('customer.name')}
								aria-invalid={!!errors.customer?.name}
							/>
							{errors.customer?.name && (
								<p className='text-destructive text-sm'>
									{errors.customer.name.message}
								</p>
							)}
						</div>
						<div className='space-y-2'>
							<Label htmlFor='customer.phone'>Телефон</Label>
							<Input
								id='customer.phone'
								type='tel'
								placeholder='+380991234567'
								autoComplete='tel'
								{...register('customer.phone')}
								aria-invalid={!!errors.customer?.phone}
							/>
							{errors.customer?.phone && (
								<p className='text-destructive text-sm'>
									{errors.customer.phone.message}
								</p>
							)}
						</div>
						<div className='space-y-2'>
							<Label htmlFor='customer.email'>Email</Label>
							<Input
								id='customer.email'
								type='email'
								autoComplete='email'
								{...register('customer.email')}
								aria-invalid={!!errors.customer?.email}
							/>
							{errors.customer?.email && (
								<p className='text-destructive text-sm'>
									{errors.customer.email.message}
								</p>
							)}
						</div>
					</CardContent>
				</Card>

				{/* Доставка */}
				<Card>
					<CardHeader>
						<CardTitle className='text-lg'>Спосіб доставки</CardTitle>
					</CardHeader>
					<CardContent className='space-y-6'>
						<div className='grid gap-3'>
							{(['NOVA_POST', 'COURIER', 'PICKUP'] as const).map(method => (
								<label
									key={method}
									className={cn(
										'border-border hover:border-primary/40 flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors',
										deliveryMethod === method &&
											'border-primary bg-primary/5 ring-primary/20 ring-2'
									)}
								>
									<input
										type='radio'
										className='mt-1'
										value={method}
										{...register('delivery_method')}
									/>
									<div className='min-w-0 flex-1'>
										<div className='flex items-center gap-2 font-medium'>
											{method === 'NOVA_POST' && (
												<Package className='text-primary h-4 w-4 shrink-0' />
											)}
											{method === 'COURIER' && (
												<Truck className='text-primary h-4 w-4 shrink-0' />
											)}
											{method === 'PICKUP' && (
												<Store className='text-primary h-4 w-4 shrink-0' />
											)}
											{DELIVERY_METHOD_LABELS[method]}
										</div>
									</div>
								</label>
							))}
						</div>
						{errors.delivery_method && (
							<p className='text-destructive text-sm'>
								{errors.delivery_method.message}
							</p>
						)}

						{deliveryMethod === 'NOVA_POST' && (
							<div className='border-border/60 space-y-4 border-t pt-4'>
								<div className='relative space-y-2' ref={cityWrapRef}>
									<Label htmlFor='checkout-np-settlement'>Місто</Label>
									<div className='relative'>
										<MapPin className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2' />
										<Input
											id='checkout-np-settlement'
											name='np-settlement-query'
											className='pl-9'
											placeholder='Введіть щонайменше 2 символи…'
											autoComplete='off'
											autoCorrect='off'
											autoCapitalize='off'
											spellCheck={false}
											value={citySearchInput}
											onChange={e => {
												const v = e.target.value
												setCitySearchInput(v)
												setCityOpen(true)
												if (!v.trim()) {
													setValue('city_ref', '')
													setValue('city_name', '')
													setValue('warehouse_number', undefined)
													setValue('warehouse_description', '')
												}
											}}
											onFocus={() => setCityOpen(true)}
											aria-invalid={!!errors.city_ref || !!errors.city_name}
										/>
									</div>
									{(errors.city_ref || errors.city_name) && (
										<p className='text-destructive text-sm'>
											{errors.city_ref?.message || errors.city_name?.message}
										</p>
									)}
									{cityOpen && debouncedCityQuery.length >= 2 && (
										<div className='bg-popover text-popover-foreground border-border absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border shadow-md'>
											{citiesLoading ? (
												<p className='text-muted-foreground p-3 text-sm'>
													Пошук…
												</p>
											) : cities.length === 0 ? (
												<p className='text-muted-foreground p-3 text-sm'>
													Нічого не знайдено
												</p>
											) : (
												<ul className='py-1'>
													{cities.map(c => (
														<li key={c.ref}>
															<button
																type='button'
																className='hover:bg-accent block w-full px-3 py-2 text-left text-sm'
																onClick={() => {
																	setValue('city_ref', c.ref, {
																		shouldValidate: true
																	})
																	setValue(
																		'city_name',
																		c.description,
																		{ shouldValidate: true }
																	)
																	setCitySearchInput(
																		c.description
																	)
																	setValue(
																		'warehouse_number',
																		undefined
																	)
																	setValue(
																		'warehouse_description',
																		''
																	)
																	setCityOpen(false)
																}}
															>
																{c.description}
															</button>
														</li>
													))}
												</ul>
											)}
										</div>
									)}
								</div>

								<div className='space-y-2'>
									<Label>Поштомат чи відділення</Label>
									<div className='flex flex-col gap-2 sm:flex-row sm:flex-wrap'>
										{WAREHOUSE_TYPES.map(t => (
											<label
												key={t}
												className={cn(
													'border-border flex flex-1 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
													warehouseType === t &&
														'border-primary bg-primary/5'
												)}
											>
												<input
													type='radio'
													value={t}
													{...register('warehouse_type')}
												/>
												{WAREHOUSE_TYPE_LABELS[t]}
											</label>
										))}
									</div>
									{errors.warehouse_type && (
										<p className='text-destructive text-sm'>
											{errors.warehouse_type.message}
										</p>
									)}
								</div>

								<div className='relative space-y-2' ref={warehouseWrapRef}>
									<Label htmlFor='checkout-np-warehouse'>Відділення</Label>
									<div className='relative'>
										<Building2 className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2' />
										<Input
											ref={warehouseInputRef}
											id='checkout-np-warehouse'
											name='np-warehouse-query'
											className='pl-9'
											placeholder={
												cityRef
													? 'Номер, вулиця або оберіть зі списку…'
													: 'Спочатку оберіть місто'
											}
											autoComplete='off'
											autoCorrect='off'
											autoCapitalize='off'
											spellCheck={false}
											disabled={!cityRef}
											value={warehouseSearchInput}
											onChange={e => {
												const v = e.target.value
												setWarehouseSearchInput(v)
												setWarehouseOpen(true)
												if (!v.trim()) {
													setValue('warehouse_number', undefined)
													setValue('warehouse_description', '')
												}
											}}
											onFocus={() => cityRef && setWarehouseOpen(true)}
											aria-invalid={
												!!errors.warehouse_number ||
												!!errors.warehouse_description
											}
										/>
									</div>
									{(errors.warehouse_number || errors.warehouse_description) && (
										<p className='text-destructive text-sm'>
											{errors.warehouse_number?.message ||
												errors.warehouse_description?.message}
										</p>
									)}
									{warehouseOpen && cityRef && (
										<div className='bg-popover text-popover-foreground border-border absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-md border shadow-md'>
											{warehousesLoading ? (
												<p className='text-muted-foreground p-3 text-sm'>
													Завантаження…
												</p>
											) : warehouses.length === 0 ? (
												<p className='text-muted-foreground p-3 text-sm'>
													Відділень не знайдено
												</p>
											) : (
												<ul className='py-1'>
													{warehouses.map(w => (
														<li key={`${w.number}-${w.description}`}>
															<button
																type='button'
																className='hover:bg-accent block w-full px-3 py-2 text-left text-sm'
																onClick={() => {
																	setValue(
																		'warehouse_number',
																		w.number,
																		{ shouldValidate: true }
																	)
																	setValue(
																		'warehouse_description',
																		w.description,
																		{ shouldValidate: true }
																	)
																	setWarehouseSearchInput(
																		w.description
																	)
																	void trigger()
																	setWarehouseOpen(false)
																}}
															>
																{w.description}
															</button>
														</li>
													))}
												</ul>
											)}
										</div>
									)}
								</div>
							</div>
						)}

						{deliveryMethod === 'COURIER' && (
							<div className='border-border/60 grid gap-4 border-t pt-4 sm:grid-cols-2'>
								<div className='space-y-2 sm:col-span-2'>
									<Label htmlFor='courier_city_name'>Місто</Label>
									<Input
										id='courier_city_name'
										{...register('courier_city_name')}
										aria-invalid={!!errors.courier_city_name}
									/>
									{errors.courier_city_name && (
										<p className='text-destructive text-sm'>
											{errors.courier_city_name.message}
										</p>
									)}
								</div>
								<div className='space-y-2 sm:col-span-2'>
									<Label htmlFor='courier_street'>Вулиця</Label>
									<Input
										id='courier_street'
										{...register('courier_street')}
										aria-invalid={!!errors.courier_street}
									/>
									{errors.courier_street && (
										<p className='text-destructive text-sm'>
											{errors.courier_street.message}
										</p>
									)}
								</div>
								<div className='space-y-2'>
									<Label htmlFor='courier_building'>Будинок</Label>
									<Input
										id='courier_building'
										{...register('courier_building')}
										aria-invalid={!!errors.courier_building}
									/>
									{errors.courier_building && (
										<p className='text-destructive text-sm'>
											{errors.courier_building.message}
										</p>
									)}
								</div>
								<div className='space-y-2'>
									<Label htmlFor='courier_apartment'>
										Квартира (необов&apos;язково)
									</Label>
									<Input
										id='courier_apartment'
										{...register('courier_apartment')}
									/>
								</div>
							</div>
						)}
					</CardContent>
				</Card>

				{/* Оплата */}
				<Card>
					<CardHeader>
						<CardTitle className='text-lg'>Спосіб оплати</CardTitle>
					</CardHeader>
					<CardContent className='space-y-4'>
						{/* Order (owner, 2026-12-12): card, IBAN, cash on delivery, cash; MonoPay, not yet
						    available, stays last. */}
						{isLiqpayAvailable ? (
							<label
								className={cn(
									'border-border hover:border-primary/40 flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors',
									paymentMethod === 'LIQPAY' &&
										'border-primary bg-primary/5 ring-primary/20 ring-2'
								)}
							>
								<input
									type='radio'
									className='mt-1'
									value='LIQPAY'
									{...register('payment_method')}
								/>
								<CreditCard className='text-primary mt-0.5 h-5 w-5 shrink-0' />
								<div className='min-w-0 flex-1'>
									<div className='font-medium'>Оплата карткою (LiqPay)</div>
									<p className='text-muted-foreground mt-1 text-sm'>
										Оплата карткою онлайн через LiqPay (ПриватБанк). Після
										оформлення ви перейдете на захищену сторінку оплати.
									</p>
								</div>
							</label>
						) : (
							<button
								type='button'
								disabled
								className='border-border text-muted-foreground flex w-full cursor-not-allowed items-center justify-between rounded-xl border border-dashed p-4 opacity-60'
							>
								<span className='flex items-center gap-2 font-medium'>
									<CreditCard className='h-4 w-4' />
									LiqPay
								</span>
								<Badge variant='secondary'>Незабаром</Badge>
							</button>
						)}

						<label
							className={cn(
								'border-border hover:border-primary/40 flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors',
								paymentMethod === 'IBAN' &&
									'border-primary bg-primary/5 ring-primary/20 ring-2'
							)}
						>
							<input
								type='radio'
								className='mt-1'
								value='IBAN'
								{...register('payment_method')}
							/>
							<CreditCard className='text-primary mt-0.5 h-5 w-5 shrink-0' />
							<div className='min-w-0 flex-1'>
								<div className='font-medium'>Оплата на рахунок (IBAN)</div>
								<p className='text-muted-foreground mt-1 text-sm'>
									Реквізити для оплати будуть надіслані на вашу електронну пошту
									після оформлення замовлення.
								</p>
							</div>
						</label>

						<label
							className={cn(
								'flex items-start gap-3 rounded-xl border p-4 transition-colors',
								isCodAvailable
									? cn(
											'border-border hover:border-primary/40 cursor-pointer',
											paymentMethod === 'COD' &&
												'border-primary bg-primary/5 ring-primary/20 ring-2'
										)
									: 'border-border/50 text-muted-foreground cursor-not-allowed opacity-50'
							)}
						>
							<input
								type='radio'
								className='mt-1'
								value='COD'
								disabled={!isCodAvailable}
								{...codField}
								onChange={event => {
									// Remember what to fall back to before RHF stores COD,
									// so declining the dialog restores the previous choice.
									const previous = getValues('payment_method')
									codFallbackMethod.current =
										previous === 'COD' ? 'IBAN' : previous
									void codField.onChange(event)
									setCodModalOpen(true)
								}}
							/>
							<Truck className='mt-0.5 h-5 w-5 shrink-0' />
							<div className='min-w-0 flex-1'>
								<div className='font-medium'>Накладний платіж</div>
								<p className='mt-1 text-sm'>
									{isCodAvailable ? (
										<span className='text-muted-foreground'>
											Оплата при отриманні у відділенні Нової Пошти.{' '}
											<span className='text-foreground font-medium'>
												Спершу передоплата від {COD_MIN_PREPAYMENT_UAH} ₴
											</span>{' '}
											— менеджер зв'яжеться з вами й надішле реквізити.
										</span>
									) : !isCodDeliveryOk ? (
										<span className='text-muted-foreground'>
											Доступно тільки при доставці{' '}
											<span className='font-medium'>Новою Поштою</span>
										</span>
									) : (
										<span className='text-muted-foreground'>
											{COD_MIN_TOTAL_HINT} — додайте товарів ще на{' '}
											<span className='font-medium'>
												{(
													COD_MIN_ORDER_TOTAL_UAH - previewTotal
												).toLocaleString('uk-UA', {
													maximumFractionDigits: 2
												})}{' '}
												₴
											</span>
										</span>
									)}
								</p>
							</div>
						</label>
						{paymentMethod === 'COD' && !codModalOpen && (
							<div
								role='note'
								className='flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950'
							>
								<Banknote
									aria-hidden
									className='mt-0.5 h-4 w-4 shrink-0 text-amber-700'
								/>
								<p>{COD_MODAL.reminder}</p>
							</div>
						)}

						<label
							className={cn(
								'flex items-start gap-3 rounded-xl border p-4 transition-colors',
								deliveryMethod === 'PICKUP'
									? cn(
											'border-border hover:border-primary/40 cursor-pointer',
											paymentMethod === 'CASH' &&
												'border-primary bg-primary/5 ring-primary/20 ring-2'
										)
									: 'border-border/50 text-muted-foreground cursor-not-allowed opacity-50'
							)}
						>
							<input
								type='radio'
								className='mt-1'
								value='CASH'
								disabled={deliveryMethod !== 'PICKUP'}
								{...register('payment_method')}
							/>
							<Banknote className='mt-0.5 h-5 w-5 shrink-0' />
							<div className='min-w-0 flex-1'>
								<div className='font-medium'>Готівка</div>
								<p className='mt-1 text-sm'>
									{deliveryMethod === 'PICKUP' ? (
										<span className='text-muted-foreground'>
											Оплата при отриманні замовлення.
										</span>
									) : (
										<span className='text-muted-foreground'>
											Доступно тільки при{' '}
											<span className='font-medium'>
												«Спосіб доставки — самовивіз»
											</span>
										</span>
									)}
								</p>
							</div>
						</label>
						<button
							type='button'
							disabled
							className='border-border text-muted-foreground flex w-full cursor-not-allowed items-center justify-between rounded-xl border border-dashed p-4 opacity-60'
						>
							<span className='flex items-center gap-2 font-medium'>
								<CreditCard className='h-4 w-4' />
								MonoPay
							</span>
							<Badge variant='secondary'>Незабаром</Badge>
						</button>
						{errors.payment_method && (
							<p className='text-destructive text-sm'>
								{errors.payment_method.message}
							</p>
						)}
					</CardContent>
				</Card>

				{/* Купон */}
				<Card>
					<CardHeader>
						<CardTitle className='text-lg'>Купон на знижку</CardTitle>
					</CardHeader>
					<CardContent className='space-y-2'>
						<Label htmlFor='coupon_code'>Знижковий купон</Label>
						<Input
							id='coupon_code'
							placeholder='Введіть код купона'
							maxLength={10}
							autoCapitalize='characters'
							{...register('coupon_code')}
							onChange={e => {
								const sanitized = e.target.value
									.toUpperCase()
									.replace(/[^A-Z0-9]/g, '')
									.slice(0, 10)
								setValue('coupon_code', sanitized, {
									shouldValidate: true,
									shouldDirty: true
								})
								clearErrors('coupon_code')
							}}
							aria-invalid={!!errors.coupon_code}
							aria-describedby={errors.coupon_code ? 'coupon_code-error' : undefined}
						/>
						<p className='text-muted-foreground text-xs'>
							Дозволені символи: A-Z і 0-9, рівно 10 символів.
						</p>
						{hasCouponInput && !couponLooksValid && (
							<p className='text-xs text-amber-600'>
								Некоректний формат коду (потрібно рівно 10 символів A-Z0-9).
							</p>
						)}
						{hasCouponInput && couponLooksValid && couponValidationLoading && (
							<p className='text-muted-foreground text-xs'>Перевіряємо купон...</p>
						)}
						{hasCouponInput &&
							couponLooksValid &&
							!couponValidationLoading &&
							couponValidationError && (
								<p className='text-destructive text-xs'>
									Не вдалося перевірити купон. Спробуйте ще раз.
								</p>
							)}
						{hasCouponInput &&
							couponLooksValid &&
							!couponValidationLoading &&
							couponValidation &&
							couponValidation.valid && (
								<p className='text-xs text-emerald-600'>
									Купон валідний: -{couponValidation.coupon.discount_percent}% (
									{couponValidation.coupon.code})
								</p>
							)}
						{showCouponPreview &&
							promoLines.length > 0 &&
							previewDiscountAmount <= 0 && (
								<p className='text-muted-foreground text-xs'>
									Купон не дає додаткової знижки: усі товари в кошику вже на акції
									з не меншою знижкою.
								</p>
							)}
						{showCouponPreview && previewDiscountAmount > 0 && promoLinesLifted > 0 && (
							<p className='text-muted-foreground text-xs'>
								{`Для акційних товарів (${promoLinesLifted} у кошику) діє купон: −${appliedDiscountPercent}% від ціни без акції замість акційної знижки.`}
							</p>
						)}
						{showCouponPreview && previewDiscountAmount > 0 && promoLinesKept > 0 && (
							<p className='text-muted-foreground text-xs'>
								{`Акційні товари (${promoLinesKept} у кошику) лишаються за акційною ціною — їхня знижка не менша за купон.`}
							</p>
						)}
						{hasCouponInput &&
							couponLooksValid &&
							!couponValidationLoading &&
							couponValidationMessage && (
								<p className='text-xs text-amber-600'>{couponValidationMessage}</p>
							)}
						{errors.coupon_code && (
							<p id='coupon_code-error' className='text-destructive text-sm'>
								{errors.coupon_code.message}
							</p>
						)}
					</CardContent>
				</Card>

				{/* Коментар */}
				<Card>
					<CardHeader>
						<CardTitle className='text-lg'>Коментар до замовлення</CardTitle>
					</CardHeader>
					<CardContent>
						<Textarea
							placeholder='Наприклад: зателефонуйте перед відправкою…'
							rows={3}
							{...register('comment')}
						/>
					</CardContent>
				</Card>

				{/* Підсумок */}
				<Card>
					<CardHeader>
						<CardTitle className='text-lg'>Підсумок замовлення</CardTitle>
					</CardHeader>
					<CardContent className='space-y-4'>
						<ul className='space-y-3'>
							{displayItems.map(line => {
								const lineIssue =
									stockIssue?.variant_id === line.variant_id ? stockIssue : null
								return (
									<li
										key={line.variant_id}
										data-invalid={lineIssue ? '' : undefined}
										className={cn(
											'flex gap-3 border-b border-dashed pb-3 last:border-0 last:pb-0',
											lineIssue &&
												'border-destructive/40 bg-destructive/5 -mx-2 rounded-lg px-2 pt-2'
										)}
									>
										<div className='bg-muted relative h-14 w-14 shrink-0 overflow-hidden rounded-lg'>
											{line.thumbnail ? (
												<Image
													src={line.thumbnail}
													alt={line.name}
													fill
													className='object-cover'
													sizes='56px'
												/>
											) : (
												<div className='flex h-full w-full items-center justify-center'>
													<Package className='text-muted-foreground h-5 w-5' />
												</div>
											)}
										</div>
										<div className='min-w-0 flex-1'>
											<p className='line-clamp-2 text-sm font-medium'>
												{line.name}
											</p>
											<div className='mt-1 flex items-center gap-2'>
												<div className='border-border bg-card flex items-center overflow-hidden rounded-md border shadow-xs'>
													<button
														type='button'
														onClick={() =>
															applyQuantity(
																line.variant_id,
																line.quantity - 1,
																line.stock
															)
														}
														disabled={line.quantity <= 1}
														className='bg-muted text-foreground hover:bg-muted/80 flex h-6 w-6 items-center justify-center transition-colors disabled:opacity-40'
														aria-label='Зменшити кількість'
													>
														<Minus className='h-3 w-3' />
													</button>
													<input
														type='number'
														min={1}
														step={1}
														value={line.quantity}
														onChange={e => {
															const next = Number(e.target.value)
															if (!Number.isFinite(next)) return
															applyQuantity(
																line.variant_id,
																next,
																line.stock
															)
														}}
														className='w-11 border-x border-zinc-300 bg-white text-center text-xs font-medium text-black outline-none'
														aria-label='Кількість'
													/>
													<button
														type='button'
														onClick={() =>
															applyQuantity(
																line.variant_id,
																line.quantity + 1,
																line.stock
															)
														}
														className='bg-muted text-foreground hover:bg-muted/80 flex h-6 w-6 items-center justify-center transition-colors'
														aria-label='Збільшити кількість'
													>
														<Plus className='h-3 w-3' />
													</button>
												</div>
												<p className='text-muted-foreground text-xs'>
													× {line.price.toLocaleString('uk-UA')} ₴
												</p>
											</div>
											{lineIssue && (
												<div
													role='alert'
													className='text-destructive mt-1.5 space-y-1.5 text-xs'
												>
													<p className='flex items-start gap-1.5'>
														<AlertTriangle
															className='mt-0.5 h-3.5 w-3.5 shrink-0'
															aria-hidden
														/>
														<span>
															{lineIssue.available > 0
																? `Доступно лише ${lineIssue.available} шт. — зменште кількість, щоб оформити замовлення`
																: 'Товар закінчився — приберіть його з кошика, щоб оформити замовлення'}
														</span>
													</p>
													{lineIssue.available === 0 && (
														<Button
															type='button'
															variant='outline'
															size='sm'
															onClick={() =>
																removeLine(line.variant_id)
															}
														>
															Прибрати з кошика
														</Button>
													)}
												</div>
											)}
										</div>
										<p
											className={cn(
												'text-sm font-semibold whitespace-nowrap',
												lineIssue && 'text-destructive'
											)}
										>
											{(line.price * line.quantity).toLocaleString('uk-UA')} ₴
										</p>
									</li>
								)
							})}
						</ul>
						<div className='space-y-2 rounded-lg border p-3'>
							{hasAppliedDiscount && (
								<>
									<div className='flex items-center justify-between text-sm'>
										<span className='text-muted-foreground'>Підсумок</span>
										<span>{subtotal.toLocaleString('uk-UA')} ₴</span>
									</div>
									<div className='flex items-center justify-between text-sm'>
										<span className='text-muted-foreground'>
											Знижка за купоном
										</span>
										<span>
											-{previewDiscountAmount.toLocaleString('uk-UA')} ₴ (
											{appliedDiscountPercent}%)
										</span>
									</div>
								</>
							)}
							<div
								className={cn(
									'flex items-center justify-between text-lg font-bold',
									hasAppliedDiscount && 'border-t pt-2'
								)}
							>
								<span>Фінальна ціна</span>
								<span className='text-primary'>
									{previewTotal.toLocaleString('uk-UA')} ₴
								</span>
							</div>
						</div>
						<Button
							type='submit'
							className='w-full'
							size='lg'
							disabled={pending || !isValid}
						>
							{pending ? 'Відправка…' : 'Замовити'}
						</Button>
						<p className='text-muted-foreground text-center text-xs'>
							Оформлюючи замовлення, ви підтверджуєте коректність введених даних та
							погоджуєтесь з умовами{' '}
							<Link
								href={UI_URLS.OFFER}
								className='hover:text-foreground underline underline-offset-4'
							>
								Публічної оферти
							</Link>
							.
						</p>
					</CardContent>
				</Card>
			</form>

			<div className='mt-8 text-center'>
				<Link
					href={UI_URLS.CATALOG.ROOT}
					className='text-muted-foreground hover:text-foreground text-sm underline-offset-4 hover:underline'
				>
					Повернутися до каталогу
				</Link>
			</div>

			<Dialog
				open={codModalOpen}
				onOpenChange={open => (open ? setCodModalOpen(true) : declineCod())}
			>
				<DialogContent>
					{/* Clear of the ✕ in the corner; symmetric on mobile, where the header is centred. */}
					<DialogHeader className='px-8 sm:pr-8 sm:pl-0'>
						<DialogTitle className='text-xl'>{COD_MODAL.title}</DialogTitle>
						<DialogDescription>{COD_MODAL.description}</DialogDescription>
					</DialogHeader>
					<div
						role='note'
						className='flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950'
					>
						<Banknote aria-hidden className='mt-0.5 h-5 w-5 shrink-0 text-amber-700' />
						<p className='text-sm font-medium'>{COD_MODAL.warning}</p>
					</div>
					<ol className='space-y-2 text-sm'>
						{COD_MODAL.steps.map((step, index) => (
							<li key={step} className='flex gap-3'>
								<span
									aria-hidden
									className='bg-primary/10 text-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold'
								>
									{index + 1}
								</span>
								<span className='pt-0.5'>{step}</span>
							</li>
						))}
					</ol>
					<p className='text-muted-foreground text-xs'>{COD_MODAL.why}</p>
					<DialogFooter>
						{/* Two equal halves across the dialog, not a cluster on the right. */}
						<Button
							type='button'
							variant='outline'
							className='sm:flex-1'
							onClick={declineCod}
						>
							{COD_MODAL.cancel}
						</Button>
						<Button
							type='button'
							className='sm:flex-1'
							onClick={() => setCodModalOpen(false)}
						>
							{COD_MODAL.confirm}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	)
}
