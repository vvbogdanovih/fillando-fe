import { API_URLS } from '@/common/constants/api-routes.constants'
import { CACHE_TAGS } from '@/common/constants/cache-tags.constants'
import { serverFetch } from './server-fetch.utils'

/**
 * A category's photo from the admin, read as its own page reads it — the same URL and tags, one
 * Data Cache entry (like the hub's tiles), so the header's «Каталог» panel and the home page's
 * menu cost no extra request. Decoration: a failure, or a link that is not a category's own
 * `/<slug>` address, gives `null` — a plain tile.
 */
export async function categoryImage(href: string): Promise<string | null> {
	if (!/^\/[^/?#]+$/.test(href)) return null
	const category = await serverFetch<{ image?: string | null }>(
		API_URLS.CATEGORIES.BY_SLUG(href.slice(1)),
		{ next: { tags: [CACHE_TAGS.CATEGORIES] } }
	).catch(() => null)
	return category?.image ?? null
}
