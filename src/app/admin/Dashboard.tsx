'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { cn } from '@/common/utils/shad-cn.utils'
import { Ads } from './ads/Ads'
import { BusinessAnalytics } from './analytics/BusinessAnalytics'
import { OrdersAnalytics } from './analytics/OrdersAnalytics'
import { NovaPostSyncSection } from './nova-post/NovaPostSyncSection'
import { PromSyncSection } from './prom/PromSyncSection'

const views = [
	['orders', 'Замовлення'],
	['finance', 'Фінанси'],
	['ads', 'Реклама'],
	['ad-products', 'Реклама товарів'],
	['repeat', 'Повторні покупки']
] as const

export const Dashboard = () => {
	const params = useSearchParams()
	const view = views.find(([key]) => key === params.get('view'))?.[0] ?? 'orders'
	return (
		<div className='p-4 sm:p-6'>
			<h1 className='text-2xl font-semibold text-gray-900'>Аналітика магазину</h1>
			<nav
				aria-label='Аналітика магазину'
				className='mt-4 flex flex-wrap gap-1 border-b border-gray-200'
			>
				{views.map(([key, label]) => {
					const next = new URLSearchParams(params.toString())
					if (key === 'orders') next.delete('view')
					else next.set('view', key)
					return (
						<Link
							key={key}
							href={next.size ? '?' + next.toString() : '/admin'}
							scroll={false}
							aria-current={key === view ? 'page' : undefined}
							className={cn(
								'border-b-2 px-3 py-2 text-sm font-medium',
								key === view
									? 'border-emerald-700 text-emerald-800'
									: 'border-transparent text-gray-600 hover:bg-gray-50'
							)}
						>
							{label}
						</Link>
					)
				})}
			</nav>
			<section className='mt-5' aria-label='Показники'>
				{view === 'orders' ? (
					<OrdersAnalytics />
				) : view === 'ad-products' ? (
					<Ads />
				) : (
					<BusinessAnalytics view={view} />
				)}
			</section>
			<section className='mt-10 space-y-4' aria-labelledby='admin-data-heading'>
				<h2 id='admin-data-heading' className='text-sm font-medium text-gray-700'>
					Дані та інтеграції
				</h2>
				<NovaPostSyncSection />
				<PromSyncSection />
			</section>
		</div>
	)
}
