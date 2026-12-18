# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.
It holds the commands, the layout and the traps any edit can break; feature details live in
[`docs/`](./docs) — see the index at the end.

## Commands

```bash
yarn dev        # Start dev server on port 9000
yarn build      # Build for production
yarn start      # Start production server
yarn test       # Vitest (yarn test:watch); config in vitest.config.ts
```

Use **Yarn** (not npm or bun). Tests run on **Vitest**; `vitest.config.ts` pins
`TZ=America/Los_Angeles` for the whole suite (see [admin analytics](./docs/admin-analytics-and-ads.md)).

## Architecture

**Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, Zustand, React Query, React Hook Form + Zod, Axios, Radix UI.

**Path alias:** `@/*` → `src/*`

```
src/
├── app/
│   ├── (root)/           # Storefront routes (catalog/, products/[slug]/, checkout/, _home/ …)
│   ├── admin/            # Admin; `/admin` is the analytics dashboard (analytics/), one folder per screen
│   ├── auth/             # login, register, success; AuthForm.tsx, auth.api.ts, auth.schema.ts
│   ├── api/revalidate/   # POST /api/revalidate — on-demand cache purge
│   ├── api/catalog-nav/  # GET /api/catalog-nav/[id] — one level of a large catalogue's menu
│   ├── layout.tsx        # Root layout (light theme; Onest + Unbounded + Geist Mono; admin keeps Inter)
│   └── provider.tsx      # Client providers (React Query, Toast) + auth init gate
└── common/
    ├── components/       # ui/ (styled primitives), guards/ (PrivateRoute), motion/, order-payment/
    ├── constants/        # API_URLS, UI_URLS, Role enum, FORM_ERRORS, cache tags
    ├── lib/              # gtag.ts, consent-mode.ts, ga4-events.ts, zod-locale
    ├── schemas/          # composable Zod primitives (email, password, name)
    ├── services/         # http.service.ts (Axios singleton), revalidate.service.ts
    ├── store/            # useAuthStore, useCartStore, cross-tab-sync.ts
    └── utils/            # server-fetch.utils.ts (serverFetch), price/color/seo/slug utils, cn()
```

**Formatting:** Prettier with tabs (width 4), single quotes, no trailing commas, print width 100, Tailwind class sorting.

**Styling:** Tailwind CSS 4 with `@theme` inline tokens in `globals.css` (no `tailwind.config.*`). A **single light theme** (`:root` tokens; no `.dark` block, no theme class on `<html>`). Custom tokens: filament-type colours (PLA, PETG, ABS, TPU, Nylon), `--gradient-primary/accent/border`, glow shadows, utilities `gradient-text`, `card-hover`, `glow-primary`, `animate-float`, `gradient-border`.

**UI components:** shadcn/ui conventions, custom-built; CVA for variants; Radix headless primitives styled with Tailwind.

**Forms:** React Hook Form + `zodResolver`. Schemas live in feature-level `*.schema.ts` files and reuse primitives from `common/schemas/`.

## Traps any edit can break

Each is a one-line rule; the reason and the edge cases are in the linked doc.

### Data fetching and cache

- **`httpService`** (Axios singleton): optional Zod schema per call, 401 → one deduplicated refresh. Binary bodies (PDFs) bypass it with bare `axios`. → [http-service.md](./docs/http-service.md)
- **`serverFetch`** (RSC / `generateMetadata` / `sitemap.ts`): `null` means **404 only**, anything else throws to the error boundary. **No `try/catch` "to be safe"** — the few deliberate catches are listed in [http-service.md](./docs/http-service.md#the-deliberate-catches) and a new one needs the same justification. `INTERNAL_API_TOKEN` (exempts SSR from per-IP rate limits) is server-only — never `NEXT_PUBLIC_*`, never import `serverFetch` from a `'use client'` module.
- **On-demand revalidation:** resources `landings` / `products` / `categories` (+ `sitemap` memo) are purged by `POST /api/revalidate` with `revalidateTag(tag, { expire: 0 })` — never `'max'`, never the one-argument form. **Every reader of one URL must pass a byte-identical tag array** (`next.tags` is not in the cache key; an untagged twin silently disables the purge); `unstable_cache` takes tags on its options. Adding a resource = `cache-tags.constants.ts` + call sites + the handler's `INVALIDATIONS`. → [cache-revalidation.md](./docs/cache-revalidation.md)

### Auth and cart

- Boot renders children at once; `Providers` starts cross-tab sync, rehydrates stores, then `checkAuth()` → `/auth/me`. `PrivateRoute` guards protected pages via `useAuthStore`. → [auth-flow.md](./docs/auth-flow.md)
- The server cart is loaded by the auth subscription in `cross-tab-sync.ts` (`fetchCart()` / `resetServerCart()`), never by a call site; a failed refresh is `setUser(null)`, never `logOut()`; a background re-read is `fetchCart({ silent: true })`.

### Code conventions

- **zod:** always `import '@/common/lib/zod-locale'` + `import * as z from 'zod'`. Never `import { z } from 'zod'` (ships all locales, ~35 KB gz), never drop the locale import (messages collapse to "Invalid input"), never a `common/lib/zod.ts` re-export. → [performance.md](./docs/performance.md#zod)
- **Routing constants:** every frontend route from `common/constants/ui-routes.constants.ts`, every API path from `api-routes.constants.ts` — never hard-coded strings.
- **Errors carry a code:** branch on `err.details.code` and the HTTP status, never by parsing the server's message. → [checkout-flow.md §6](./docs/checkout-flow.md#6-error-placement-on-the-checkout-form)
- **Order numbers are strings** (`'FO-0000123'`) — never `Number()` them.
- **Kyiv dates:** a `YYYY-MM-DD` from the API never goes through `new Date(day)` + local formatting (prints the day before west of London); "today" is `todayKyiv()`. → [admin-analytics-and-ads.md](./docs/admin-analytics-and-ads.md#orders-dashboard-замовлення-get-ordersstats)

### Storefront rendering

- **Never print `variant.price`** on the storefront — every buyer-facing figure goes through `effectivePrice` / `PriceTag`; `isPromoActive` is called without a clock on server data. → [promo-prices.md](./docs/promo-prices.md)
- **Never render `variant.v_value`** — use `variantLabel` (`common/utils/color.utils.ts`). → [storefront-catalog.md](./docs/storefront-catalog.md#colour-and-landings-td-0002-plan-0004-pr-5)
- **Read facets via `catalogFacets(response)`**, never `data.facets`. → [storefront-catalog.md](./docs/storefront-catalog.md#facets-and-the-filter-sidebar-td-0008-plan-0007-pr-2)
- **An unknown query parameter is a 404** on typed listings and the hub — ad click parameters must be in the `TRACKING` list of `catalog/typed-filters.ts`. → [general-catalog.md](./docs/general-catalog.md#typed-catalogue-td-0013-plan-0010)
- **No `loading.tsx` under `[category]` or `products/[slug]`** — with one the production build streams a 200 first, so an unknown address stops being a real 404. → [storefront-catalog.md](./docs/storefront-catalog.md#colour-and-landings-td-0002-plan-0004-pr-5)
- **Pagination is `<Link href>`, never a button** (shared `Pagination`; page 1 is the bare address). → [storefront-catalog.md](./docs/storefront-catalog.md#seo-and-indexing-td-0002-54-plan-0004-pr-3)
- **A dark block gets its colour and gradient as two classes** (`bg-[#0b1220] bg-[image:…]`) — a colour inside one `bg-[radial-gradient(…),#…]` invalidates the declaration.
- **Product JSON-LD has one author:** `buildProductJsonLd`; fields degrade by absence, never by placeholder. → [product-jsonld.md](./docs/product-jsonld.md)
- **`toAttrKey` mirrors the backend's `generateAttrKey`** — changing its override table means editing five places together. → [attribute-keys.md](./docs/attribute-keys.md)

### Performance and build

- **Next image optimizer is off**; the loader picks backend derivatives (`128/320/640/1280`). → [performance.md](./docs/performance.md#images)
- **`NEXT_PUBLIC_*` are inlined at build** — they must be Docker build args (`Dockerfile.prod` + `docker-compose.prod.yml`); `.env.prod` silently does nothing for them.
- **LCP:** `priority` is deprecated → `preload` (both together throw) **plus** explicit `fetchPriority`. → [performance.md](./docs/performance.md#lcp)
- **`recharts` only in `admin/analytics/*Chart*.tsx` / `WeekdayProfileCard.tsx`** — never via `common/components/index.ts` or a storefront file. → [admin-analytics-and-ads.md](./docs/admin-analytics-and-ads.md)
- **Import `SmoothScrollProvider` by its deep path**, never from the `components/motion` barrel (drags `motion/react` into every storefront page). → [performance.md](./docs/performance.md#smoothscrollprovider)

### Analytics

- **Fire events only through `common/lib/gtag.ts`**, never `window.gtag(...)`. Consent Mode v2: gtag.js always loads, the inline bootstrap script owns `consent default` + `config`; nothing of ours is stored without `granted`. → [analytics-consent.md](./docs/analytics-consent.md)

## Documentation index

| Area                                                                            | Doc                                                          |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `httpService`, `serverFetch`, blob downloads, sitemap                           | [http-service](./docs/http-service.md)                       |
| Cache tags, `/api/revalidate`                                                   | [cache-revalidation](./docs/cache-revalidation.md)           |
| Auth, token refresh, several tabs                                               | [auth-flow](./docs/auth-flow.md)                             |
| Checkout, LiqPay, stuck payments, purchase conversion                           | [checkout-flow](./docs/checkout-flow.md)                     |
| Typed catalogue v2, hub, strips, home page, header, price sheet, category admin | [general-catalog](./docs/general-catalog.md)                 |
| v1 listings: colour, landings, facets, SEO, navigation                          | [storefront-catalog](./docs/storefront-catalog.md)           |
| Promo prices («Акція»)                                                          | [promo-prices](./docs/promo-prices.md)                       |
| Product JSON-LD, shipping estimate                                              | [product-jsonld](./docs/product-jsonld.md)                   |
| Attribute keys (`toAttrKey`)                                                    | [attribute-keys](./docs/attribute-keys.md)                   |
| Images, LCP, bundle size, motion                                                | [performance](./docs/performance.md)                         |
| Consent Mode, gtag, GA4                                                         | [analytics-consent](./docs/analytics-consent.md)             |
| Admin orders: list, order page, line edits, statuses                            | [admin-orders](./docs/admin-orders.md)                       |
| Admin dashboard, analytics tabs, ads control                                    | [admin-analytics-and-ads](./docs/admin-analytics-and-ads.md) |
| Partner API tokens                                                              | [partner-api-tokens](./docs/partner-api-tokens.md)           |

## Documentation & Flow Integrity

Before marking a task done, check whether the changes affect any documented flow, API contract, or data structure.

- **If a documented flow changes** (auth, HTTP service, routing, store shape), update the relevant section in this file or in `/docs` before closing the task.
- **If a new flow is introduced** and no documentation exists for it, suggest creating a new file under `/docs` (e.g. `/docs/auth-flow.md`).
- **Keep this file short:** a new trap gets one line here plus its details in a doc; feature details go to `/docs` only.
- **Inline comments** are required only where the logic is non-obvious — don't annotate self-evident code.

The rule: a task that changes behaviour is not done until the documentation reflects the new reality.
