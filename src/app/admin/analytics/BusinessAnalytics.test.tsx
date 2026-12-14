import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { BusinessAnalytics } from './BusinessAnalytics'
import { businessApi, type BusinessData } from './business.api'
import { parseDaily, parseProducts } from './google-csv'
import { summarize } from './business.utils'
import { periodForPreset } from './analytics.utils'

const replace = vi.fn()
vi.mock('next/navigation', () => ({
	useRouter: () => ({ replace }),
	usePathname: () => '/admin',
	useSearchParams: () => new URLSearchParams('from=2025-11-30&to=2025-12-01')
}))
vi.mock('./business.api', () => ({ businessApi: { get: vi.fn(), saveAds: vi.fn() } }))
afterEach(() => {
	cleanup()
	vi.clearAllMocks()
})

const period = { from: '2025-11-30', to: '2025-12-01' }
const data: BusinessData = {
	customers: 1,
	returning_customers: 1,
	sales: [
		{
			id: 'one',
			number: 'FL-001',
			day: period.to,
			google_click: true,
			purchase_number: 2,
			previous_day: '2025-11-13',
			revenue: 499.95,
			estimated_cost: 400
		}
	],
	ads: [{ day: period.from, spend: 42.19, conversion_value: 300, clicks: 20 }]
}

describe('Google Ads import', () => {
	const costs =
		'\uFEFFДата,Кліки,Покази,Сер. ціна за клік,Вартість\r\n"пн, 1 груд. 2025 р.",18,1 576,"28,39 грн","510,94 грн"\r\n'
	const values = 'Дата,Цінність конверсії\n"пн, 1 груд. 2025 р.","3 080,00"'
	it('combines separate Ukrainian day series in either order', () => {
		const parsed = parseDaily([values, costs], period.to)
		expect(parsed).toEqual([
			{ day: period.to, spend: 510.94, clicks: 18, impressions: 1576, conversion_value: 3080 }
		])
		expect(parseDaily([costs, values], period.to)).toEqual(parsed)
	})
	it('refuses duplicates, impossible dates, missing amounts, non-UAH and future days', () => {
		expect(() => parseDaily([costs, costs], period.to)).toThrow()
		for (const row of ['2025-11-31,0', '2025-11-30,', '2025-11-30,12 EUR', '2025-12-02,0']) {
			expect(() => parseDaily(['Дата,Вартість\n' + row], period.to)).toThrow()
		}
	})
	it('reads quoted SKU names separately from daily costs', () => {
		const product =
			'Звіт про товари\nЛистопад\nНазва,Ідентифікатор елемента,Кліки товарів,Код валюти,Вартість,Конверсії,Цінність конв.\n"Кабель, 2 м ""X""",abc,1,UAH,"12,35","0,00","0,00"'
		expect(parseProducts(product).products[0]).toMatchObject({
			title: 'Кабель, 2 м "X"',
			spend: 12.35
		})
		expect(() => parseDaily([product], period.to)).toThrow()
	})
})

describe('Business figures', () => {
	it('distinguishes no data from a zero-spend day, with independent coverage per metric', () => {
		expect(summarize(data, period)).toMatchObject({
			covered: 1,
			spend: null,
			afterAds: null,
			earnings: 99.95,
			median: 18
		})
		const full = summarize(
			{ ...data, ads: [...data.ads, { day: period.to, spend: 0 }] },
			period
		)
		expect(full).toMatchObject({
			covered: 2,
			spend: 42.19,
			afterAds: 57.76,
			taggedAfterAds: 57.76,
			value: null,
			clicks: null
		})
		expect(full.daily[0]).toMatchObject({ day: period.to, orders: 1, taggedRevenue: 499.95 })
		expect(periodForPreset('45d', period.to).from).toBe('2025-10-18')
	})
	it('does not silently count missing costs as free goods', () => {
		expect(
			summarize({ ...data, sales: [{ ...data.sales[0], estimated_cost: null }] }, period)
				.earnings
		).toBeNull()
	})
})

function mount(view: 'ads' | 'finance' | 'repeat') {
	vi.mocked(businessApi.get).mockResolvedValue(data)
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
	render(
		<QueryClientProvider client={client}>
			<BusinessAnalytics view={view} />
		</QueryClientProvider>
	)
}
it('links to an order, supports search and keeps the selected view when switching periods', async () => {
	mount('finance')
	expect(await screen.findByText('FL-001')).toHaveAttribute('href', '/admin/orders/one')
	fireEvent.change(screen.getByLabelText('Номер замовлення'), { target: { value: 'missing' } })
	expect(screen.queryByText('FL-001')).toBeNull()
	fireEvent.click(screen.getByText('45 днів'))
	expect(replace).toHaveBeenCalledWith(expect.stringContaining('/admin?view=finance&from='), {
		scroll: false
	})
})
it('includes the prior day outside the period on the repeat tab', async () => {
	mount('repeat')
	expect(await screen.findByText('13.11.2025')).toBeInTheDocument()
})
it('saves only on confirmation and refetches analytics', async () => {
	vi.mocked(businessApi.saveAds).mockResolvedValue({ days: 1 })
	mount('ads')
	fireEvent.click(await screen.findByText(/Додати або виправити/))
	fireEvent.change(screen.getByLabelText('Дата'), { target: { value: period.to } })
	fireEvent.change(screen.getByLabelText('Витрати, ₴'), { target: { value: '0' } })
	fireEvent.click(screen.getByText('Ввести за день'))
	expect(businessApi.saveAds).not.toHaveBeenCalled()
	fireEvent.click(screen.getByText('Зберегти в аналітиці'))
	await waitFor(() => expect(businessApi.get).toHaveBeenCalledTimes(2))
	expect(vi.mocked(businessApi.saveAds).mock.calls[0][0]).toEqual([{ day: period.to, spend: 0 }])
})
