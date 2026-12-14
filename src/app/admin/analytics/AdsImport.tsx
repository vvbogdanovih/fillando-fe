import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/common/components/ui/button'
import { Input } from '@/common/components/ui/input'
import { businessApi, type AdsDay } from './business.api'
import { money } from './BusinessTable'
import { sumMoney } from './business.utils'
import { formatDayFull, type AnalyticsPeriod } from './analytics.utils'
import { parseDaily } from './google-csv'

export function AdsImport({
	today,
	onPeriod,
	defaultOpen
}: {
	today: string
	onPeriod: (period: AnalyticsPeriod) => void
	defaultOpen: boolean
}) {
	const client = useQueryClient()
	const [preview, setPreview] = useState<AdsDay[]>([])
	const [error, setError] = useState('')
	const [reading, setReading] = useState(false)
	const [saved, setSaved] = useState<AdsDay[]>([])
	const save = useMutation({
		mutationFn: businessApi.saveAds,
		onSuccess: async (_, days) => {
			setPreview([])
			setSaved(days)
			await client.invalidateQueries({ queryKey: ['business-stats'] })
		}
	})
	const busy = reading || save.isPending
	function reset() {
		setPreview([])
		setSaved([])
		setError('')
		save.reset()
	}
	async function load(files: File[]) {
		reset()
		setReading(true)
		try {
			if (files.length > 2 || files.some(file => file.size > 2e6))
				throw Error('Вибери до двох денних CSV, кожен до 2 МБ.')
			setPreview(parseDaily(await Promise.all(files.map(f => f.text())), today))
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Помилка читання CSV.')
		} finally {
			setReading(false)
		}
	}
	const days = preview.length ? preview : saved
	const costs = days.filter(d => d.spend !== undefined)
	const values = days.filter(d => d.conversion_value !== undefined)
	return (
		<details
			className='rounded-xl border border-gray-200 bg-white p-4 text-sm'
			open={defaultOpen || days.length > 0 || !!error || save.isError}
		>
			<summary className='cursor-pointer font-semibold'>
				Додати або виправити дані Google Ads
			</summary>
			<p className='my-3 text-gray-600'>
				Вибери український CSV «Часові ряди» з вартістю за день. Для ROAS додай «Діаграму
				часових рядів» із цінністю конверсії. Бери підсумок усіх кампаній магазину в гривнях
				за київським часом.
			</p>
			<Input
				className='max-w-xl'
				aria-label='Денні звіти Google Ads'
				disabled={busy}
				type='file'
				accept='.csv'
				multiple
				onChange={e => {
					const files = Array.from(e.target.files ?? [])
					e.target.value = ''
					if (files.length) void load(files)
				}}
			/>
			<form
				className='mt-4 flex flex-wrap items-end gap-3'
				onSubmit={e => {
					e.preventDefault()
					const form = new FormData(e.currentTarget)
					reset()
					setPreview([{ day: String(form.get('day')), spend: Number(form.get('spend')) }])
				}}
			>
				<label>
					Дата
					<Input name='day' type='date' defaultValue={today} max={today} required />
				</label>
				<label>
					Витрати, ₴
					<Input
						name='spend'
						className='w-36'
						type='number'
						step='0.01'
						min='0'
						max='1000000000'
						required
					/>
				</label>
				<Button variant='outline' disabled={busy}>
					Ввести за день
				</Button>
			</form>
			{error && (
				<p role='alert' className='mt-3 text-red-700'>
					{error}
				</p>
			)}
			{save.isError && (
				<p role='alert' className='mt-3 text-red-700'>
					Не вдалося зберегти дані. Перевір файл і повтори імпорт.
				</p>
			)}
			{days.length > 0 && (
				<div className='mt-4 space-y-2 rounded-lg bg-gray-50 p-3'>
					<p role='status' className='font-medium'>
						{preview.length ? 'Попередній перегляд' : 'Збережено'} ·{' '}
						{formatDayFull(days[0].day)} – {formatDayFull(days[days.length - 1].day)}
					</p>
					{costs.length > 0 && (
						<p>
							Витрати за {costs.length} дн. ·{' '}
							{money(sumMoney(costs, d => d.spend ?? 0))}
						</p>
					)}
					{values.length > 0 && (
						<p>
							Цінність за {values.length} дн. ·{' '}
							{money(sumMoney(values, d => d.conversion_value ?? 0))}
						</p>
					)}
					{preview.length ? (
						<>
							<p>
								Збереження замінить лише вказані показники за ці дати, включно з
								днями поза вибраним періодом.
							</p>
							<Button size='sm' disabled={busy} onClick={() => save.mutate(preview)}>
								Зберегти в аналітиці
							</Button>{' '}
							<Button variant='ghost' size='sm' disabled={busy} onClick={reset}>
								Скасувати
							</Button>
						</>
					) : (
						<Button
							size='sm'
							variant='outline'
							onClick={() =>
								onPeriod({ from: days[0].day, to: days[days.length - 1].day })
							}
						>
							Переглянути цей період
						</Button>
					)}
				</div>
			)}
		</details>
	)
}
