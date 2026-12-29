# Storefront catalogue: colour, landings, facets, SEO, navigation

Rules that apply to the catalogue listings and their admin (TD-0002, TD-0008, Plan-0004,
Plan-0007). The typed catalogue v2 (TD-0013, Plan-0010) is in
[general-catalog.md](./general-catalog.md#current-rules-at-a-glance); where a rule below names v1
only, v2 has its own counterpart there.

## Colour and landings (TD-0002, Plan-0004 PR-5)

- **Never render `variant.v_value` directly.** `variantLabel` (`common/utils/color.utils.ts`)
  prefers the dictionary colour and falls back to the raw value, producing "Чорний (Black)". The
  colour migration rewrites `v_value` to the English name, so any place still reading it flips the
  shop to English the moment that migration runs. All five display sites go through the helper:
  the product `<title>`, `displayName`, the variant switcher trigger, its options, and the
  attribute row.
- **A landing pins filters that cannot be widened.** `/[category]/[landing]` passes
  `pinnedFilters` to `CatalogPage`, which applies them _after_ the query string, hides those
  dimensions from the sidebar and refuses to write them in `updateParams`. An unknown or draft
  address is the same 404 — a real status since `[category]/loading.tsx` and
  `products/[slug]/loading.tsx` were removed (with a `loading.tsx` the production build streamed a
  200 first, even to crawlers); the `noindex` in `generateMetadata` stays as a second guard.
- **`listingIndexing` plus `findMatchingLanding` decide the canonical.** A filter combination a
  landing already covers points its canonical at that landing; the match must be exact, or a
  narrower query would be canonicalised to a page listing products it excludes.
- **`ATTR_NOTES` warnings render above the buy button**, never in the description — the
  description sits below the CTA, so a warning there arrives after the decision. The refill note
  also matches the variant value, because this shop's refill is a variant rather than a product
  with `spool_included` set. **That is the v1 card only:** a v2 page (payload carries
  `attribute_notice`) takes the notice and the photo badge from the product's own purchase notice
  (`purchase_notice`, edited in the typed product editor's «Попередження перед покупкою»; owner
  decision 2026-11-05 — there is no category presentation any more, and its specification rows
  arrive ordered and filtered by the category's definitions, printed as sent) — never add filament
  knowledge back to the v2 path. The refill page links to no other configuration: the «на котушці
  — X ₴» line and the refill ↔ spool link were removed end to end (owner, 2026-11-04).

## Facets and the filter sidebar (TD-0008, Plan-0007 PR-2)

- **Read facets through `catalogFacets(response)`**, never `data.facets` directly. The helper
  falls back to the deprecated `filter_options` (values with `count: null`) so a storefront
  deployed ahead of the backend shows a sidebar without numbers rather than none — `FilterSidebar`
  hides every dimension with fewer than two values, and a missing `facets` would hide them all.
- **A count is not «what you will get».** `facets[key][].count` is how many variants carry that
  value under every active filter _except_ that dimension's own (the standard facet rule), so
  ticking one value never empties its siblings. Zero-count values stay in the list, muted and
  tickable; hiding them makes the list jump on every click. Colour swatches follow the same rule.
- **A dimension with fewer than two values is not rendered.** Judged over the category, not the
  narrowing — «Діаметр» (always `1.75`) never shows, «Котушка в комплекті» appears the day the
  refill split gives it a second value. On a landing this can show a group whose every value is
  zero; that is intended.
- **`initialData` is guarded by the initial params.** `CatalogPage` seeds React Query with the SSR
  catalogue only while `params` equal the ones the server fetched with, and uses
  `placeholderData: keepPreviousData` otherwise. Without the guard every new query key starts
  "successful" with the unfiltered SSR response and the grid, the counts and the drawer button
  flash the whole category. Drive loading UI off `isFetching`, not `isLoading`.
- **«Очистити все» removes `clearableFilterKeys`** — every query parameter except
  `page`/`limit`/`sort`/`category_id` and the landing's pinned keys — because the backend filters
  by any unreserved key, not only by the category's dimensions; such a key also gets a chip with
  its raw name.
- **One order for the category (owner, 2026-11-07).** In the typed sidebar (`TypedFilters`) price
  and availability come first; after them every dimension — the colour too — stands where the
  admin orders its definition, as in the product's table and the price lists. Only without a
  colour definition (an older backend) does the colour keep its old place right after
  availability.
- **No «Застосувати» in the typed sidebar (owner, 2026-11-14).** Every filter applies at once: a
  tick on click, a slider on release, typed «від / до» on Enter or when focus leaves the pair
  (`RangeInputs`). Every control builds its change on what the page last asked for, not on the
  address still on screen — `requested` in `TypedFilters` for the sidebar and in
  `TypedCatalogPage` for the chips, the order, «Очистити все» and the page links: the address is
  the state but changes a round trip later, and a typed range applies on the very click that ticks
  the next filter or removes a chip; built on the address, that click drops the range.
  `RangeInputs` is never keyed by its value (its own request coming back would remount it, losing
  focus and a half-typed second bound) and does not apply when the window or tab loses focus. The
  full story: general-catalog.md, «Header «Каталог» panel» (range filters paragraph).
- **The accordion is controlled and remembers closed groups**, so a group that appears after
  mount arrives open. Accordion, in-group search and «Показати ще» are screen state and never
  reach the URL (`listingIndexing` is untouched).

## Catalogue admin — colours and landings (TD-0002, Plan-0004 PR-4)

- **A swatch is painted from its stops, not from a flag.** `swatchBackground`
  (`common/components/ColorSwatch.tsx`) is the single rule, and it has four branches: the
  `transparent` family is a checkerboard, one stop is solid, two or more a linear gradient, and
  `multicolor` a conic one so a rainbow reads as a ring. The checkerboard is checked **before**
  the stop count — the one place where the family beats the stops — because `Natural` stores a
  single near-white stop (`#E8E8E8`) that lands next to `Білий` (`#F7F7F5`) at filter size and
  leaves the chip carrying no information; its two tones are fixed rather than derived, so no stop
  value can make «Прозорий» look like «Білий». The admin preview, the variant picker and the
  storefront filter all call it.
- **The admin sends `color_id`, never `color_family`.** The backend looks the family up on every
  variant write and refuses an id the dictionary does not know; sending a family from here is what
  would let the swatch filter drift away from the colour shown on the product.
- **A landing starts as a draft and shows its match count while you edit it.** `PinnedFilters`
  runs the same catalogue query the storefront would, so a combination that matches nothing is
  visible before publishing rather than after Google indexes an empty page.

## SEO and indexing (TD-0002 §5.4, Plan-0004 PR-3)

Four rules that are easy to undo:

- **Pagination is `<Link href>`, never a button.** `Pagination`
  (`common/components/Pagination.tsx` — shared by the catalogue, `/search` and `/admin/orders`)
  builds its own hrefs from `usePathname` + `useSearchParams`, so the three cannot drift apart.
  Page 1 is the bare address — no `?page=1`. The admin order list keeps its filters and page size
  in the same URL (`parseOrdersListParams` / `ordersListQuery`), so a reload or the way back from
  an order lands on the same page.
- **`listingIndexing` (`common/utils/seo.utils.ts`) decides canonical and robots** for any v1
  listing. `?page=N` is indexable and self-canonical; every other parameter makes the page
  `noindex, follow` canonicalising to the listing without it. Pointing page 2 at page 1 would tell
  Google the products only on page 2 need no indexing. (Typed listings: `typed-indexing.ts`.)
- **Breadcrumbs come from one array.** `common/components/Breadcrumbs.tsx` renders the visible
  trail _and_ the `BreadcrumbList` from the same `items`, because they had drifted — the product
  page showed two crumbs while claiming three.
- **Storefront navigation is fetched, not hard-coded** — see below.

## Navigation: header, footer, mobile menu

`(root)/layout.tsx` calls `getCategoryNavLinks()` and passes the result to `Header` (as
`categories`) and `Footer`, so a category added in the admin appears in the HTML a crawler
receives. The links are the public category tree (`common/utils/catalog-tree.server.ts`: every
cursor page of one revision, pruned to branches holding an active SKU).

- **Desktop «Каталог» (`CatalogMenu`).** The header holds a single «Каталог» item: a panel under
  the header opens on mouse hover or the chevron (a button: Enter/Space, the tap on touch);
  keyboard focus does not open it (owner decision 31.10 — Tab walks the header), Escape closes it
  and returns focus to the chevron, and its links are always rendered, only `invisible` while
  closed — never mount them on open, or they leave the server HTML.
- **The panel is a grid of equal tiles, one per root (owner, 2026-12-07):** the root's admin photo
  (`NavLink.image`, attached in the layout by `categoryImage` —
  `common/utils/category-image.server.ts`, the same read as the home menu's), its name, its first
  `MENU_TILE_CHILDREN` (2) sub-categories (owner: a tile is at most three lines under its name)
  and «Ще N →» to its page; deeper levels are reached through `/catalog` and the groups' hubs, so
  the desktop panel loads nothing on demand. A column per root with its whole tree grew uneven and
  left empty columns; one header link per root overflowed the row.
- **The footer is three columns** — logo and contacts, «Каталог» (the first `FOOTER_ROOTS` (10)
  roots in two columns filled top to bottom, then «Увесь каталог →» — a hundred roots must not
  become a wall of links), «Покупцям» («Головна» + `STATIC_NAV_LINKS`).
- **The mobile menu** lists the tree nested at any depth after the `/catalog` link. Above
  `NAV_FULL_LINKS` (150) links the HTML carries two levels (≤ 30 per branch, «Усі (N)») and deeper
  branches of the mobile menu load from `/api/catalog-nav/<id>` when opened (owner decision 30.10,
  Plan-0010 D06.5): those lazy branches announce loading/failure (`role=status`/`alert`,
  `aria-busy`, `aria-controls`) and offer «Спробувати ще».
- The tree loader walks cursor pages of 1000 and repeats a walk once with `no-store` on a 409 —
  see [general-catalog.md, «Audit 31.10»](./general-catalog.md#audit-31102026-local). That helper
  is the third documented `serverFetch` catch: it sits in the layout every storefront page passes
  through, so an outage must not take `/faq` or `/contacts` down with it.

Details and tests: [general-catalog.md, «Header «Каталог» panel»](./general-catalog.md#header-каталог-panel-2026-10-28-owner-request).
