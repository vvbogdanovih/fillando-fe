import { httpService } from '@/common/services/http.service'
import { API_URLS } from '@/common/constants'
import { adsOverviewSchema, type AdsMode, type AdsRules } from './ads.schema'

export const adsApi = {
	/** Everything the page shows, in one read: the figures are kept by the backend for 30 minutes. */
	getOverview: () => httpService.get(API_URLS.ADS_CONTROL.BASE, { schema: adsOverviewSchema }),

	setMode: (sku: string, mode: AdsMode) =>
		httpService.patch(API_URLS.ADS_CONTROL.PRODUCT(sku), { mode }),

	/** «Залишити»: the SKU keeps advertising and is not proposed again for `snooze_days`. */
	snooze: (sku: string) => httpService.post(API_URLS.ADS_CONTROL.PRODUCT_SNOOZE(sku)),

	updateRules: (rules: AdsRules) => httpService.put(API_URLS.ADS_CONTROL.RULES, rules),

	/** 409 when the SKU's mode was changed again after this entry — the toast says so. */
	revert: (id: string) => httpService.post(API_URLS.ADS_CONTROL.JOURNAL_REVERT(id))
}
