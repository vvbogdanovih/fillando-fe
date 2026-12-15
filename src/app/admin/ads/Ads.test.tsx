import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Ads } from './Ads'
import { filterRows, rowNote, sortRows, type AdsOverview, type AdsRow } from './ads.schema'

// vitest runs without `globals`, so RTL's automatic cleanup is not registered.
afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())

const getOverview = vi.fn()
const setMode = vi.fn().mockResolvedValue({})
const snooze = vi.fn().mockResolvedValue({})
const updateRules = vi.fn().mockResolvedValue({})
const revert = vi.fn().mockResolvedValue({})
vi.mock('./ads.api', () => ({
	adsApi: {
		getOverview: () => getOverview(),
		setMode: (sku: string, mode: string) => setMode(sku, mode),
		snooze: (sku: string) => snooze(sku),
		updateRules: (rules: unknown) => updateRules(rules),
		revert: (id: string) => revert(id)
	}
}))
vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }))

const row = (over: Partial<AdsRow> = {}): AdsRow => ({
	sku: 'FL-000319',
	name: 'АВР TOMZN TOQ5 2P — 63 А',
	slug: 'avr-63',
	clicks: 681,
	cost: 2838,
	conversions: 14,
	value: 25290,
	roas_percent: 891,
	mode: 'auto',
	decided_at: null,
	snoozed_until: null,
	auto_off_until: null,
	proposal: false,
	...over
})
const blanket = row({
	sku: 'FL-000335',
	name: 'Електроковдра Warm Home',
	clicks: 218,
	cost: 1714,
	conversions: 3,
	value: 5880,
	roas_percent: 343,
	proposal: true
})
const rules = {
	min_clicks: 80,
	min_roas_percent: 500,
	snooze_days: 30,
	autopilot: false,
	retry_days: 30,
	max_off_per_day: 3
}

const overview = (over: Partial<AdsOverview> = {}): AdsOverview => ({
	period: { from: '2026-11-17', to: '2026-12-14' },
	fetched_at: '2026-12-15T07:20:00.000Z',
	stats_error: null,
	rules,
	totals: {
		cost: 32819,
		value: 337181,
		clicks: 3309,
		conversions: 124,
		roas_percent: 1027,
		total: 2,
		off: 0,
		auto_off: 0
	},
	rows: [row(), blanket],
	journal: [
		{
			id: 'j1',
			sku: 'FL-000351',
			name: 'Кухонна мийка',
			action: 'mode',
			actor: 'owner',
			reason: null,
			from: 'auto',
			to: 'off',
			created_at: '2026-12-10T09:00:00.000Z',
			reverted_at: null
		}
	],
	...over
})

const renderAds = () =>
	render(
		<QueryClientProvider
			client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
		>
			<Ads />
		</QueryClientProvider>
	)

describe('Ads', () => {
	it('proposes only what the backend marks and switches it off on the owner’s click', async () => {
		getOverview.mockResolvedValue(overview())
		renderAds()

		const proposals = await screen.findByRole('region', { name: /Пропозиції · 1/ })
		expect(within(proposals).getByText('Електроковдра Warm Home')).toBeTruthy()
		expect(within(proposals).queryByText(/АВР TOMZN/)).toBeNull()

		fireEvent.click(within(proposals).getByRole('button', { name: 'Вимкнути рекламу' }))
		await waitFor(() => expect(setMode).toHaveBeenCalledWith('FL-000335', 'off'))
	})

	it('«Залишити» snoozes instead of changing the mode', async () => {
		getOverview.mockResolvedValue(overview())
		renderAds()

		fireEvent.click(await screen.findByRole('button', { name: /Залишити на 30 дн/ }))
		await waitFor(() => expect(snooze).toHaveBeenCalledWith('FL-000335'))
		expect(setMode).not.toHaveBeenCalled()
	})

	it('sets a mode from the row and undoes a journal entry', async () => {
		getOverview.mockResolvedValue(overview())
		renderAds()

		fireEvent.change(await screen.findByLabelText('Режим реклами: АВР TOMZN TOQ5 2P — 63 А'), {
			target: { value: 'always' }
		})
		await waitFor(() => expect(setMode).toHaveBeenCalledWith('FL-000319', 'always'))

		fireEvent.click(screen.getByRole('button', { name: 'Відкотити' }))
		await waitFor(() => expect(revert).toHaveBeenCalledWith('j1'))
	})

	it('keeps the modes usable and says why when Google Ads gave nothing', async () => {
		getOverview.mockResolvedValue(
			overview({ fetched_at: null, stats_error: 'Google Ads (PERMISSION_DENIED).' })
		)
		renderAds()

		expect(await screen.findByText('Немає статистики Google Ads')).toBeTruthy()
		expect(screen.getByText(/PERMISSION_DENIED/)).toBeTruthy()
		expect(screen.getByLabelText('Режим реклами: Електроковдра Warm Home')).toBeTruthy()
	})

	it('refuses rules that are not whole positive numbers', async () => {
		getOverview.mockResolvedValue(overview())
		renderAds()

		fireEvent.change(await screen.findByLabelText('Кліків за 28 днів не менше'), {
			target: { value: '0' }
		})
		fireEvent.click(screen.getByRole('button', { name: 'Зберегти правила' }))
		expect(updateRules).not.toHaveBeenCalled()

		fireEvent.change(screen.getByLabelText('Кліків за 28 днів не менше'), {
			target: { value: '120' }
		})
		fireEvent.click(screen.getByRole('button', { name: 'Зберегти правила' }))
		await waitFor(() => expect(updateRules).toHaveBeenCalledWith({ ...rules, min_clicks: 120 }))
	})

	it('asks before the autopilot is switched on and not when it is switched off', async () => {
		getOverview.mockResolvedValue(overview())
		const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
		const { unmount } = renderAds()

		fireEvent.click(await screen.findByRole('switch'))
		expect(confirm).toHaveBeenCalledTimes(1)
		expect(updateRules).not.toHaveBeenCalled()

		confirm.mockReturnValue(true)
		fireEvent.click(screen.getByRole('switch'))
		await waitFor(() => expect(updateRules).toHaveBeenCalledWith({ ...rules, autopilot: true }))
		unmount()

		vi.clearAllMocks()
		getOverview.mockResolvedValue(overview({ rules: { ...rules, autopilot: true } }))
		renderAds()
		fireEvent.click(await screen.findByRole('switch'))
		await waitFor(() =>
			expect(updateRules).toHaveBeenCalledWith({ ...rules, autopilot: false })
		)
		expect(confirm).not.toHaveBeenCalled()
	})

	it('pages the table by 50 and goes back to page 1 when the filter changes', async () => {
		const many = Array.from({ length: 120 }, (_, i) =>
			row({ sku: `FL-${String(i + 1).padStart(6, '0')}`, name: `Товар ${i + 1}` })
		)
		getOverview.mockResolvedValue(overview({ rows: many }))
		renderAds()

		expect(await screen.findByText('Товар 50')).toBeTruthy()
		expect(screen.queryByText('Товар 51')).toBeNull()
		expect(screen.getByText(/Показано 1–50 з 120/)).toBeTruthy()

		fireEvent.click(screen.getByRole('button', { name: 'Сторінка 3' }))
		expect(screen.getByText('Товар 120')).toBeTruthy()
		expect(screen.queryByText('Товар 50')).toBeNull()
		expect(screen.getByText(/Показано 101–120 з 120/)).toBeTruthy()
		expect(screen.getByRole('button', { name: 'Наступна сторінка' })).toHaveProperty(
			'disabled',
			true
		)

		fireEvent.change(screen.getByLabelText('Пошук товару'), { target: { value: 'Товар 1' } })
		expect(screen.getByText('Товар 1')).toBeTruthy()
		expect(screen.getByText(/Показано 1–32 з 32/)).toBeTruthy()
	})

	it('sorts by a column header and flips on the second click', async () => {
		getOverview.mockResolvedValue(overview())
		renderAds()

		const skus = () => screen.getAllByText(/^FL-\d{6}$/).map(node => node.textContent)
		await screen.findByText('FL-000319')
		expect(skus()).toEqual(['FL-000319', 'FL-000335'])

		fireEvent.click(screen.getByRole('button', { name: /Окупність/ }))
		expect(skus()).toEqual(['FL-000335', 'FL-000319'])
		fireEvent.click(screen.getByRole('button', { name: /Окупність/ }))
		expect(skus()).toEqual(['FL-000319', 'FL-000335'])
	})

	it('marks what the autopilot did, in the row and in the journal', async () => {
		getOverview.mockResolvedValue(
			overview({
				rows: [
					row(),
					{ ...blanket, proposal: false, auto_off_until: '2027-01-14T10:00:00.000Z' }
				],
				journal: [
					{
						id: 'j2',
						sku: 'FL-000335',
						name: 'Електроковдра Warm Home',
						action: 'auto_off',
						actor: 'auto',
						reason: '218 кліків, витрачено 1714 ₴, окупність 343 %',
						from: null,
						to: null,
						created_at: '2026-12-15T06:35:00.000Z',
						reverted_at: null
					}
				]
			})
		)
		renderAds()

		expect(await screen.findByText('Вимкнено автопілотом')).toBeTruthy()
		expect(screen.getByText(/Автоматика · до 14\.01/)).toBeTruthy()
		expect(screen.getByText('Автоматика')).toBeTruthy()
		expect(screen.getByText(/знято з реклами \(218 кліків/)).toBeTruthy()
	})
})

describe('ads helpers', () => {
	it('filters by mode, by proposal and by name or SKU', () => {
		const rows = [row(), blanket, row({ sku: 'FL-000351', name: 'Мийка', mode: 'off' })]
		expect(filterRows(rows, 'proposals', '').map(r => r.sku)).toEqual(['FL-000335'])
		expect(filterRows(rows, 'off', '').map(r => r.sku)).toEqual(['FL-000351'])
		expect(filterRows(rows, 'all', 'fl-000319').map(r => r.sku)).toEqual(['FL-000319'])
		expect(filterRows(rows, 'all', 'ковдра')).toHaveLength(1)
	})

	it('explains a weak SKU that is not proposed yet', () => {
		expect(rowNote(blanket, rules)).toBe('Радить вимкнути')
		expect(rowNote(row({ clicks: 48, cost: 638, value: 0, roas_percent: 0 }), rules)).toBe(
			'Замало кліків: 48 з 80'
		)
		expect(rowNote(row(), rules)).toBeNull()
		expect(rowNote(row({ mode: 'off', roas_percent: 0 }), rules)).toBeNull()
	})

	it('keeps SKUs with nothing spent last when sorting by payback, in both directions', () => {
		const idle = row({ sku: 'FL-000001', cost: 0, clicks: 0, roas_percent: null })
		const rows = [row(), idle, blanket]
		expect(sortRows(rows, { key: 'roas_percent', dir: 'asc' }).map(r => r.sku)).toEqual([
			'FL-000335',
			'FL-000319',
			'FL-000001'
		])
		expect(sortRows(rows, { key: 'roas_percent', dir: 'desc' }).map(r => r.sku)).toEqual([
			'FL-000319',
			'FL-000335',
			'FL-000001'
		])
		expect(sortRows(rows, { key: 'name', dir: 'asc' })[0].sku).toBe('FL-000319')
	})
})
