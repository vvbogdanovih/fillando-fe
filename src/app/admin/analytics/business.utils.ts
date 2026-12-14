import { daysBetween, shiftDay, type AnalyticsPeriod } from './analytics.utils'
import type { AdsDay, BusinessData, Sale } from './business.api'

/** Accumulate kopecks, including order totals after coupon and manual discounts. */
export function sumMoney<T>(rows: T[], value: (row: T) => number) {
	return rows.reduce((sum, row) => sum + Math.round(value(row) * 100), 0) / 100
}

export const revenue = (sales: Sale[]) => sumMoney(sales, s => s.revenue)
export const gross = (sales: Sale[]) =>
	sales.some(s => s.estimated_cost === null)
		? null
		: sumMoney(sales, s => s.revenue - (s.estimated_cost ?? 0))
export const ratio = (n: number | null, d: number | null) => (n === null || !d ? null : n / d)

export function summarize(data: BusinessData, period: AnalyticsPeriod) {
	const { sales, ads } = data
	const days = daysBetween(period.from, period.to)
	const byDay = new Map(ads.map(a => [a.day, a]))
	const tagged = sales.filter(s => s.google_click)
	const salesByDay = new Map<string, Sale[]>()
	for (const sale of sales) {
		const list = salesByDay.get(sale.day) ?? []
		list.push(sale)
		salesByDay.set(sale.day, list)
	}
	const daily = Array.from({ length: days }, (_, index) => {
		const day = shiftDay(period.to, -index)
		const daySales = salesByDay.get(day) ?? []
		const matches = daySales.filter(s => s.google_click)
		return {
			...byDay.get(day),
			day,
			earnings: gross(daySales),
			first: daySales.filter(s => s.purchase_number === 1).length,
			repeat: daySales.filter(s => (s.purchase_number ?? 0) > 1).length,
			orders: matches.length,
			taggedRevenue: revenue(matches)
		}
	})
	const covered = daily.filter(d => d.spend !== undefined)
	const total = (key: Exclude<keyof AdsDay, 'day'>) =>
		daily.every(d => d[key] !== undefined) ? sumMoney(daily, d => d[key] ?? 0) : null
	const spend = total('spend')
	const earnings = gross(sales)
	const taggedGross = gross(tagged)
	const afterAds = (amount: number | null) =>
		amount === null || spend === null ? null : Math.round((amount - spend) * 100) / 100
	const repeat = sales.filter(s => (s.purchase_number ?? 0) > 1)
	const gaps = repeat
		.flatMap(s => (s.previous_day ? [daysBetween(s.previous_day, s.day) - 1] : []))
		.sort((a, b) => a - b)
	const mid = Math.floor(gaps.length / 2)
	return {
		sales,
		daily,
		days,
		tagged,
		repeat,
		covered: covered.length,
		knownSpend: sumMoney(covered, d => d.spend ?? 0),
		spend,
		clicks: total('clicks'),
		impressions: total('impressions'),
		value: total('conversion_value'),
		earnings,
		afterAds: afterAds(earnings),
		taggedAfterAds: afterAds(taggedGross),
		median: gaps.length ? (gaps[mid] + gaps[Math.floor((gaps.length - 1) / 2)]) / 2 : null,
		customers: data.customers,
		returning: data.returning_customers
	}
}
export type Summary = ReturnType<typeof summarize>
