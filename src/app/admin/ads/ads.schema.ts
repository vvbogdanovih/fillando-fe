import '@/common/lib/zod-locale'
import * as z from 'zod'

/** Mirrors `AdsOverviewDto` in fillando-be `src/modules/ads-control/ads-control.dto.ts`. */

export const adsModeSchema = z.enum(['auto', 'always', 'off'])
export type AdsMode = z.infer<typeof adsModeSchema>

export const ADS_MODE_LABELS: Record<AdsMode, string> = {
	auto: 'Авто',
	always: 'Завжди рекламувати',
	off: 'Не рекламувати'
}

export const adsRulesSchema = z.object({
	min_clicks: z.number(),
	min_roas_percent: z.number(),
	snooze_days: z.number()
})
export type AdsRules = z.infer<typeof adsRulesSchema>

export const adsRowSchema = z.object({
	sku: z.string(),
	name: z.string(),
	slug: z.string(),
	clicks: z.number(),
	cost: z.number(),
	conversions: z.number(),
	value: z.number(),
	/** Sales per hryvnia spent, whole percent; null when nothing was spent. */
	roas_percent: z.number().nullable(),
	mode: adsModeSchema,
	decided_at: z.string().nullable(),
	snoozed_until: z.string().nullable(),
	/** The rules advise switching this SKU off. Never true for a pinned or snoozed SKU. */
	proposal: z.boolean()
})
export type AdsRow = z.infer<typeof adsRowSchema>

export const adsJournalEntrySchema = z.object({
	id: z.string(),
	sku: z.string(),
	name: z.string(),
	action: z.enum(['mode', 'snooze']),
	from: adsModeSchema.nullable(),
	to: adsModeSchema.nullable(),
	created_at: z.string(),
	reverted_at: z.string().nullable()
})
export type AdsJournalEntry = z.infer<typeof adsJournalEntrySchema>

export const adsOverviewSchema = z.object({
	period: z.object({ from: z.string(), to: z.string() }),
	fetched_at: z.string().nullable(),
	/** Why there are no Google Ads figures; the modes stay editable either way. */
	stats_error: z.string().nullable(),
	rules: adsRulesSchema,
	totals: z.object({
		cost: z.number(),
		value: z.number(),
		clicks: z.number(),
		conversions: z.number(),
		roas_percent: z.number().nullable(),
		total: z.number(),
		off: z.number()
	}),
	rows: z.array(adsRowSchema),
	journal: z.array(adsJournalEntrySchema)
})
export type AdsOverview = z.infer<typeof adsOverviewSchema>

/** The form's own check: the same bounds the backend DTO enforces. */
export const adsRulesFormSchema = z.object({
	min_clicks: z.number().int().min(1).max(100000),
	min_roas_percent: z.number().int().min(0).max(100000),
	snooze_days: z.number().int().min(1).max(365)
})

export type AdsFilter = 'all' | 'proposals' | AdsMode

export const filterRows = (rows: AdsRow[], filter: AdsFilter, query: string): AdsRow[] => {
	const needle = query.trim().toLowerCase()
	return rows.filter(row => {
		if (filter === 'proposals' ? !row.proposal : filter !== 'all' && row.mode !== filter)
			return false
		return (
			!needle ||
			row.name.toLowerCase().includes(needle) ||
			row.sku.toLowerCase().includes(needle)
		)
	})
}

/** Why an `auto` SKU with poor figures is not proposed yet — said in the row, not left to guess. */
export const rowNote = (row: AdsRow, rules: AdsRules): string | null => {
	if (row.proposal) return 'Радить вимкнути'
	if (row.mode !== 'auto') return null
	if (row.snoozed_until) return 'Залишено, без нагадувань'
	const weak = row.cost > 0 && (row.roas_percent ?? 0) < rules.min_roas_percent
	if (weak && row.clicks < rules.min_clicks)
		return `Замало кліків: ${row.clicks} з ${rules.min_clicks}`
	return null
}
