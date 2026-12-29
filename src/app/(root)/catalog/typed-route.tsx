import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import type { Crumb } from '@/common/components/Breadcrumbs'
import { UI_URLS } from '@/common/constants/ui-routes.constants'
import { loadCatalogTree, loadCategoryAncestors } from '@/common/utils/catalog-tree.server'
import { findTreeNode, type CatalogTreeNode } from '@/common/utils/catalog-tree.utils'
import type { MovedTargetDecision } from '@/common/utils/moved-route.server'
import { CATALOG_INTRO_HTML } from './catalog-intro'
import { hubDecision } from './catalog-hub'
import { loadCategoryLandings, loadHub } from './catalog-hub.server'
import { CatalogHub } from './CatalogHub'
import { TypedCatalogPage } from './TypedCatalogPage'
import {
	emptyFilters,
	hasFilters,
	parseListingParams,
	sameFilters,
	type TypedFilterState
} from './typed-filters'
import {
	loadTypedListing,
	scopeDefinitions,
	toSearchParams,
	typedListingMetadata,
	type TypedListing
} from './typed-listing.server'
import { landingCanonical, landingRedirect, type TypedListingDecision } from './typed-indexing'
import type { PublicCategory } from './typed-catalog.types'

type RawSearchParams = Record<string, string | string[] | undefined>

/** `GET /landings/slug/:category/:landing` of a v2 category: typed pins in `filters_v2`. */
export interface TypedLanding {
	slug: string
	h1: string
	title: string
	meta_description: string
	intro_html: string
	bottom_html: string
	faq: { q: string; a: string }[]
	filters_v2: Partial<TypedFilterState>
}

const pinnedOf = (landing: Pick<TypedLanding, 'filters_v2'>): TypedFilterState => ({
	...emptyFilters(),
	...landing.filters_v2,
	attributes: (landing.filters_v2.attributes ?? []) as TypedFilterState['attributes']
})

/**
 * The whole catalogue is the hub (Plan-0010 P20); a group lists every product of its branch under
 * its sub-categories (owner, 2026-12-13: a click on a tile was one more step to the products, and
 * many branches hold a handful); a product category lists its own.
 */
const isGroup = (category: PublicCategory | null): boolean => category?.kind === 'group'

/**
 * The product categories of a branch, at any depth and in the tree's order — what a group's
 * `category=` may name, and the order of its «Категорія» filter (the order of the tiles).
 */
function productCategoryIds(nodes: CatalogTreeNode[]): string[] {
	const ids: string[] = []
	const stack = [...nodes].reverse()
	while (stack.length) {
		const node = stack.pop()!
		if (node.kind === 'product') ids.push(node.id)
		for (let index = node.children.length - 1; index >= 0; index--)
			stack.push(node.children[index])
	}
	return ids
}

/**
 * A group's listing: every product below it, the SEO matrix of a listing (TD-0013 §2 — the bare
 * address and `?page=N` self-canonical, a narrowing or a view `noindex, follow`), and the
 * sub-categories for the band above the grid. A published group the tree pruned holds no active
 * SKU: an empty listing, `noindex`.
 */
async function resolveGroup(category: PublicCategory, searchParams: RawSearchParams) {
	const tree = await loadCatalogTree()
	const nodes = findTreeNode(tree, category._id)?.children ?? []
	const categoryOrder = productCategoryIds(nodes)
	const listing = await loadTypedListing(category, searchParams, categoryOrder)
	return { listing, nodes, categoryOrder }
}

/** A hub's scope from the public tree: the nodes below it, their SKUs and the SEO decision. */
async function resolveHub(category: PublicCategory | null, searchParams: RawSearchParams) {
	const tree = await loadCatalogTree()
	const node = category ? findTreeNode(tree, category._id) : null
	const nodes = category ? (node?.children ?? []) : tree
	// A published group the tree pruned holds no active SKU: the known empty state (noindex).
	const total = category ? (node?.count ?? 0) : tree.reduce((sum, row) => sum + row.count, 0)
	const path = category ? `/${category.slug}` : UI_URLS.CATALOG.ROOT
	const decision = hubDecision(path, toSearchParams(searchParams), total === 0)
	return { nodes, total, path, decision }
}

/** A hub's decision in the shape of a listing, for the shared metadata author. */
const hubListing = (path: string, decision: TypedListingDecision): TypedListing => ({
	path,
	state: null,
	response: null,
	query: null,
	decision
})

/** A v2 product category or one of its typed landings, decided against the SEO matrix. */
async function resolve(
	category: PublicCategory,
	searchParams: RawSearchParams,
	landing: TypedLanding | null
) {
	const listing = await loadTypedListing(
		category,
		searchParams,
		[category._id],
		landing ? { slug: landing.slug, pinned: pinnedOf(landing) } : null
	)
	const landings = landing ? null : await loadCategoryLandings(category._id)
	// A narrowing exactly equal to a published landing lists the same products. The visitor who
	// ticked the filter stays on the listing, where it can be widened or removed (owner,
	// 2026-12-29); search engines get the landing as the canonical. Only an old v1 address, which
	// the filters never produce, is still redirected to the landing in its one hop.
	// A page past the end stays the 404 it is.
	const decision = listing.decision
	const source =
		decision.kind === 'redirect'
			? new URL(decision.to, 'http://local').searchParams
			: toSearchParams(searchParams)
	const state =
		decision.kind === 'redirect'
			? parseListingParams(source, scopeDefinitions(category))
			: listing.state
	if (decision.kind !== 'not_found' && state && !state.view && hasFilters(state.filters)) {
		const match = (landings ?? []).find(
			row =>
				row.filters_v2 &&
				sameFilters(
					state.filters,
					pinnedOf({ filters_v2: row.filters_v2 as TypedLanding['filters_v2'] })
				)
		)
		if (match)
			listing.decision =
				decision.kind === 'redirect'
					? {
							kind: 'redirect',
							to: landingRedirect(`/${category.slug}`, match.slug, state.page, source)
						}
					: landingCanonical(`/${category.slug}`, match.slug, state.page)
	}
	return { listing, landings }
}

/**
 * SERVER ONLY. What a typed address answers for a query — its own redirect, a 404, or `null` (it
 * renders): an old address of a moved category follows it in one hop (P03).
 */
export async function typedRouteDecision(
	category: PublicCategory,
	searchParams: RawSearchParams
): Promise<MovedTargetDecision> {
	const decision = isGroup(category)
		? (await resolveGroup(category, searchParams)).listing.decision
		: (await resolve(category, searchParams, null)).listing.decision
	if (decision.kind === 'not_found') return { kind: 'not_found' }
	if (decision.kind === 'redirect') return { kind: 'redirect', to: decision.to }
	return null
}

/**
 * SERVER ONLY. Metadata for the whole catalogue (`category = null`), a group, a v2 product
 * category or one of its typed landings. The 404/redirect is raised here as well as in the
 * page, so metadata never describes a page that does not exist. Real status codes also need
 * these routes to have no `loading.tsx`: a streaming boundary commits a 200 first.
 */
export async function typedRouteMetadata(
	category: PublicCategory | null,
	searchParams: RawSearchParams,
	landing: TypedLanding | null = null
): Promise<Metadata> {
	// A landing belongs to a product category (the writer refuses a group): never to a hub.
	if (landing && (!category || isGroup(category))) notFound()
	const listing = !category
		? await resolveHub(null, searchParams).then(hub => hubListing(hub.path, hub.decision))
		: isGroup(category)
			? (await resolveGroup(category, searchParams)).listing
			: (await resolve(category, searchParams, landing)).listing
	if (listing.decision.kind === 'not_found') notFound()
	if (listing.decision.kind === 'redirect') permanentRedirect(listing.decision.to)
	return typedListingMetadata(category, listing, landing)
}

/** Головна → Каталог → the category's path → the landing; `null` when the path became hidden. */
async function trailOf(
	category: PublicCategory | null,
	landing: TypedLanding | null
): Promise<Crumb[] | null> {
	// A path too long to embed is read whole (D06.4); hidden since the detail was read → null.
	const ancestors = category?.ancestors_paged
		? await loadCategoryAncestors(category._id)
		: (category?.ancestors ?? [])
	if (!ancestors) return null
	return [
		{ name: 'Головна', href: UI_URLS.HOME },
		{ name: 'Каталог', href: UI_URLS.CATALOG.ROOT },
		...(category
			? [...ancestors, category].map(row => ({
					name: row.name,
					href: `/${row.slug}`
				}))
			: []),
		...(landing && category
			? [{ name: landing.h1, href: `/${category.slug}/${landing.slug}` }]
			: [])
	]
}

export async function TypedRoute({
	category,
	searchParams,
	landing = null
}: {
	category: PublicCategory | null
	searchParams: RawSearchParams
	landing?: TypedLanding | null
}) {
	if (!category) {
		if (landing) notFound()
		const hub = await resolveHub(null, searchParams)
		if (hub.decision.kind === 'redirect') permanentRedirect(hub.decision.to)
		if (hub.decision.kind === 'not_found') notFound()
		const crumbs = await trailOf(null, null)
		if (!crumbs) notFound()
		return (
			<CatalogHub
				h1='Каталог товарів'
				crumbs={crumbs}
				total={hub.total}
				// The whole catalogue's intro is storefront copy in code (owner, 2026-11-03).
				introHtml={CATALOG_INTRO_HTML}
				bottomHtml={null}
				data={await loadHub(null, hub.nodes)}
				root
			/>
		)
	}
	if (isGroup(category)) {
		if (landing) notFound()
		const { listing, nodes, categoryOrder } = await resolveGroup(category, searchParams)
		if (listing.decision.kind === 'redirect') permanentRedirect(listing.decision.to)
		if (listing.decision.kind === 'not_found' || !listing.response || !listing.query) notFound()
		const crumbs = await trailOf(category, null)
		if (!crumbs) notFound()
		const hub = await loadHub(category, nodes, { strips: false })
		return (
			<Suspense>
				<TypedCatalogPage
					scope={{
						categoryId: category._id,
						path: listing.path,
						name: category.name,
						h1: category.seo.h1?.trim() || category.name,
						crumbs,
						definitions: [],
						introHtml: category.seo.intro_html ?? null,
						bottomHtml: category.seo.bottom_html ?? null,
						pinned: null,
						faq: [],
						popularLandings: hub.landings,
						categorySlug: null,
						tiles: hub.tiles,
						categoryOrder
					}}
					initialResponse={listing.response}
					initialQuery={listing.query}
				/>
			</Suspense>
		)
	}
	const { listing, landings } = await resolve(category, searchParams, landing)
	if (listing.decision.kind === 'redirect') permanentRedirect(listing.decision.to)
	if (listing.decision.kind === 'not_found' || !listing.response || !listing.query) notFound()
	const crumbs = await trailOf(category, landing)
	if (!crumbs) notFound()
	return (
		<Suspense>
			<TypedCatalogPage
				scope={{
					categoryId: category._id,
					path: listing.path,
					name: category.name,
					h1: landing?.h1 || category.seo.h1?.trim() || category.name,
					crumbs,
					definitions: scopeDefinitions(category),
					introHtml: landing
						? landing.intro_html || null
						: (category.seo.intro_html ?? null),
					bottomHtml: landing
						? landing.bottom_html || null
						: (category.seo.bottom_html ?? null),
					pinned: landing ? pinnedOf(landing) : null,
					faq: landing?.faq ?? [],
					popularLandings: (landings ?? []).map(row => ({
						slug: row.slug,
						h1: row.h1,
						image: row.image ?? null,
						product_count: row.product_count ?? null
					})),
					categorySlug: landing ? null : category.slug
				}}
				initialResponse={listing.response}
				initialQuery={listing.query}
			/>
		</Suspense>
	)
}
