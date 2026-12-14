import type { ReactNode } from 'react'
import { formatUah } from '@/common/utils/price.utils'
import { formatPercent } from './analytics.utils'
import { ratio } from './business.utils'

export const money = (n: number | null | undefined) =>
	n == null ? '—' : formatUah(Math.round(n * 100) / 100)
export const percent = (n: number | null, d: number | null) => {
	const r = ratio(n, d)
	return r === null ? '—' : formatPercent(r * 100)
}

export function BusinessTable({
	title,
	columns,
	children,
	empty
}: {
	title: string
	columns: string[]
	children: ReactNode
	empty?: boolean
}) {
	return (
		<div className='max-h-[28rem] overflow-auto rounded-xl border border-gray-200 bg-white'>
			<table className='w-full text-right text-sm whitespace-nowrap tabular-nums'>
				<caption className='sr-only'>{title}</caption>
				<thead className='sticky top-0 bg-gray-50 text-gray-600'>
					<tr>
						{columns.map(label => (
							<th
								key={label}
								scope='col'
								className='px-4 py-3 font-medium first:text-left'
							>
								{label}
							</th>
						))}
					</tr>
				</thead>
				<tbody className='divide-y divide-gray-100 [&_td]:px-4 [&_td]:py-3 [&_td:first-child]:text-left [&_tr:hover]:bg-gray-50'>
					{empty ? (
						<tr>
							<td colSpan={columns.length} className='text-gray-500'>
								Немає даних для показу.
							</td>
						</tr>
					) : (
						children
					)}
				</tbody>
			</table>
		</div>
	)
}
