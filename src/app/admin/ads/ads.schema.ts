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
	snooze_days: z.number(),
	/** Off: the rules only propose. On: the backend switches `auto` SKUs off by itself. */
	autopilot: z.boolean(),
	retry_days: z.number(),
	max_off_per_day: z.number()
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
	/** The autopilot holds this `auto` SKU out of paid ads until then. */
	auto_off_until: z.string().nullable(),
	/** The rules advise switching this SKU off. Never true for a pinned or snoozed SKU. */
	proposal: z.boolean()
})
export type AdsRow = z.infer<typeof adsRowSchema>

export const adsJournalEntrySchema = z.object({
	id: z.string(),
	sku: z.string(),
	name: z.string(),
	action: z.enum(['mode', 'snooze', 'auto_off']),
	actor: z.enum(['owner', 'auto']),
	/** For `auto_off`: the figures the autopilot acted on. */
	reason: z.string().nullable(),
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
		off: z.number(),
		auto_off: z.number()
	}),
	rows: z.array(adsRowSchema),
	journal: z.array(adsJournalEntrySchema)
})
export type AdsOverview = z.infer<typeof adsOverviewSchema>

/** The form's own check: the same bounds the backend DTO enforces. */
export const adsRulesFormSchema = z.object({
	min_clicks: z.number().int().min(1).max(100000),
	min_roas_percent: z.number().int().min(0).max(100000),
	snooze_days: z.number().int().min(1).max(365),
	retry_days: z.number().int().min(1).max(365),
	max_off_per_day: z.number().int().min(1).max(50)
})

export type AdsFilter = 'all' | 'proposals' | 'auto_off' | AdsMode

export const filterRows = (rows: AdsRow[], filter: AdsFilter, query: string): AdsRow[] => {
	const needle = query.trim().toLowerCase()
	return rows.filter(row => {
		if (filter === 'proposals' && !row.proposal) return false
		if (filter === 'auto_off' && !row.auto_off_until) return false
		if (
			filter !== 'all' &&
			filter !== 'proposals' &&
			filter !== 'auto_off' &&
			row.mode !== filter
		)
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
	if (row.auto_off_until) return 'Вимкнено автопілотом'
	if (row.snoozed_until) return 'Залишено, без нагадувань'
	const weak = row.cost > 0 && (row.roas_percent ?? 0) < rules.min_roas_percent
	if (weak && row.clicks < rules.min_clicks)
		return `Замало кліків: ${row.clicks} з ${rules.min_clicks}`
	return null
}

export type AdsSortKey = 'name' | 'clicks' | 'cost' | 'conversions' | 'value' | 'roas_percent'
export type AdsSort = { key: AdsSortKey; dir: 'asc' | 'desc' }

/** The backend's own order: what costs the most comes first. */
export const DEFAULT_ADS_SORT: AdsSort = { key: 'cost', dir: 'desc' }

/**
 * A SKU with nothing spent has no payback at all — it goes last in either direction, so
 * «найгірша окупність» shows the SKUs that lose money, not the hundreds that were never clicked.
 */
export const sortRows = (rows: AdsRow[], sort: AdsSort): AdsRow[] => {
	const sign = sort.dir === 'asc' ? 1 : -1
	return [...rows].sort((a, b) => {
		if (sort.key === 'name') return sign * a.name.localeCompare(b.name, 'uk')
		const x = a[sort.key]
		const y = b[sort.key]
		if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1
		return sign * (x - y) || b.cost - a.cost
	})
}
