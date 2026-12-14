import * as z from 'zod'
import { API_URLS } from '@/common/constants'
import { httpService } from '@/common/services/http.service'
import type { OrderStatsQuery } from './analytics.api'

const day = z.object({
	day: z.string(),
	spend: z.number().optional(),
	clicks: z.number().optional(),
	impressions: z.number().optional(),
	conversion_value: z.number().optional()
})

const businessSchema = z.object({
	sales: z.array(
		z.object({
			id: z.string(),
			number: z.string(),
			day: z.string(),
			revenue: z.number(),
			estimated_cost: z.number().nullable(),
			google_click: z.boolean(),
			purchase_number: z.number().nullable(),
			previous_day: z.string().nullable()
		})
	),
	ads: z.array(day),
	customers: z.number(),
	returning_customers: z.number()
})

export type AdsDay = z.infer<typeof day>
export type BusinessData = z.infer<typeof businessSchema>
export type Sale = BusinessData['sales'][number]

export const businessApi = {
	get: (params: OrderStatsQuery): Promise<BusinessData> =>
		httpService.get(API_URLS.ANALYTICS.BASE, { params, schema: businessSchema }),
	saveAds: (days: AdsDay[]): Promise<{ days: number }> =>
		httpService.put(
			API_URLS.ANALYTICS.ADS,
			{ days },
			{ schema: z.object({ days: z.number() }) }
		)
}
