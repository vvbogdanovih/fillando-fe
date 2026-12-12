import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ImgHTMLAttributes } from 'react'
import toast from 'react-hot-toast'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UI_URLS } from '@/common/constants'
import { useCartStore, type CartItem } from '@/common/store/useCartStore'
import { CheckoutPage } from './CheckoutPage'
import {
	createOrder,
	fetchActivePaymentProvider,
	fetchNovaPostCities,
	fetchNovaPostWarehouses,
	initLiqpayCheckout,
	validateCouponCode
} from './checkout.api'
import { submitLiqpayForm } from './liqpay.utils'
import { trackBeginCheckout } from '@/common/lib/ga4-events'

// `vi.mock` factories are hoisted above imports, so anything they close over must be hoisted too.
const { routerPush, routerReplace, GUEST_ITEM, authState, cartPersist } = vi.hoisted(() => {
	// Stand-in for the zustand `persist` API of the cart store. Tests flip `hydrated` and fire
	// the finish-hydration listeners the way `useCartStore.persist.rehydrate()` does in Providers.
	let hydrated = true
	const listeners = new Set<() => void>()
	return {
		routerPush: vi.fn(),
		routerReplace: vi.fn(),
		GUEST_ITEM: {
			variant_id: 'variant-1',
			quantity: 1,
			_meta: { name: 'PLA 1.75 чорний', price: 700, thumbnail: null, slug: 'pla-175-black' }
		},
		authState: { user: null as null | Record<string, unknown> },
		cartPersist: {
			hasHydrated: () => hydrated,
			onFinishHydration: (cb: () => void) => {
				listeners.add(cb)
				return () => {
					listeners.delete(cb)
				}
			},
			setHydrated: (value: boolean) => {
				hydrated = value
			},
			/** What `rehydrate()` does last: mark the store hydrated, then notify subscribers. */
			finishHydration: () => {
				hydrated = true
				listeners.forEach(cb => cb())
			},
			reset: () => {
				hydrated = true
				listeners.clear()
			}
		}
	}
})

vi.mock('@/common/lib/ga4-events', () => ({ trackBeginCheckout: vi.fn() }))
vi.mock('next/image', () => ({
	default: (props: ImgHTMLAttributes<HTMLImageElement>) => (
		<img {...props} alt={props.alt ?? ''} />
	)
}))

vi.mock('next/navigation', () => ({
	useRouter: () => ({ replace: routerReplace, push: routerPush })
}))

vi.mock('react-hot-toast', () => ({
	default: { error: vi.fn(), success: vi.fn() }
}))

vi.mock('@/common/store/useAuthStore', () => ({
	useAuthStore: (selector: (state: typeof authState) => unknown) => selector(authState)
}))

// A real in-memory zustand store rather than a static selector stub: `clearAfterOrder`
// must actually empty the cart and re-render the page, because the redirect race under
// test ("cart emptied → bounce to catalog") only exists when the store really changes.
vi.mock('@/common/store/useCartStore', async () => {
	const { create } = await import('zustand')
	const useCartStore = create<{
		items: CartItem[]
		guestItems: (typeof GUEST_ITEM)[]
		isLoading: boolean
		hasFetched: boolean
		clearAfterOrder: () => Promise<void>
		updateQuantity: () => Promise<void>
		setGuestItemQuantity: () => void
		removeItem: () => Promise<void>
		removeGuestItem: () => void
	}>(set => ({
		items: [],
		guestItems: [GUEST_ITEM],
		isLoading: false,
		hasFetched: false,
		clearAfterOrder: vi.fn(async () => set({ guestItems: [] })),
		updateQuantity: vi.fn(async () => {}),
		setGuestItemQuantity: vi.fn(),
		removeItem: vi.fn(async () => {}),
		removeGuestItem: vi.fn()
	}))
	// The real store is a persist store; CheckoutPage gates its empty-cart redirect on hydration
	// (and, for a logged-in user, on the first server cart response — `hasFetched`).
	Object.assign(useCartStore, {
		persist: {
			hasHydrated: cartPersist.hasHydrated,
			onFinishHydration: cartPersist.onFinishHydration
		}
	})
	return { useCartStore }
})

vi.mock('./checkout.api', () => ({
	createOrder: vi.fn(),
	initLiqpayCheckout: vi.fn(),
	fetchActivePaymentProvider: vi.fn(async () => null),
	fetchNovaPostCities: vi.fn(async () => []),
	fetchNovaPostWarehouses: vi.fn(async () => []),
	validateCouponCode: vi.fn()
}))

vi.mock('./liqpay.utils', () => ({
	submitLiqpayForm: vi.fn()
}))

const LIQPAY_CHECKOUT = {
	data: 'signed-payload',
	signature: 'signature',
	action_url: 'https://www.liqpay.ua/api/3/checkout'
}

const renderCheckout = () => {
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	return render(
		<QueryClientProvider client={client}>
			<CheckoutPage />
		</QueryClientProvider>
	)
}

const codRadio = () => screen.getByRole('radio', { name: /Накладний платіж/ })
/** Agree to the COD terms. */
const agreeToCod = async () => {
	fireEvent.click(await screen.findByRole('button', { name: 'Так, внесу передоплату' }))
}
const deliveryRadio = (name: RegExp) => screen.getByRole('radio', { name })
const submitButton = () => screen.getByRole('button', { name: /Замовити|Відправка/ })
const clearAfterOrderMock = () => vi.mocked(useCartStore.getState().clearAfterOrder)
const removeGuestItemMock = () => vi.mocked(useCartStore.getState().removeGuestItem)

/** Minimal valid form: contact details + self-pickup (no Nova Post city/warehouse pickers). */
const fillPickupOrder = () => {
	fireEvent.change(screen.getByLabelText('ПІБ'), { target: { value: 'Тест Тестенко' } })
	fireEvent.change(screen.getByLabelText('Телефон'), { target: { value: '+380991234567' } })
	fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'test@example.com' } })
	fireEvent.click(deliveryRadio(/Самовивіз/))
}

const submitOrder = async () => {
	await waitFor(() => expect(submitButton()).toBeEnabled())
	fireEvent.click(submitButton())
}

const selectLiqpay = async () => {
	fireEvent.click(await screen.findByRole('radio', { name: /Оплата карткою \(LiqPay\)/ }))
}

beforeEach(() => {
	// `resetAllMocks` also restores the implementations passed to `vi.fn(impl)` above,
	// so a per-test `mockResolvedValue` never leaks into the next test.
	vi.resetAllMocks()
	authState.user = null
	cartPersist.reset()
	useCartStore.setState({
		items: [],
		guestItems: [GUEST_ITEM],
		isLoading: false,
		hasFetched: false
	})
})

// vitest runs without `globals`, so RTL's automatic cleanup is not registered.
afterEach(cleanup)

describe('CheckoutPage — аналітика (F12)', () => {
	it('reports begin_checkout once with the SKU as item id, never the variant id', async () => {
		useCartStore.setState({
			guestItems: [
				{ ...GUEST_ITEM, _meta: { ...GUEST_ITEM._meta, sku: 'FL-000001' } },
				// A line stored before lines kept their SKU: named, but no made-up id.
				{ ...GUEST_ITEM, variant_id: 'variant-2', quantity: 2 }
			]
		})
		renderCheckout()

		await waitFor(() => expect(trackBeginCheckout).toHaveBeenCalledTimes(1))
		expect(trackBeginCheckout).toHaveBeenCalledWith({
			value: 2100,
			items: [
				{ item_id: 'FL-000001', item_name: 'PLA 1.75 чорний', price: 700, quantity: 1 },
				{ item_name: 'PLA 1.75 чорний', price: 700, quantity: 2 }
			]
		})
	})
})

describe('CheckoutPage — накладний платіж', () => {
	it('lists the payment methods card first, then IBAN, cash on delivery and cash (owner, 2026-12-12)', async () => {
		vi.mocked(fetchActivePaymentProvider).mockResolvedValue({ provider: 'LIQPAY' })
		renderCheckout()

		await screen.findByRole('radio', { name: /Оплата карткою \(LiqPay\)/ })
		const payment = ['LIQPAY', 'IBAN', 'COD', 'CASH']
		const order = screen
			.getAllByRole('radio')
			.map(radio => (radio as HTMLInputElement).value)
			.filter(value => payment.includes(value))
		expect(order).toEqual(payment)
	})

	it('asks for confirmation before selecting COD and keeps it after agreeing', async () => {
		renderCheckout()

		fireEvent.click(codRadio())

		const dialog = await screen.findByRole('dialog')
		expect(dialog).toHaveTextContent('щонайменше 200 ₴')
		expect(dialog).toHaveTextContent('без неї відправити замовлення не зможемо')

		await agreeToCod()

		await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
		expect(codRadio()).toBeChecked()
	})

	it('keeps a prepayment reminder next to the payment choice once COD is agreed', async () => {
		renderCheckout()

		fireEvent.click(codRadio())
		await agreeToCod()

		expect(
			await screen.findByText(/посилку відправимо після передоплати від 200 ₴/)
		).toBeInTheDocument()
	})

	it('restores the previous payment method when the conditions are declined', async () => {
		renderCheckout()

		const ibanRadio = screen.getByRole('radio', { name: /Оплата на рахунок/ })
		expect(ibanRadio).toBeChecked()

		fireEvent.click(codRadio())
		fireEvent.click(await screen.findByRole('button', { name: 'Обрати інший спосіб оплати' }))

		await waitFor(() => expect(codRadio()).not.toBeChecked())
		expect(ibanRadio).toBeChecked()
	})

	it('keeps COD selected when switching between the two Nova Post deliveries', async () => {
		renderCheckout()

		fireEvent.click(codRadio())
		await agreeToCod()
		await waitFor(() => expect(codRadio()).toBeChecked())

		fireEvent.click(deliveryRadio(/Кур'єр Нова Пошта/))

		await waitFor(() => expect(deliveryRadio(/Кур'єр Нова Пошта/)).toBeChecked())
		expect(codRadio()).toBeChecked()
	})

	it('disables COD and falls back to IBAN on self-pickup', async () => {
		renderCheckout()

		fireEvent.click(codRadio())
		await agreeToCod()
		await waitFor(() => expect(codRadio()).toBeChecked())

		fireEvent.click(deliveryRadio(/Самовивіз/))

		await waitFor(() => expect(codRadio()).toBeDisabled())
		expect(codRadio()).not.toBeChecked()
		expect(screen.getByRole('radio', { name: /Оплата на рахунок/ })).toBeChecked()
	})
})

describe('CheckoutPage — оформлення замовлення', () => {
	it('creates the order, clears the cart and goes to the success page without bouncing to the catalog', async () => {
		vi.mocked(createOrder).mockResolvedValue({ order_number: 'FO-0000123', total_price: 700 })

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		await waitFor(() => expect(routerPush).toHaveBeenCalledTimes(1))

		expect(createOrder).toHaveBeenCalledTimes(1)
		expect(createOrder).toHaveBeenCalledWith(
			expect.objectContaining({
				items: [{ variant_id: 'variant-1', quantity: 1 }],
				delivery_method: 'PICKUP',
				payment_method: 'IBAN',
				customer: {
					name: 'Тест Тестенко',
					phone: '+380991234567',
					email: 'test@example.com'
				},
				// The banner was never answered: the answer goes with the order, and nothing else.
				attribution: { consent: 'unknown' }
			})
		)
		expect(clearAfterOrderMock()).toHaveBeenCalledTimes(1)

		const url = routerPush.mock.calls[0][0] as string
		expect(url.startsWith('/checkout/success?')).toBe(true)
		expect(url).toContain('order=FO-0000123')
		expect(url).toContain('payment=IBAN')

		// The cart is now empty, but that must not trigger the empty-cart redirect nor
		// swap the form for the loader while we are leaving the page.
		expect(useCartStore.getState().guestItems).toEqual([])
		expect(routerReplace).not.toHaveBeenCalled()
		expect(screen.queryByText('Завантаження…')).not.toBeInTheDocument()
		expect(submitButton()).toBeDisabled()
	})

	it('hands the browser over to LiqPay after the cart is cleared, without redirecting to the catalog', async () => {
		vi.mocked(fetchActivePaymentProvider).mockResolvedValue({ provider: 'LIQPAY' })
		vi.mocked(createOrder).mockResolvedValue({
			order_number: 'FO-0000123',
			payment_access_token: 'a'.repeat(32)
		})
		vi.mocked(initLiqpayCheckout).mockResolvedValue(LIQPAY_CHECKOUT)

		renderCheckout()
		fillPickupOrder()
		await selectLiqpay()
		await submitOrder()

		await waitFor(() =>
			expect(submitLiqpayForm).toHaveBeenCalledWith(
				LIQPAY_CHECKOUT.action_url,
				LIQPAY_CHECKOUT.data,
				LIQPAY_CHECKOUT.signature
			)
		)

		expect(initLiqpayCheckout).toHaveBeenCalledWith('FO-0000123')
		expect(clearAfterOrderMock()).toHaveBeenCalledTimes(1)
		expect(clearAfterOrderMock().mock.invocationCallOrder[0]).toBeLessThan(
			vi.mocked(submitLiqpayForm).mock.invocationCallOrder[0]
		)
		expect(routerPush).not.toHaveBeenCalled()
		expect(routerReplace).not.toHaveBeenCalled()
		expect(screen.queryByText('Завантаження…')).not.toBeInTheDocument()
		expect(submitButton()).toBeDisabled()
		expect(submitButton()).toHaveTextContent('Відправка…')
	})

	it('falls back to the success page with the access token when LiqPay init fails', async () => {
		vi.mocked(fetchActivePaymentProvider).mockResolvedValue({ provider: 'LIQPAY' })
		vi.mocked(createOrder).mockResolvedValue({
			order_number: 'FO-0000123',
			payment_access_token: 'a'.repeat(32)
		})
		vi.mocked(initLiqpayCheckout).mockRejectedValue(new Error('LiqPay unavailable'))

		renderCheckout()
		fillPickupOrder()
		await selectLiqpay()
		await submitOrder()

		await waitFor(() => expect(routerPush).toHaveBeenCalledTimes(1))

		// The cart is cleared only once we know whether LiqPay could be opened.
		expect(clearAfterOrderMock()).toHaveBeenCalledTimes(1)
		expect(clearAfterOrderMock().mock.invocationCallOrder[0]).toBeGreaterThan(
			vi.mocked(initLiqpayCheckout).mock.invocationCallOrder[0]
		)

		const url = routerPush.mock.calls[0][0] as string
		expect(url.startsWith('/checkout/success?')).toBe(true)
		expect(url).toContain('order=FO-0000123')
		expect(url).toContain('payment=LIQPAY')
		expect(url).toContain(`token=${'a'.repeat(32)}`)

		expect(submitLiqpayForm).not.toHaveBeenCalled()
		expect(routerReplace).not.toHaveBeenCalled()
		expect(toast.error).toHaveBeenCalledWith(
			expect.stringContaining('не вдалося відкрити сторінку оплати')
		)
	})

	it('pins a server coupon error to the coupon field, translated', async () => {
		vi.mocked(createOrder).mockRejectedValue(new Error('Invalid coupon code'))

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		const fieldError = await screen.findByText('Купон не знайдено або він неактивний')
		expect(fieldError).toHaveAttribute('id', 'coupon_code-error')

		const couponInput = screen.getByLabelText('Знижковий купон')
		expect(couponInput).toHaveAttribute('aria-invalid', 'true')
		expect(couponInput).toHaveAttribute('aria-describedby', 'coupon_code-error')
		expect(couponInput).toHaveFocus()

		expect(toast.error).toHaveBeenCalledWith('Купон не знайдено або він неактивний')
		expect(clearAfterOrderMock()).not.toHaveBeenCalled()
		expect(routerPush).not.toHaveBeenCalled()
	})

	it('shows non-coupon server errors as a toast only, never on the coupon field', async () => {
		// A Ukrainian server sentence is specific and is trusted as it stands.
		const serverMessage = 'Накладний платіж недоступний для обраного способу доставки'
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error(serverMessage), { status: 400 })
		)

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		await waitFor(() => expect(toast.error).toHaveBeenCalledWith(serverMessage))

		expect(document.getElementById('coupon_code-error')).toBeNull()
		expect(screen.queryByText(serverMessage)).not.toBeInTheDocument()
		expect(screen.getByLabelText('Знижковий купон')).not.toHaveAttribute('aria-invalid', 'true')
		expect(clearAfterOrderMock()).not.toHaveBeenCalled()
		// The form is usable again for another attempt.
		expect(submitButton()).toBeEnabled()
	})

	it('pins a stock shortfall under its own cart line only — no duplicate toast with the SKU', async () => {
		const serverMessage =
			'Доступно лише 3 шт. (FL-000001) — зменште кількість, щоб оформити замовлення'
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error(serverMessage), {
				status: 409,
				details: { code: 'INSUFFICIENT_STOCK', variant_id: 'variant-1', available: 3 }
			})
		)

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		const lineError = await screen.findByRole('alert')
		expect(lineError).toHaveTextContent(/Доступно лише 3 шт\./)
		expect(lineError.closest('li')).toHaveAttribute('data-invalid')
		// The inline message is the whole message: the artboard's «Стане» state has no toast.
		expect(toast.error).not.toHaveBeenCalled()
		expect(document.getElementById('coupon_code-error')).toBeNull()
		expect(clearAfterOrderMock()).not.toHaveBeenCalled()
	})

	it('offers to drop a sold-out line instead of asking for a quantity that cannot go lower', async () => {
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error('Доступно лише 0 шт. (FL-000001) — зменште кількість'), {
				status: 409,
				details: { code: 'INSUFFICIENT_STOCK', variant_id: 'variant-1', available: 0 }
			})
		)

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		const lineError = await screen.findByRole('alert')
		expect(lineError).toHaveTextContent('Товар закінчився — приберіть його з кошика')
		expect(lineError).not.toHaveTextContent('зменште кількість')

		fireEvent.click(screen.getByRole('button', { name: 'Прибрати з кошика' }))

		expect(removeGuestItemMock()).toHaveBeenCalledWith('variant-1')
	})

	it('translates an archived variant by its code instead of relaying the English sentence', async () => {
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error('Variant FL-000123 is not available'), {
				status: 400,
				details: {
					code: 'VARIANT_NOT_AVAILABLE',
					variant_id: 'variant-1',
					sku: 'FL-000123'
				}
			})
		)

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				'Цього товару вже немає у продажу. Приберіть його з кошика, щоб оформити замовлення.'
			)
		)
	})

	it('still explains a code-less 400 in Ukrainian (backend without the code yet)', async () => {
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error('Variant FL-000123 is not available'), { status: 400 })
		)

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				'Не вдалося оформити замовлення: у кошику є товар, якого вже немає у продажу. Оновіть кошик і спробуйте ще раз.'
			)
		)
		expect(toast.error).not.toHaveBeenCalledWith('Variant FL-000123 is not available')
	})

	it('does not relay an unknown server failure in English', async () => {
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error('Internal server error'), { status: 500 })
		)

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				'Сервер тимчасово не відповідає. Спробуйте ще раз за хвилину.'
			)
		)
		expect(toast.error).not.toHaveBeenCalledWith('Internal server error')
	})

	it('explains rate limiting instead of echoing the raw 429 message', async () => {
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error('ThrottlerException: Too Many Requests'), { status: 429 })
		)

		renderCheckout()
		fillPickupOrder()
		await submitOrder()

		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				'Занадто багато спроб. Зачекайте хвилину і спробуйте ще раз.'
			)
		)
		expect(document.getElementById('coupon_code-error')).toBeNull()
	})
})

describe('CheckoutPage — готовність кошика (cartReady)', () => {
	const USER = {
		id: 'u1',
		role: 'USER',
		email: 'user@example.com',
		name: 'Юзер Тестовий',
		picture: null,
		phone: null
	}
	const SERVER_ITEM: CartItem = {
		variant_id: 'variant-2',
		quantity: 2,
		added_at: '2026-09-01T00:00:00.000Z',
		variant: {
			name: 'PETG 1.75 білий',
			slug: 'petg-175-white',
			price: 650,
			stock: 10,
			thumbnail: null,
			v_value: null
		}
	}

	const loader = () => screen.queryByText('Завантаження…')
	const heading = () => screen.queryByRole('heading', { name: 'Оформлення замовлення' })

	it('guest: shows the loader and does not redirect before the persisted cart is hydrated', () => {
		cartPersist.setHydrated(false)
		useCartStore.setState({ guestItems: [] })

		renderCheckout()

		expect(loader()).toBeInTheDocument()
		expect(heading()).not.toBeInTheDocument()
		expect(routerReplace).not.toHaveBeenCalled()

		// Providers' rehydrate(): the persisted items land, then the finish-hydration listeners fire.
		act(() => {
			useCartStore.setState({ guestItems: [GUEST_ITEM] })
			cartPersist.finishHydration()
		})

		expect(heading()).toBeInTheDocument()
		expect(screen.getByText(GUEST_ITEM._meta.name)).toBeInTheDocument()
		expect(loader()).not.toBeInTheDocument()
		expect(routerReplace).not.toHaveBeenCalled()
	})

	it('guest: redirects to the catalogue only once hydration confirms the cart is empty', () => {
		cartPersist.setHydrated(false)
		useCartStore.setState({ guestItems: [] })

		renderCheckout()

		expect(loader()).toBeInTheDocument()
		expect(routerReplace).not.toHaveBeenCalled()

		act(() => {
			cartPersist.finishHydration()
		})

		expect(routerReplace).toHaveBeenCalledTimes(1)
		expect(routerReplace).toHaveBeenCalledWith(UI_URLS.CATALOG.ROOT)
		expect(loader()).toBeInTheDocument()
	})

	it('logged in: waits for the first server cart response before treating the cart as empty', () => {
		authState.user = USER
		useCartStore.setState({ items: [], isLoading: false, hasFetched: false })

		renderCheckout()

		// Hydrated, but `items` is [] only because fetchCart() has not answered yet.
		expect(loader()).toBeInTheDocument()
		expect(routerReplace).not.toHaveBeenCalled()

		act(() => {
			useCartStore.setState({ hasFetched: true })
		})

		expect(routerReplace).toHaveBeenCalledTimes(1)
		expect(routerReplace).toHaveBeenCalledWith(UI_URLS.CATALOG.ROOT)
	})

	it('logged in: renders the form once the server cart has been fetched with items', () => {
		authState.user = USER
		useCartStore.setState({ items: [SERVER_ITEM], hasFetched: true })

		renderCheckout()

		expect(heading()).toBeInTheDocument()
		expect(screen.getByText(SERVER_ITEM.variant.name)).toBeInTheDocument()
		expect(loader()).not.toBeInTheDocument()
		expect(routerReplace).not.toHaveBeenCalled()
	})
})

describe('CheckoutPage — купон і акційні товари (TD-0012)', () => {
	const PROMO_GUEST_ITEM = {
		variant_id: 'variant-2',
		quantity: 1,
		_meta: {
			name: 'PETG 1.75 білий',
			price: 600,
			sale_price: 540,
			promo_ends_at: null,
			thumbnail: null,
			slug: 'petg-175-white'
		}
	} as unknown as typeof GUEST_ITEM

	const applyCoupon = async (percent: number) => {
		vi.mocked(validateCouponCode).mockResolvedValue({
			valid: true,
			coupon: { code: 'ABCDEFGH10', discount_percent: percent }
		} as never)
		fireEvent.change(screen.getByLabelText('Знижковий купон'), {
			target: { value: 'ABCDEFGH10' }
		})
		await screen.findByText(/Купон валідний/)
	}

	it('leaves a promo line the coupon does not beat at its sale price and says so', async () => {
		useCartStore.setState({ guestItems: [GUEST_ITEM, PROMO_GUEST_ITEM] })
		renderCheckout()

		await applyCoupon(10)

		// 10 % of the 700 ₴ regular line; the 600 → 540 line already saves 10 %, so nothing more.
		expect(
			screen.getByText(
				'Акційні товари (1 у кошику) лишаються за акційною ціною — їхня знижка не менша за купон.'
			)
		).toBeInTheDocument()
		expect(screen.getByText('Знижка за купоном')).toBeInTheDocument()
		expect(screen.getByText(/-70 ₴ \(10%\)/)).toBeInTheDocument()
		expect(screen.getByText(/1\s?170 ₴/)).toBeInTheDocument()
	})

	it('lifts a promo line to the coupon percent of the regular price when the coupon is larger — never stacked', async () => {
		useCartStore.setState({ guestItems: [GUEST_ITEM, PROMO_GUEST_ITEM] })
		renderCheckout()

		await applyCoupon(15)

		// Regular line: 15 % of 700 = 105. Promo line: 15 % of 600 is 90, the sale gave 60 → 30 more.
		// Subtotal stays 1 240 (sale prices); 1 240 − 135 = 1 105.
		expect(
			screen.getByText(
				'Для акційних товарів (1 у кошику) діє купон: −15% від ціни без акції замість акційної знижки.'
			)
		).toBeInTheDocument()
		expect(screen.getByText(/-135 ₴ \(15%\)/)).toBeInTheDocument()
		expect(screen.getByText(/1\s?105 ₴/)).toBeInTheDocument()
	})

	it('explains that a coupon buys nothing when every line is on a sale at least as large', async () => {
		useCartStore.setState({ guestItems: [PROMO_GUEST_ITEM] })
		renderCheckout()

		await applyCoupon(10)

		expect(
			screen.getByText(
				'Купон не дає додаткової знижки: усі товари в кошику вже на акції з не меншою знижкою.'
			)
		).toBeInTheDocument()
		expect(screen.queryByText(/^Знижка/)).not.toBeInTheDocument()
		// The line is priced at the sale price everywhere it appears (unit price, line total).
		expect(screen.getAllByText('540 ₴').length).toBeGreaterThan(0)
	})

	it('applies a larger coupon to an all-promo cart, measured from the regular price', async () => {
		useCartStore.setState({ guestItems: [PROMO_GUEST_ITEM] })
		renderCheckout()

		await applyCoupon(15)

		// 600 − 15 % = 510: the 540 sale price minus the 30 the coupon adds.
		expect(screen.getByText(/-30 ₴ \(15%\)/)).toBeInTheDocument()
		expect(screen.getByText('510 ₴')).toBeInTheDocument()
		expect(screen.queryByText(/Купон не дає додаткової знижки/)).not.toBeInTheDocument()
	})

	it('still sends the coupon the page said cannot apply — the server decides, and its refusal lands under the field', async () => {
		useCartStore.setState({ guestItems: [PROMO_GUEST_ITEM] })
		vi.mocked(createOrder).mockRejectedValue(
			Object.assign(new Error('Купон не діє: усі товари в кошику вже зі знижкою'), {
				details: { code: 'COUPON_NOT_APPLICABLE' }
			})
		)
		renderCheckout()
		await applyCoupon(10)
		fillPickupOrder()
		await submitOrder()

		await waitFor(() => expect(createOrder).toHaveBeenCalledTimes(1))
		// The local preview is a guess from a localStorage snapshot; the coupon is the server's
		// to accept or refuse, so it is never dropped on the way out.
		const body = vi.mocked(createOrder).mock.calls[0][0] as Record<string, unknown>
		expect(body).toHaveProperty('coupon_code')
		// Under the field, not only as the preview line that was already there.
		await waitFor(() =>
			expect(document.getElementById('coupon_code-error')).toHaveTextContent(
				'Купон не діє: усі товари в кошику вже зі знижкою'
			)
		)
	})

	it('prices a guest line at the regular price once its promotion has run out', () => {
		useCartStore.setState({
			guestItems: [
				{
					...PROMO_GUEST_ITEM,
					_meta: { ...PROMO_GUEST_ITEM._meta, promo_ends_at: '2020-01-01T00:00:00.000Z' }
				} as unknown as typeof GUEST_ITEM
			]
		})
		renderCheckout()
		expect(screen.getAllByText('600 ₴').length).toBeGreaterThan(0)
		expect(screen.queryByText('540 ₴')).not.toBeInTheDocument()
	})
})

describe('CheckoutPage — поштомат чи відділення', () => {
	const pickCity = async () => {
		vi.mocked(fetchNovaPostCities).mockResolvedValue([
			{ ref: 'city-1', description: 'Бровари' }
		])
		fireEvent.change(screen.getByLabelText('Місто'), { target: { value: 'Бров' } })
		fireEvent.click(await screen.findByRole('button', { name: 'Бровари' }))
	}

	it('offers two choices — a buyer is never asked whether a branch is a post or a cargo one', () => {
		renderCheckout()

		expect(screen.getByRole('radio', { name: 'Поштомат (до 20 кг)' })).toBeChecked()
		expect(screen.getByRole('radio', { name: 'Відділення' })).not.toBeChecked()
		expect(screen.queryByRole('radio', { name: /Поштове|Вантажне/ })).not.toBeInTheDocument()
	})

	it('lists post and cargo branches together under «Відділення»', async () => {
		vi.mocked(fetchNovaPostWarehouses).mockImplementation(async (_city, type) =>
			type === 'BRANCH'
				? [
						{ number: 1, description: 'Відділення №1: вул. Київська, 1' },
						{ number: 3, description: 'Відділення №3 (до 30 кг): вул. Гагаріна, 9' }
					]
				: []
		)
		renderCheckout()
		await pickCity()

		fireEvent.click(screen.getByRole('radio', { name: 'Відділення' }))
		fireEvent.focus(screen.getByRole('textbox', { name: 'Відділення' }))

		expect(
			await screen.findByRole('button', { name: 'Відділення №1: вул. Київська, 1' })
		).toBeInTheDocument()
		expect(
			screen.getByRole('button', { name: 'Відділення №3 (до 30 кг): вул. Гагаріна, 9' })
		).toBeInTheDocument()
		expect(fetchNovaPostWarehouses).toHaveBeenLastCalledWith('city-1', 'BRANCH', undefined)
	})
})
