'use client'

import { useMemo } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/common/components/ui/button'
import { businessApi } from './business.api'
import { summarize } from './business.utils'
import {
	formatPeriod,
	matchPreset,
	parseAnalyticsParams,
	todayKyiv,
	type AnalyticsPeriod
} from './analytics.utils'
import { PeriodPicker } from './PeriodPicker'
import { DashboardSkeleton } from './DashboardSkeleton'
import { FinancePanel, RepeatPanel } from './SalesPanels'
import { AdvertisingPanel } from './AdvertisingPanel'

export function BusinessAnalytics({ view }: { view: 'finance' | 'ads' | 'repeat' }) {
	const router = useRouter()
	const path = usePathname()
	const params = useSearchParams()
	const today = useMemo(() => todayKyiv(), [])
	const period = parseAnalyticsParams(new URLSearchParams(params.toString()), today)
	const change = ({ from, to }: AnalyticsPeriod) =>
		router.replace(path + '?' + new URLSearchParams({ view, from, to }), { scroll: false })
	const { data, isLoading, isError, refetch } = useQuery({
		queryKey: ['business-stats', period.from, period.to],
		queryFn: () => businessApi.get({ date_from: period.from, date_to: period.to }),
		staleTime: 60000
	})
	const summary = data ? summarize(data, period) : null
	return (
		<div className='space-y-4'>
			<PeriodPicker
				period={period}
				preset={matchPreset(period, today)}
				today={today}
				onChange={change}
			/>
			<p className='text-sm text-gray-600'>
				{formatPeriod(period)} · За датою оформлення в Києві. Враховано лише виконані й
				оплачені замовлення.
			</p>
			{isLoading ? (
				<DashboardSkeleton />
			) : isError || !summary ? (
				<div role='alert'>
					Не вдалося завантажити дані.{' '}
					<Button variant='outline' onClick={() => void refetch()}>
						Повторити
					</Button>
				</div>
			) : view === 'ads' ? (
				<AdvertisingPanel summary={summary} today={today} onPeriod={change} />
			) : view === 'finance' ? (
				<FinancePanel summary={summary} />
			) : (
				<RepeatPanel summary={summary} />
			)}
		</div>
	)
}
