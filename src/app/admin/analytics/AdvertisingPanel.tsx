import { useState } from 'react'
import { Input } from '@/common/components/ui/input'
import { KpiTile } from '../_components/KpiTile'
import { BusinessTrend } from './BusinessTrend'
import { AdsImport } from './AdsImport'
import { BusinessTable, money, percent } from './BusinessTable'
import { formatDayFull, type AnalyticsPeriod } from './analytics.utils'
import { ratio, revenue, sumMoney, type Summary } from './business.utils'
import { parseProducts } from './google-csv'

function ProductReport() {
	const [report, setReport] = useState<ReturnType<typeof parseProducts>>()
	const [error, setError] = useState('')
	const [query, setQuery] = useState('')
	const [onlyWaste, setOnlyWaste] = useState(false)
	const [busy, setBusy] = useState(false)
	async function read(file: File) {
		setReport(undefined)
		setQuery('')
		setError('')
		setBusy(true)
		try {
			if (file.size > 15e6) throw Error('Максимальний розмір звіту — 15 МБ.')
			setReport(parseProducts(await file.text()))
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Помилка читання CSV.')
		} finally {
			setBusy(false)
		}
	}
	const visible =
		report?.products.filter(
			p =>
				(!onlyWaste || (p.spend > 0 && !p.conversions)) &&
				(p.title + ' ' + p.sku).toLowerCase().includes(query.toLowerCase())
		) ?? []
	return (
		<details className='rounded-xl border border-gray-200 p-4 text-sm'>
			<summary className='cursor-pointer font-semibold'>
				Витрати за товарами · окремий CSV
			</summary>
			<p className='my-3 text-gray-600'>
				«Звіт про товари» відкривається лише в браузері за весь період файлу. Витрати не
				додаються до денних підсумків. Google показує рекламований товар, а покупець міг
				замовити інший.
			</p>
			<Input
				className='max-w-lg'
				aria-label='Звіт про товари'
				disabled={busy}
				type='file'
				accept='.csv'
				onChange={e => {
					const file = e.target.files?.[0]
					e.target.value = ''
					if (file) void read(file)
				}}
			/>
			{error && (
				<p role='alert' className='mt-2 text-red-700'>
					{error}
				</p>
			)}
			{report && (
				<div className='mt-4 space-y-3'>
					<p className='font-medium'>
						{report.period} · Позицій у вибірці — {visible.length} із{' '}
						{report.products.length} · Витрати {money(sumMoney(visible, p => p.spend))}
					</p>
					<div className='flex flex-wrap items-center gap-4'>
						<Input
							type='search'
							className='max-w-xs'
							placeholder='Назва або артикул'
							aria-label='Назва або артикул'
							value={query}
							onChange={e => setQuery(e.target.value)}
						/>
						<label>
							<input
								type='checkbox'
								checked={onlyWaste}
								onChange={e => setOnlyWaste(e.target.checked)}
							/>{' '}
							Є витрати без конверсій
						</label>
					</div>
					<BusinessTable
						title='Рекламовані товари'
						columns={['Товар', 'Кліки', 'Витрати', 'Конверсії', 'Цінність', 'ROAS']}
						empty={!visible.length}
					>
						{visible.map((p, i) => (
							<tr key={p.sku + '-' + i}>
								<td className='max-w-sm whitespace-normal'>
									{p.title}
									<div className='text-xs text-gray-500'>{p.sku}</div>
								</td>
								<td>{p.clicks}</td>
								<td>{money(p.spend)}</td>
								<td>{p.conversions}</td>
								<td>{money(p.value)}</td>
								<td>{percent(p.value, p.spend)}</td>
							</tr>
						))}
					</BusinessTable>
				</div>
			)}
		</details>
	)
}

export function AdvertisingPanel({
	summary: s,
	today,
	onPeriod
}: {
	summary: Summary
	today: string
	onPeriod: (period: AnalyticsPeriod) => void
}) {
	const taggedRevenue = revenue(s.tagged)
	return (
		<>
			<div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
				<KpiTile
					label={s.spend === null ? 'Відомі витрати' : 'Витрати Google Ads'}
					value={s.covered ? money(s.knownSpend) : '—'}
					hint={'Днів із даними · ' + s.covered + ' / ' + s.days}
				/>
				<KpiTile
					label='ROAS за даними Google'
					value={percent(s.value, s.spend)}
					hint={'Цінність конверсій · ' + money(s.value)}
				/>
				<KpiTile
					label='Вартість кліку'
					value={money(ratio(s.spend, s.clicks))}
					hint={
						'Кліків · ' +
						(s.clicks ?? '—') +
						' · CTR ' +
						percent(s.clicks, s.impressions)
					}
				/>
				<KpiTile
					label='Витрати від усієї виручки'
					value={percent(s.spend, revenue(s.sales))}
					hint={'Виручка магазину · ' + money(revenue(s.sales))}
				/>
			</div>
			{s.spend === null && (
				<p className='rounded-lg bg-amber-50 p-3 text-sm text-amber-900'>
					Бракує витрат за {s.days - s.covered} дн. Показники за весь період зʼявляться
					після заповнення пропусків. Дні без реклами внеси з нульовими витратами.
				</p>
			)}
			<AdsImport today={today} defaultOpen={!s.covered} onPeriod={onPeriod} />
			<h2 className='font-semibold'>Замовлення з позначкою кліку Google</h2>
			<div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
				<KpiTile
					label='Виконані й оплачені'
					value={s.tagged.length}
					hint={'Усього в магазині · ' + s.sales.length}
				/>
				<KpiTile
					label='Виручка за позначеними'
					value={money(taggedRevenue)}
					hint={'Виручка / витрати Ads · ' + percent(taggedRevenue, s.spend)}
				/>
				<KpiTile
					label='Витрати на позначену покупку'
					value={money(ratio(s.spend, s.tagged.length))}
				/>
				<KpiTile
					label='Після реклами · оцінка'
					value={s.tagged.length ? money(s.taggedAfterAds) : '—'}
					hint='Маржа позначених мінус усі витрати Ads'
				/>
			</div>
			<p className='text-sm text-gray-600'>
				Позначка кліку доступна лише за згодою покупця. Частина рекламних продажів може
				залишитися без неї. Це приблизне зіставлення за датами. Google окремо рахує цінність
				конверсій, яка може включати незавершені замовлення.
			</p>
			{s.covered > 0 && <BusinessTrend view='ads' daily={s.daily} />}
			<ProductReport />
			<h2 className='font-semibold'>Денні показники</h2>
			<BusinessTable
				title='Денні показники Google Ads та магазину'
				columns={[
					'Дата',
					'Витрати',
					'Кліки',
					'Покази',
					'Цінність Google',
					'ROAS',
					'З позначкою',
					'Їхня виручка'
				]}
			>
				{s.daily.map(d => (
					<tr key={d.day}>
						<td>{formatDayFull(d.day)}</td>
						<td className={d.spend === undefined ? 'text-amber-700' : ''}>
							{d.spend === undefined ? 'Немає даних' : money(d.spend)}
						</td>
						<td>{d.clicks ?? '—'}</td>
						<td>{d.impressions ?? '—'}</td>
						<td>{money(d.conversion_value)}</td>
						<td>{percent(d.conversion_value ?? null, d.spend ?? null)}</td>
						<td>{d.orders}</td>
						<td>{money(d.taggedRevenue)}</td>
					</tr>
				))}
			</BusinessTable>
		</>
	)
}
