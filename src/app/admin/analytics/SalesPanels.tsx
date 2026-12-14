import { useState } from 'react'
import Link from 'next/link'
import { UI_URLS } from '@/common/constants'
import { Input } from '@/common/components/ui/input'
import { KpiTile } from '../_components/KpiTile'
import { daysBetween, formatDayFull } from './analytics.utils'
import { gross, ratio, revenue, type Summary } from './business.utils'
import type { Sale } from './business.api'
import { BusinessTrend } from './BusinessTrend'
import { BusinessTable, money, percent } from './BusinessTable'

function OrderLink({ sale }: { sale: Sale }) {
	return (
		<Link
			className='font-medium text-emerald-800 underline underline-offset-2'
			href={UI_URLS.ADMIN.ORDER_DETAILS(sale.id)}
		>
			{sale.number}
		</Link>
	)
}

export function FinancePanel({ summary: s }: { summary: Summary }) {
	const [search, setSearch] = useState('')
	const total = revenue(s.sales)
	const missing = s.sales.filter(o => o.estimated_cost === null).length
	const visible = s.sales
		.filter(o => o.number.toLowerCase().includes(search.trim().toLowerCase()))
		.reverse()
	return (
		<>
			<div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
				<KpiTile
					label='Виручка після знижок'
					value={money(total)}
					hint={'Замовлень · ' + s.sales.length}
				/>
				<KpiTile
					label='До реклами · оцінка'
					value={money(s.earnings)}
					hint={'Валова маржа · ' + percent(s.earnings, total)}
				/>
				<KpiTile
					label='Витрати Google Ads'
					value={money(s.spend)}
					hint={'Днів із даними · ' + s.covered + ' / ' + s.days}
				/>
				<KpiTile
					label='Після реклами · оцінка'
					value={money(s.afterAds)}
					tone={s.afterAds === null ? undefined : s.afterAds < 0 ? 'bad' : 'good'}
					hint={'На замовлення · ' + money(ratio(s.afterAds, s.sales.length))}
				/>
			</div>
			<BusinessTrend daily={s.daily} view='finance' />
			{s.spend !== null && (
				<div className='rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950'>
					<h2 className='font-semibold'>Резерв на рекламу між виплатами</h2>
					<p className='mt-1'>
						За середніх витрат {money(s.spend / s.days)} на день знадобиться приблизно{' '}
						<strong>{money((s.spend * 45) / s.days)}</strong> на 45 днів. Розрахунок
						передбачає той самий темп витрат протягом усього циклу.
					</p>
				</div>
			)}
			<div className='rounded-xl border border-gray-200 p-4 text-sm text-gray-600'>
				<h2 className='mb-2 font-semibold text-gray-900'>Як формується результат</h2>
				<p>
					Орієнтовна собівартість — 80% ціни Prom. Її відновлюємо за поточною шкалою
					націнок із ціни до акції або з ціни продажу для старих позицій. Знижки магазину
					зменшують виручку.
				</p>
				<p className='mt-2'>
					Із виручки віднімаємо собівартість і витрати Google Ads. Комісії, податки,
					доставку та фактичні виплати постачальника тут не враховано.
				</p>
				{missing > 0 && (
					<p className='mt-2 text-amber-800'>
						Невідома собівартість у {missing} замовленнях. Загальну маржу приховано.
					</p>
				)}
				{s.spend === null && (
					<p className='mt-2 text-amber-800'>
						У вкладці «Реклама» додай витрати за решту днів ({s.days - s.covered}), щоб
						побачити результат після реклами. За дні без витрат укажи 0.
					</p>
				)}
			</div>
			<div className='flex flex-wrap items-center justify-between gap-2'>
				<h2 className='font-semibold'>Результат за замовленнями до реклами</h2>
				<Input
					className='max-w-56'
					type='search'
					aria-label='Номер замовлення'
					placeholder='Номер замовлення'
					value={search}
					onChange={e => setSearch(e.target.value)}
				/>
			</div>
			<BusinessTable
				title='Фінанси за замовленнями'
				columns={[
					'Замовлення',
					'Дата',
					'Виручка',
					'Собівартість ≈',
					'Валовий прибуток ≈',
					'Маржа ≈'
				]}
				empty={!visible.length}
			>
				{visible.map(o => {
					const margin = gross([o])
					return (
						<tr key={o.id}>
							<td>
								<OrderLink sale={o} />
							</td>
							<td>{formatDayFull(o.day)}</td>
							<td>{money(o.revenue)}</td>
							<td>{money(o.estimated_cost)}</td>
							<td
								className={
									margin !== null && margin < 0 ? 'text-red-700' : 'font-medium'
								}
							>
								{money(margin)}
							</td>
							<td>{percent(margin, o.revenue)}</td>
						</tr>
					)
				})}
			</BusinessTable>
		</>
	)
}

export function RepeatPanel({ summary: s }: { summary: Summary }) {
	const identified = s.sales.filter(o => o.purchase_number !== null)
	const first = identified.filter(o => o.purchase_number === 1)
	const second = s.repeat.filter(o => o.purchase_number === 2)
	const more = s.repeat.filter(o => (o.purchase_number ?? 0) > 2)
	const groups = [
		['Перша', first],
		['Друга', second],
		['Третя й наступні', more]
	] as const
	return (
		<>
			<div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-4'>
				<KpiTile
					label='Покупці з повторною покупкою'
					value={s.returning}
					hint={'Унікальних покупців · ' + s.customers}
				/>
				<KpiTile
					label='Повторні замовлення'
					value={s.repeat.length}
					hint={percent(s.repeat.length, identified.length) + ' серед розпізнаних'}
				/>
				<KpiTile
					label='Виручка від повторних'
					value={money(revenue(s.repeat))}
					hint={percent(revenue(s.repeat), revenue(s.sales)) + ' усієї виручки'}
				/>
				<KpiTile
					label='Днів між покупками'
					value={s.median ?? '—'}
					hint='Медіана для повторних замовлень'
				/>
			</div>
			<p className='text-sm text-gray-600'>
				Покупців розпізнаємо за телефоном. Враховуємо попередні покупки за всю історію
				магазину, навіть до вибраного періоду. Пропущено через відсутній або некоректний
				номер — {s.sales.length - identified.length}.
			</p>
			<BusinessTrend daily={s.daily} view='repeat' />
			<BusinessTable
				title='Черговість покупок'
				columns={['Покупка', 'Замовлення', 'Виручка', 'Середній чек', 'До реклами ≈']}
			>
				{groups.map(([label, rows]) => (
					<tr key={label}>
						<td>{label}</td>
						<td>{rows.length}</td>
						<td>{money(revenue(rows))}</td>
						<td>{money(ratio(revenue(rows), rows.length))}</td>
						<td>{money(gross(rows))}</td>
					</tr>
				))}
			</BusinessTable>
			<h2 className='font-semibold'>Повторні покупки</h2>
			<BusinessTable
				title='Повторні покупки'
				columns={[
					'Замовлення',
					'Дата',
					'Покупка №',
					'Попередня покупка',
					'Минуло днів',
					'Сума'
				]}
				empty={!s.repeat.length}
			>
				{s.repeat
					.slice()
					.reverse()
					.map(o => (
						<tr key={o.id}>
							<td>
								<OrderLink sale={o} />
							</td>
							<td>{formatDayFull(o.day)}</td>
							<td>{o.purchase_number}</td>
							<td>{o.previous_day && formatDayFull(o.previous_day)}</td>
							<td>{o.previous_day && daysBetween(o.previous_day, o.day) - 1}</td>
							<td>{money(o.revenue)}</td>
						</tr>
					))}
			</BusinessTable>
		</>
	)
}
