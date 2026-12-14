import {
	Bar,
	CartesianGrid,
	ComposedChart,
	Legend,
	Line,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis
} from 'recharts'
import { ChartTooltip } from './ChartTooltip'
import { GRID_STROKE, SERIES } from './analytics.constants'
import { formatDayShort, formatDayFull } from './analytics.utils'
import { money } from './BusinessTable'
import type { Summary } from './business.utils'

const titles = {
	finance: 'Валовий прибуток та реклама за днями, ₴',
	ads: 'Витрати на рекламу за днями, ₴',
	repeat: 'Перші та повторні замовлення за днями'
}

export function BusinessTrend({
	daily,
	view
}: {
	daily: Summary['daily']
	view: keyof typeof titles
}) {
	if (daily.length < 2) return null
	const data = daily.slice().reverse()
	return (
		<section className='rounded-xl border border-gray-200 bg-white p-4'>
			<h2 className='mb-3 font-semibold'>{titles[view]}</h2>
			<ResponsiveContainer
				width='100%'
				height={225}
				initialDimension={{ width: 640, height: 225 }}
			>
				<ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
					<CartesianGrid vertical={false} stroke={GRID_STROKE} />
					<XAxis
						dataKey='day'
						tickFormatter={formatDayShort}
						minTickGap={24}
						fontSize={12}
					/>
					<YAxis
						width={60}
						allowDecimals={false}
						fontSize={12}
						tickFormatter={n => Number(n).toLocaleString('uk-UA')}
					/>
					<Tooltip
						content={
							<ChartTooltip
								formatLabel={v => formatDayFull(String(v))}
								formatValue={v => (view === 'repeat' ? String(v) : money(v))}
							/>
						}
					/>
					<Legend wrapperStyle={{ fontSize: 13 }} />
					{view === 'repeat' && (
						<Bar
							stackId='orders'
							dataKey='first'
							name='Перші'
							fill={SERIES.muted}
							maxBarSize={40}
							isAnimationActive={false}
						/>
					)}
					{view === 'repeat' && (
						<Bar
							stackId='orders'
							dataKey='repeat'
							name='Повторні'
							fill={SERIES.primary}
							maxBarSize={40}
							isAnimationActive={false}
						/>
					)}
					{view === 'finance' && (
						<Bar
							dataKey='earnings'
							name='До реклами · оцінка'
							fill={SERIES.primary}
							maxBarSize={40}
							isAnimationActive={false}
						/>
					)}
					{view !== 'repeat' && daily.some(d => d.spend !== undefined) && (
						<Line
							dataKey='spend'
							name='Google Ads'
							stroke='#bc5804'
							strokeWidth={2}
							dot={{ r: 2 }}
							connectNulls={false}
							isAnimationActive={false}
						/>
					)}
				</ComposedChart>
			</ResponsiveContainer>
		</section>
	)
}
