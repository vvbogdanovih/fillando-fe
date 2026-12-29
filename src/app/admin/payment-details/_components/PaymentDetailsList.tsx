'use client'

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
	CopyIcon,
	PencilIcon,
	SendIcon,
	Trash2Icon,
	PlusIcon,
	CheckCircle2Icon
} from 'lucide-react'
import toast from 'react-hot-toast'
import { Button } from '@/common/components/ui/button'
import { Card } from '@/common/components/ui/card'
import { Badge } from '@/common/components/ui/badge'
import { paymentDetailsApi } from '../payment-details.api'
import { DeleteConfirmDialog } from '@/app/admin/vendors/_components/DeleteConfirmDialog'
import type { PaymentDetail } from '../payment-details.schema'

function formatFullName(row: PaymentDetail) {
	return [row.last_name, row.first_name, row.middle_name].filter(Boolean).join(' ')
}

type CopyTarget = 'plain' | 'telegram'

/**
 * For Telegram the numbers go in backticks: they become monospace once the message is sent, so
 * the buyer copies the IBAN or the tax id with one tap. Other apps would show the backticks.
 */
function formatForCopy(row: PaymentDetail, target: CopyTarget) {
	const number = (value: string) => (target === 'telegram' ? `\`${value}\`` : value)
	return [
		`ФОП ${formatFullName(row)}`,
		`IBAN ${number(row.iban)}`,
		`ІПН/ЄДРПОУ ${number(row.edrpou)}`
	].join('\n')
}

async function copyDetails(row: PaymentDetail, target: CopyTarget) {
	try {
		await navigator.clipboard.writeText(formatForCopy(row, target))
		toast.success(target === 'telegram' ? 'Скопійовано для Telegram' : 'Реквізити скопійовано')
	} catch {
		toast.error('Не вдалося скопіювати')
	}
}

interface PaymentDetailsListProps {
	records: PaymentDetail[]
	editingId: string | null
	onEdit: (row: PaymentDetail | null) => void
	onCreate: () => void
}

export const PaymentDetailsList = ({
	records,
	editingId,
	onEdit,
	onCreate
}: PaymentDetailsListProps) => {
	const queryClient = useQueryClient()
	const [deletingId, setDeletingId] = useState<string | null>(null)

	const { mutate: deleteRecord, isPending: isDeleting } = useMutation({
		mutationFn: (id: string) => paymentDetailsApi.delete(id),
		onSuccess: (_, id) => {
			void queryClient.invalidateQueries({ queryKey: ['payment-details'] })
			setDeletingId(null)
			if (editingId === id) onEdit(null)
			toast.success('Запис видалено')
		},
		onError: (err: Error) => {
			toast.error(err.message || 'Помилка видалення')
		}
	})

	const { mutate: activateRecord, isPending: isActivating } = useMutation({
		mutationFn: (id: string) => paymentDetailsApi.activate(id),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: ['payment-details'] })
			toast.success('Активні реквізити оновлено')
		},
		onError: (err: Error) => {
			toast.error(err.message || 'Помилка активації')
		}
	})

	const sorted = [...records].sort(
		(a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
	)

	return (
		<div className='h-full p-4 sm:p-6'>
			<Card className='flex max-h-full flex-col overflow-hidden'>
				<div className='flex shrink-0 items-center justify-between border-b border-gray-200 px-4 py-4 sm:px-6'>
					<h2 className='text-sm font-semibold text-gray-900'>Реквізити оплати</h2>
					<Button size='sm' onClick={onCreate}>
						<PlusIcon className='size-4' />
						Додати
					</Button>
				</div>

				<div className='min-h-0 overflow-auto'>
					{sorted.length === 0 ? (
						<div className='flex flex-col items-center justify-center gap-4 px-4 py-16 text-center'>
							<p className='max-w-sm text-sm text-gray-500'>
								Поки що немає жодного набору реквізитів. Додайте перший запис, щоб
								покупці могли бачити актуальні дані для оплати.
							</p>
							<Button size='sm' onClick={onCreate}>
								<PlusIcon className='size-4' />
								Додати перший запис
							</Button>
						</div>
					) : (
						<div className='overflow-x-auto'>
							<table className='w-full min-w-[720px] border-collapse text-left text-sm'>
								<thead>
									<tr className='border-b border-gray-200 bg-gray-50 text-xs font-medium tracking-wide text-gray-500 uppercase'>
										<th className='py-3 pr-3 pl-4 sm:pl-6'>ПІБ</th>
										<th className='px-3 py-3'>IBAN</th>
										<th className='px-3 py-3'>ЄДРПОУ</th>
										<th className='px-3 py-3'>Банк</th>
										<th className='px-3 py-3'>Статус</th>
										<th className='py-3 pr-4 pl-3 text-right sm:pr-6'>Дії</th>
									</tr>
								</thead>
								<tbody>
									{sorted.map(row => {
										const active = row.is_available
										return (
											<tr
												key={row._id}
												className={`border-b border-gray-100 transition-colors last:border-b-0 hover:bg-gray-50/80 ${
													editingId === row._id ? 'bg-gray-50' : ''
												}`}
											>
												<td className='min-w-[160px] py-3 pr-3 pl-4 font-medium text-gray-900 sm:pl-6'>
													{formatFullName(row)}
												</td>
												<td className='px-3 py-3'>
													<code
														className='text-xs text-gray-700 sm:text-sm'
														title={row.iban}
													>
														{row.iban}
													</code>
												</td>
												<td className='px-3 py-3 text-gray-800'>
													{row.edrpou}
												</td>
												<td
													className='max-w-[160px] px-3 py-3 text-gray-800'
													title={row.bank_name}
												>
													<span className='line-clamp-2'>
														{row.bank_name}
													</span>
												</td>
												<td className='px-3 py-3'>
													{active ? (
														<Badge
															variant='default'
															className='shrink-0 gap-1'
														>
															<CheckCircle2Icon className='size-3' />
															Активні
														</Badge>
													) : (
														<span className='text-xs text-gray-400'>
															—
														</span>
													)}
												</td>
												<td className='py-3 pr-4 pl-3 text-right sm:pr-6'>
													<div className='flex items-center justify-end gap-1'>
														{!active && (
															<Button
																size='sm'
																variant='secondary'
																className='h-8'
																disabled={isActivating}
																onClick={() =>
																	activateRecord(row._id)
																}
															>
																Зробити активними
															</Button>
														)}
														<Button
															size='icon-sm'
															variant='ghost'
															onClick={() =>
																void copyDetails(row, 'plain')
															}
															title='Скопіювати реквізити'
															aria-label='Скопіювати реквізити'
														>
															<CopyIcon className='size-3.5' />
														</Button>
														<Button
															size='icon-sm'
															variant='ghost'
															onClick={() =>
																void copyDetails(row, 'telegram')
															}
															title='Скопіювати для Telegram'
															aria-label='Скопіювати для Telegram'
														>
															<SendIcon className='size-3.5' />
														</Button>
														<Button
															size='icon-sm'
															variant='ghost'
															onClick={() => onEdit(row)}
															title='Редагувати'
															aria-label='Редагувати'
														>
															<PencilIcon className='size-3.5' />
														</Button>
														<Button
															size='icon-sm'
															variant='ghost'
															onClick={() => setDeletingId(row._id)}
															title='Видалити'
														>
															<Trash2Icon className='text-destructive size-3.5' />
														</Button>
													</div>
												</td>
											</tr>
										)
									})}
								</tbody>
							</table>
						</div>
					)}
				</div>
			</Card>
			<DeleteConfirmDialog
				open={!!deletingId}
				onOpenChange={open => !open && setDeletingId(null)}
				title='Видалити реквізити?'
				description='Цю дію неможливо скасувати. Запис буде остаточно видалено з системи.'
				onConfirm={() => deletingId && deleteRecord(deletingId)}
				isPending={isDeleting}
			/>
		</div>
	)
}
