import { redirect } from 'next/navigation'
import { UI_URLS } from '@/common/constants'

// The page moved into the dashboard as a tab, next to finance and advertising totals; the old
// address keeps working for anyone who saved it.
export default function AdsPage() {
	redirect(UI_URLS.ADMIN.ADS)
}
