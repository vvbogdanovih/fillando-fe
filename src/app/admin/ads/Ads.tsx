'use client'

import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { Button } from '@/common/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/common/components/ui/card'
import { Input } from '@/common/components/ui/input'
import { Switch } from '@/common/components/ui/switch'
import { formatUah } from '@/common/utils'
import { cn } from '@/common/utils/shad-cn.utils'
import { KpiTile } from '../_components/KpiTile'
import { adsApi } from './ads.api'
import {
	ADS_MODE_LABELS,
	adsRulesFormSchema,
	DEFAULT_ADS_SORT,
	filterRows,
	rowNote,
	sortRows,
	type AdsFilter,
	type AdsJournalEntry,
	type AdsMode,
	type AdsOverview,
	type AdsRow,
	type AdsRules,
	type AdsSort,
	type AdsSortKey
} from './ads.schema'

const QUERY_KEY = ['admin', 'ads'] as const
/** The catalogue runs to hundreds of SKUs; the table shows the costliest first, a page at a time. */
const PAGE_SIZE = 50
const MODES: AdsMode[] = ['auto', 'always', 'off']

const money = (value: number) => formatUah(Math.round(value))
const percent = (value: number | null) =>
	value === null ? '—' : `${value.toLocaleString('uk-UA')} %`
const shortDay = (iso: string) =>
	new Intl.DateTimeFormat('uk-UA', { day: '2-digit', month: '2-digit' }).format(new Date(iso))
const dayTime = (iso: string) =>
	new Intl.DateTimeFormat('uk-UA', {
		day: '2-digit',
		month: '2-digit',
		hour: '2-digit',
		minute: '2-digit'
	}).format(new Date(iso))

const journalText = (entry: AdsJournalEntry) => {
	if (entry.action === 'snooze') return `${entry.name} — залишено в рекламі без нагадувань`
	if (entry.action === 'auto_off')
		return `${entry.name} — знято з реклами${entry.reason ? ` (${entry.reason})` : ''}`
	return `${entry.name} → ${ADS_MODE_LABELS[entry.to ?? 'auto']}`
}

/** Who acted — the owner must tell their own decisions from the autopilot's at a glance. */
const ActorBadge = ({ actor }: { actor: AdsJournalEntry['actor'] }) => (
	<span
		className={cn(
			'shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold',
			actor === 'auto' ? 'bg-indigo-100 text-indigo-800' : 'bg-emerald-50 text-emerald-800'
		)}
	>
		{actor === 'auto' ? 'Автоматика' : 'Ви'}
	</span>
)

const Proposals = ({
	rows,
	rules,
	busy,
	onOff,
	onKeep
}: {
	rows: AdsRow[]
	rules: AdsRules
	busy: boolean
	onOff: (row: AdsRow) => void
	onKeep: (row: AdsRow) => void
}) => (
	<section
		aria-labelledby='ads-proposals'
		className='rounded-xl border border-amber-200 bg-amber-50'
	>
		<div className='flex flex-wrap items-baseline gap-x-3 gap-y-1 p-4'>
			<h3 id='ads-proposals' className='text-lg font-semibold'>
				Пропозиції · {rows.length}
			</h3>
			<p className='text-sm text-gray-600'>
				Товари, які з&apos;їдають бюджет і не окупаються.{' '}
				{rules.autopilot
					? `Автопілот зніме їх сам, не більше ${rules.max_off_per_day} на добу. «Залишити» — щоб не чіпав.`
					: 'Нічого не вимкнеться, поки ви не натиснете.'}
			</p>
		</div>
		{rows.length === 0 ? (
			<p className='border-t border-amber-200 p-4 text-sm text-gray-600'>
				Зараз пропозицій немає: усі товари з достатньою кількістю кліків окупаються.
			</p>
		) : (
			rows.map(row => (
				<div
					key={row.sku}
					className='flex flex-wrap items-center gap-4 border-t border-amber-200 p-4'
				>
					<div className='min-w-0 flex-[999_1_320px] space-y-1'>
						<p className='font-medium'>{row.name}</p>
						<p className='text-sm text-gray-700'>
							{row.clicks.toLocaleString('uk-UA')} кліків · витрачено{' '}
							{money(row.cost)} · покупок: {row.conversions.toLocaleString('uk-UA')}{' '}
							на {money(row.value)}
						</p>
						<p className='text-sm text-amber-800'>
							Окупність {percent(row.roas_percent)} — нижче порогу{' '}
							{percent(rules.min_roas_percent)}
						</p>
					</div>
					<div className='flex flex-wrap gap-2'>
						<Button disabled={busy} onClick={() => onOff(row)}>
							Вимкнути рекламу
						</Button>
						<Button variant='outline' disabled={busy} onClick={() => onKeep(row)}>
							Залишити на {rules.snooze_days} дн.
						</Button>
					</div>
				</div>
			))
		)}
	</section>
)

const RulesForm = ({
	rules,
	busy,
	onSave
}: {
	rules: AdsRules
	busy: boolean
	onSave: (rules: AdsRules) => void
}) => {
	const [draft, setDraft] = useState({
		min_clicks: String(rules.min_clicks),
		min_roas_percent: String(rules.min_roas_percent),
		snooze_days: String(rules.snooze_days),
		retry_days: String(rules.retry_days),
		max_off_per_day: String(rules.max_off_per_day)
	})
	const fields: { key: keyof typeof draft; label: string; unit: string }[] = [
		{ key: 'min_clicks', label: 'Кліків за 28 днів не менше', unit: 'кліків' },
		{ key: 'min_roas_percent', label: 'Окупність нижче', unit: '%' },
		{ key: 'snooze_days', label: '«Залишити» діє', unit: 'днів' },
		{ key: 'retry_days', label: 'Автопілот знімає з реклами на', unit: 'днів' },
		{ key: 'max_off_per_day', label: 'Автопілот вимикає за добу не більше', unit: 'шт.' }
	]

	const submit = (event: React.FormEvent) => {
		event.preventDefault()
		const parsed = adsRulesFormSchema.safeParse({
			min_clicks: Number(draft.min_clicks),
			min_roas_percent: Number(draft.min_roas_percent),
			snooze_days: Number(draft.snooze_days),
			retry_days: Number(draft.retry_days),
			max_off_per_day: Number(draft.max_off_per_day)
		})
		if (!parsed.success) {
			toast.error('Перевірте правила: потрібні цілі числа, кліки й дні — від 1')
			return
		}
		onSave({ ...parsed.data, autopilot: rules.autopilot })
	}

	return (
		<form onSubmit={submit} className='space-y-3'>
			<p className='text-sm text-gray-500'>
				Товар у режимі «Авто» потрапляє в пропозиції, коли виконано обидві умови.
			</p>
			{fields.map(field => (
				<div key={field.key} className='flex items-center justify-between gap-3'>
					<label htmlFor={`ads-rule-${field.key}`} className='text-sm text-gray-700'>
						{field.label}
					</label>
					<div className='flex items-center gap-2'>
						<Input
							id={`ads-rule-${field.key}`}
							inputMode='numeric'
							className='w-24 text-right tabular-nums'
							value={draft[field.key]}
							onChange={event =>
								setDraft(prev => ({ ...prev, [field.key]: event.target.value }))
							}
						/>
						<span className='w-12 text-sm text-gray-500'>{field.unit}</span>
					</div>
				</div>
			))}
			<Button type='submit' disabled={busy}>
				Зберегти правила
			</Button>
		</form>
	)
}

/** First, last and two either side of the current page; `null` marks a gap. */
const pageList = (page: number, totalPages: number): (number | null)[] => {
	const shown = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
		p => p === 1 || p === totalPages || Math.abs(p - page) <= 2
	)
	return shown.flatMap((p, i) => (i > 0 && p - shown[i - 1] > 1 ? [null, p] : [p]))
}

const SORT_COLUMNS: { key: AdsSortKey; label: string }[] = [
	{ key: 'name', label: 'Товар' },
	{ key: 'clicks', label: 'Кліки' },
	{ key: 'cost', label: 'Витрати' },
	{ key: 'conversions', label: 'Покупки' },
	{ key: 'value', label: 'Продажі' },
	{ key: 'roas_percent', label: 'Окупність' }
]

const FILTERS: { key: AdsFilter; label: string }[] = [
	{ key: 'all', label: 'Усі' },
	{ key: 'proposals', label: 'Пропозиції' },
	{ key: 'auto', label: 'Авто' },
	{ key: 'auto_off', label: 'Вимкнено автопілотом' },
	{ key: 'always', label: 'Завжди' },
	{ key: 'off', label: 'Не рекламувати' }
]

const ProductsTable = ({
	data,
	busy,
	onMode
}: {
	data: AdsOverview
	busy: boolean
	onMode: (row: AdsRow, mode: AdsMode) => void
}) => {
	const [filter, setFilter] = useState<AdsFilter>('all')
	const [query, setQuery] = useState('')
	const [pageState, setPage] = useState(1)
	const [sort, setSort] = useState<AdsSort>(DEFAULT_ADS_SORT)
	const rows = useMemo(
		() => sortRows(filterRows(data.rows, filter, query), sort),
		[data.rows, filter, query, sort]
	)
	/** Same column again flips the direction; a new one starts where it is most useful. */
	const sortBy = (key: AdsSortKey) => {
		setSort(prev =>
			prev.key === key
				? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
				: { key, dir: key === 'name' || key === 'roas_percent' ? 'asc' : 'desc' }
		)
		setPage(1)
	}
	const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
	// A mode change can move a row out of the current filter and shorten the list under us.
	const page = Math.min(pageState, totalPages)
	const start = (page - 1) * PAGE_SIZE
	const countOf = (key: AdsFilter) => filterRows(data.rows, key, '').length

	return (
		<section aria-labelledby='ads-all' className='space-y-3'>
			<div className='flex flex-wrap items-center justify-between gap-3'>
				<h3 id='ads-all' className='text-lg font-semibold'>
					Усі товари
				</h3>
				<div className='flex flex-wrap items-center gap-2'>
					{FILTERS.map(item => (
						<Button
							key={item.key}
							size='sm'
							variant={filter === item.key ? 'default' : 'outline'}
							aria-pressed={filter === item.key}
							onClick={() => {
								setFilter(item.key)
								setPage(1)
							}}
						>
							{item.label} · {countOf(item.key)}
						</Button>
					))}
					<Input
						aria-label='Пошук товару'
						placeholder='Назва або артикул'
						className='h-9 w-56'
						value={query}
						onChange={event => {
							setQuery(event.target.value)
							setPage(1)
						}}
					/>
				</div>
			</div>
			<div className='overflow-x-auto rounded-xl border border-gray-200'>
				<table className='w-full min-w-[920px] text-sm'>
					<thead>
						<tr className='border-b bg-gray-50 text-left text-xs font-medium text-gray-500 uppercase'>
							{SORT_COLUMNS.map(column => {
								const active = sort.key === column.key
								return (
									<th
										key={column.key}
										aria-sort={
											active
												? sort.dir === 'asc'
													? 'ascending'
													: 'descending'
												: 'none'
										}
										className={cn(
											'px-3 py-2',
											column.key !== 'name' && 'text-right'
										)}
									>
										<button
											type='button'
											onClick={() => sortBy(column.key)}
											className={cn(
												'inline-flex items-center gap-1 uppercase hover:text-gray-900',
												active && 'text-gray-900'
											)}
										>
											{column.label}
											<span
												aria-hidden
												className={cn(!active && 'opacity-30')}
											>
												{active ? (sort.dir === 'asc' ? '↑' : '↓') : '↕'}
											</span>
										</button>
									</th>
								)
							})}
							<th className='px-3 py-2'>Режим реклами</th>
							<th className='px-3 py-2'>Хто вирішив</th>
						</tr>
					</thead>
					<tbody className='divide-y divide-gray-100'>
						{rows.slice(start, start + PAGE_SIZE).map(row => {
							const note = rowNote(row, data.rules)
							const below =
								row.roas_percent !== null &&
								row.roas_percent < data.rules.min_roas_percent
							return (
								<tr key={row.sku}>
									<td className='px-3 py-2'>
										<p className='font-medium'>{row.name}</p>
										<p className='font-mono text-xs text-gray-500'>{row.sku}</p>
										{note && (
											<span
												className={cn(
													'mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium',
													row.proposal
														? 'bg-amber-100 text-amber-800'
														: row.auto_off_until
															? 'bg-indigo-100 text-indigo-800'
															: 'bg-gray-100 text-gray-600'
												)}
											>
												{note}
											</span>
										)}
									</td>
									<td className='px-3 py-2 text-right tabular-nums'>
										{row.clicks.toLocaleString('uk-UA')}
									</td>
									<td className='px-3 py-2 text-right tabular-nums'>
										{money(row.cost)}
									</td>
									<td className='px-3 py-2 text-right tabular-nums'>
										{row.conversions.toLocaleString('uk-UA')}
									</td>
									<td className='px-3 py-2 text-right tabular-nums'>
										{money(row.value)}
									</td>
									<td
										className={cn(
											'px-3 py-2 text-right font-medium tabular-nums',
											row.roas_percent === null
												? 'text-gray-400'
												: below
													? 'text-red-700'
													: 'text-emerald-700'
										)}
									>
										{percent(row.roas_percent)}
									</td>
									<td className='px-3 py-2'>
										<select
											aria-label={`Режим реклами: ${row.name}`}
											className={cn(
												'h-9 w-full min-w-44 rounded-md border border-gray-300 px-2 text-sm',
												row.mode === 'always' && 'bg-emerald-50',
												row.mode === 'off' && 'bg-gray-100'
											)}
											value={row.mode}
											disabled={busy}
											onChange={event =>
												onMode(row, event.target.value as AdsMode)
											}
										>
											{MODES.map(mode => (
												<option key={mode} value={mode}>
													{ADS_MODE_LABELS[mode]}
												</option>
											))}
										</select>
									</td>
									<td className='px-3 py-2 text-gray-600'>
										{row.auto_off_until
											? `Автоматика · до ${shortDay(row.auto_off_until)}`
											: row.mode === 'auto'
												? 'Правила стежать'
												: `Ви${row.decided_at ? ` · ${shortDay(row.decided_at)}` : ''}`}
									</td>
								</tr>
							)
						})}
						{rows.length === 0 && (
							<tr>
								<td colSpan={8} className='px-3 py-6 text-center text-gray-500'>
									Нічого не знайдено
								</td>
							</tr>
						)}
					</tbody>
				</table>
			</div>
			<div className='flex flex-wrap items-center justify-between gap-3 text-sm text-gray-500'>
				<p>
					{rows.length === 0
						? 'Показано 0 з 0'
						: `Показано ${start + 1}–${Math.min(start + PAGE_SIZE, rows.length)} з ${rows.length}`}
					. Натисніть на заголовок стовпця, щоб відсортувати. Окупність = продажі ÷
					витрати.
				</p>
				{totalPages > 1 && (
					<nav aria-label='Сторінки таблиці товарів' className='flex items-center gap-1'>
						<Button
							variant='outline'
							size='sm'
							aria-label='Попередня сторінка'
							disabled={page === 1}
							onClick={() => setPage(page - 1)}
						>
							←
						</Button>
						{pageList(page, totalPages).map((item, index) =>
							item === null ? (
								<span key={`gap-${index}`} className='px-1 text-gray-400'>
									…
								</span>
							) : (
								<Button
									key={item}
									size='sm'
									variant={item === page ? 'default' : 'outline'}
									aria-current={item === page ? 'page' : undefined}
									aria-label={`Сторінка ${item}`}
									onClick={() => setPage(item)}
								>
									{item}
								</Button>
							)
						)}
						<Button
							variant='outline'
							size='sm'
							aria-label='Наступна сторінка'
							disabled={page === totalPages}
							onClick={() => setPage(page + 1)}
						>
							→
						</Button>
					</nav>
				)}
			</div>
		</section>
	)
}

export const Ads = () => {
	const queryClient = useQueryClient()
	const { data, isLoading, isError, refetch } = useQuery({
		queryKey: QUERY_KEY,
		queryFn: adsApi.getOverview
	})
	const refresh = () => queryClient.invalidateQueries({ queryKey: QUERY_KEY })

	const setMode = useMutation({
		mutationFn: ({ row, mode }: { row: AdsRow; mode: AdsMode }) =>
			adsApi.setMode(row.sku, mode),
		onSuccess: (_, { row, mode }) => {
			toast.success(`${row.name}: ${ADS_MODE_LABELS[mode].toLowerCase()}`)
			return refresh()
		}
	})
	const snooze = useMutation({
		mutationFn: (row: AdsRow) => adsApi.snooze(row.sku),
		onSuccess: () => {
			toast.success('Залишено в рекламі')
			return refresh()
		}
	})
	const saveRules = useMutation({
		mutationFn: adsApi.updateRules,
		onSuccess: (_, rules) => {
			toast.success(
				rules.autopilot === data?.rules.autopilot
					? 'Правила збережено'
					: rules.autopilot
						? 'Автопілот увімкнено'
						: 'Автопілот вимкнено'
			)
			return refresh()
		}
	})
	const revert = useMutation({
		mutationFn: adsApi.revert,
		onSuccess: () => {
			toast.success('Зміну відкочено')
			return refresh()
		}
	})
	const busy = setMode.isPending || snooze.isPending || revert.isPending

	/** Switching it on hands a decision over, so it is confirmed; switching off never is. */
	const toggleAutopilot = (next: boolean) => {
		if (!data) return
		const { rules } = data
		if (
			next &&
			!window.confirm(
				`Увімкнути автопілот? Товари в режимі «Авто» з ${rules.min_clicks}+ кліками й окупністю нижче ${rules.min_roas_percent} % зніматимуться з реклами на ${rules.retry_days} днів, не більше ${rules.max_off_per_day} на добу. Кожну зміну можна відкотити в журналі.`
			)
		)
			return
		saveRules.mutate({ ...rules, autopilot: next })
	}

	return (
		<div className='space-y-6'>
			<Card>
				<CardHeader>
					<div className='flex flex-wrap items-start justify-between gap-3'>
						<div>
							<CardTitle>Реклама товарів</CardTitle>
							{data && (
								<p className='mt-1 text-sm text-gray-500'>
									Google Shopping · {shortDay(data.period.from)}–
									{shortDay(data.period.to)} (28 днів)
									{data.fetched_at &&
										` · дані Google від ${dayTime(data.fetched_at)}`}
								</p>
							)}
						</div>
						{data && (
							<div className='flex items-center gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3'>
								<Switch
									id='ads-autopilot'
									checked={data.rules.autopilot}
									disabled={saveRules.isPending}
									onCheckedChange={toggleAutopilot}
								/>
								<label htmlFor='ads-autopilot' className='cursor-pointer'>
									<span className='block text-sm font-semibold'>
										Автопілот {data.rules.autopilot ? 'увімкнено' : 'вимкнено'}
									</span>
									<span className='block text-sm text-gray-500'>
										{data.rules.autopilot
											? 'Автоматика сама знімає збиткові товари з реклами'
											: 'Автоматика лише радить, вирішуєте ви'}
									</span>
								</label>
							</div>
						)}
					</div>
				</CardHeader>
				<CardContent className='space-y-6 pt-5'>
					{isLoading ? (
						<p className='text-sm text-gray-500'>Завантаження...</p>
					) : isError || !data ? (
						<div className='space-y-2'>
							<p className='text-sm text-gray-500'>
								Не вдалося завантажити дані реклами
							</p>
							<Button variant='outline' size='sm' onClick={() => refetch()}>
								Спробувати знову
							</Button>
						</div>
					) : (
						<>
							{(data.stats_error || !data.fetched_at) && (
								<div className='flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900'>
									<AlertTriangle className='mt-0.5 size-5 shrink-0' />
									<div>
										<p className='font-medium'>Немає статистики Google Ads</p>
										<p className='text-sm'>
											{data.stats_error ??
												'Доступ до Google Ads не налаштовано на сервері.'}{' '}
											Режими товарів можна змінювати й без неї.
										</p>
									</div>
								</div>
							)}
							<div className='grid gap-4 sm:grid-cols-2 lg:grid-cols-4'>
								<KpiTile
									value={money(data.totals.cost)}
									label='витрачено на рекламу'
								/>
								<KpiTile
									value={money(data.totals.value)}
									label='продажі з реклами'
									hint='за даними Google'
								/>
								<KpiTile
									value={percent(data.totals.roas_percent)}
									label='окупність'
									hint={`поріг у правилах — ${percent(data.rules.min_roas_percent)}`}
								/>
								<KpiTile
									value={`${data.totals.total - data.totals.off - data.totals.auto_off} з ${data.totals.total}`}
									label='товарів рекламується'
									hint={`вимкнено: вами ${data.totals.off}, автопілотом ${data.totals.auto_off}`}
								/>
							</div>
							<Proposals
								rows={data.rows.filter(row => row.proposal)}
								rules={data.rules}
								busy={busy}
								onOff={row => setMode.mutate({ row, mode: 'off' })}
								onKeep={row => snooze.mutate(row)}
							/>
							<ProductsTable
								data={data}
								busy={busy}
								onMode={(row, mode) => setMode.mutate({ row, mode })}
							/>
							<div className='grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]'>
								<section
									aria-labelledby='ads-rules'
									className='space-y-3 rounded-xl border border-gray-200 p-4'
								>
									<h3 id='ads-rules' className='text-lg font-semibold'>
										Правила
									</h3>
									<RulesForm
										key={JSON.stringify(data.rules)}
										rules={data.rules}
										busy={saveRules.isPending}
										onSave={rules => saveRules.mutate(rules)}
									/>
								</section>
								<section
									aria-labelledby='ads-journal'
									className='rounded-xl border border-gray-200 p-4'
								>
									<h3 id='ads-journal' className='mb-2 text-lg font-semibold'>
										Журнал змін
									</h3>
									{data.journal.length === 0 ? (
										<p className='text-sm text-gray-500'>
											Змін ще не було. Тут з&apos;явиться кожне ваше рішення й
											кожна дія автопілота.
										</p>
									) : (
										<ul className='divide-y divide-gray-100'>
											{data.journal.map(entry => (
												<li
													key={entry.id}
													className='flex flex-wrap items-center gap-3 py-2 text-sm'
												>
													<span className='w-24 shrink-0 text-gray-500 tabular-nums'>
														{dayTime(entry.created_at)}
													</span>
													<ActorBadge actor={entry.actor} />
													<span
														className={cn(
															'min-w-0 flex-1',
															entry.reverted_at &&
																'text-gray-400 line-through'
														)}
													>
														{journalText(entry)}
													</span>
													{entry.reverted_at ? (
														<span className='text-xs text-gray-500'>
															відкочено
														</span>
													) : (
														<Button
															variant='outline'
															size='sm'
															disabled={busy}
															onClick={() => revert.mutate(entry.id)}
														>
															Відкотити
														</Button>
													)}
												</li>
											))}
										</ul>
									)}
								</section>
							</div>
						</>
					)}
				</CardContent>
			</Card>
		</div>
	)
}
