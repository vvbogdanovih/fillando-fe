# Performance: images, LCP, bundle size, motion

## Images

The built-in Next optimizer is **off** — it downloads and decodes the full S3 object per request
and can exhaust a 1–2 GB VPS. Instead the backend writes fixed width derivatives
(`128/320/640/1280`) at upload time, and `image-loader.ts` rewrites each URL to the right tier.

`NEXT_PUBLIC_USE_IMAGE_DERIVATIVES` switches the two modes. It defaults to **off**, in which mode
`unoptimized: true` applies and every `sizes=` prop in the app is inert (Next nulls out
`srcSet`/`sizes`).

> Like every `NEXT_PUBLIC_*` var it is inlined at **build** time, so it must be a Docker **build
> arg** — declared in `Dockerfile.prod` and passed from `docker-compose.prod.yml`. Putting it in
> `.env.prod` does nothing: that `env_file` is only applied to the runtime container, and the
> value is already baked into the bundle by then. The failure is silent.

Before flipping it on, the S3 backfill must be run and verified — a missing derivative is a hard
404 with no fallback: in `fillando-be`, edit the `MODE` constant at the top of
`scripts/migrations/generate-image-derivatives.js` and re-run it for each step — `'dry-run'` →
`'live'` → `'verify'`. The `'verify'` pass must exit 0.

`deviceSizes ∪ imageSizes` must equal the backend's `DERIVATIVE_WIDTHS` exactly, or srcset
descriptors will misreport widths.

## LCP

- `priority` is deprecated in Next 16 — use `preload`, and note that passing both throws.
  `preload` does **not** imply `fetchpriority="high"` in 16.1.4; set `fetchPriority` explicitly on
  the LCP image.
- `ProductGrid` marks the first `EAGER_CARDS` cards; keep that constant in sync with the widest
  grid column count.
- A strip (`FeaturedProducts`) is lazy unless its page passes `eagerCards`: the home page gives
  «Новинки» one — on a computer the row's first photo is the page's LCP, and below the fold on a
  phone a preload only competes with the CSS and fonts (Lighthouse, 2026-11-11).
- Strips size their photos with one measured `STRIP_IMAGE_SIZES` for both layouts — one product in
  two strips must pick one derivative tier, or a phone downloads the photo twice; a row-wide strip
  card passes the same value, though its photo is a 128 px square; `CatalogProductCard`'s default
  `sizes` is the catalogue grid's.
- Geist Mono is not preloaded (`preload: false`) — the storefront uses it in three small places.

## Bundle size

### zod

Always `import '@/common/lib/zod-locale'` + `import * as z from 'zod'`. Never
`import { z } from 'zod'` — that pulls zod's namespace object, which no bundler can tree-shake,
shipping all 53 locales plus the JSON-Schema converter (~35 KB gz) on every page. The `zod-locale`
side-effect import is **not optional**: `import * as z` also shakes away the `config(en())` call
inside zod's `external.js`, and without a locale every default message collapses to the literal
`"Invalid input"`. It sets the Ukrainian locale, so default messages are localised too. For the
same reason, do not create a `common/lib/zod.ts` that re-exports `z` — that reintroduces the
namespace object.

### recharts

Imported only from the admin analytics chart files — see
[admin-analytics-and-ads.md](./admin-analytics-and-ads.md#orders-dashboard-замовлення-get-ordersstats), rule 4.

### `SmoothScrollProvider`

**Import `SmoothScrollProvider` by its deep path, never from `components/motion`.** The barrel
re-exports the animated primitives, so importing the provider through it drags `motion/react`
into the shared layout chunk on _every_ storefront page (~50 KB gz on `/filament` and `/products`,
which use no animation at all). For the same reason the provider reads `prefers-reduced-motion`
via a local `useSyncExternalStore` rather than `useReducedMotion` from `motion/react`, and there
is no `<MotionConfig>` wrapper — every consumer already calls `useReducedMotion()` and branches on
it itself.

## Motion / smooth scroll

`motion` (Framer, `motion/react`) + `lenis` power storefront animations. Reusable primitives live
in `common/components/motion/` (`SmoothScrollProvider`, `ScrollReveal`,
`StaggerGroup`/`StaggerItem`, `Parallax`, `MagneticButton`) — all `'use client'`.
`SmoothScrollProvider` is mounted in `(root)/layout.tsx` only (admin/auth keep native scroll);
under `prefers-reduced-motion` Lenis is skipped entirely. Radix dialogs/drawers pause Lenis via
the `useLenisModalLock` hook (`common/hooks/`) plus `data-lenis-prevent` on their inner scroll
containers. Guardrails: never parallax large rasters or the LCP hero; keep GPU-only transforms
(translate/scale/opacity).
