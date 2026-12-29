# Admin: dashboard, analytics and ads control

The admin index `/admin` is the analytics page (`src/app/admin/analytics/`, mounted by
`admin/Dashboard.tsx` above the Nova Post / Prom sync sections). Its tabs are
`/admin?view=orders|finance|ads|ad-products|repeat`; `ad-products` mounts `ads/Ads.tsx`, not the
analytics.

## Tabs and their data

- «Замовлення» reads `GET /orders/stats`.
- «Фінанси», «Реклама» and «Повторні покупки» read `GET /admin/analytics` (completed-and-paid
  orders only, by Kyiv order date).
- Google Ads figures arrive from the backend's hourly sync — the frontend has no import of daily
  data; only «Витрати за товарами» parses a product-report CSV in the browser and stores nothing.
- For advice on advertising, live Google Ads data is pulled in the backend repo
  (`yarn ads:totals` / `yarn ads:query`, see `fillando-be/CLAUDE.md`).

## Orders dashboard («Замовлення», `GET /orders/stats`)

The KPIs, breakdowns and top products lead the page, always open (owner, 2026-11-17 — no
collapsed `<details>`); the three timing blocks (orders per day, weekday profile, heatmap) follow.
Five rules:

1. **The period is the URL** (`?from=&to=`, Kyiv calendar days, `parseAnalyticsParams` /
   `analyticsQuery` like the order list), the default 30-day period keeps the plain address, and
   `useSearchParams` means `admin/page.tsx` wraps it in `Suspense`; `paidOnly` is screen state.
2. **«today» is `todayKyiv()`**, read once per mount, never `new Date()` arithmetic — the presets
   are computed from the Kyiv day, so an admin abroad at 23:30 still sees Kyiv's date.
3. **A `YYYY-MM-DD` from the API is never passed through `new Date(day)` + local formatting** —
   that is UTC midnight, which any browser west of London prints as the day before; format days
   only with `formatDayShort` / `formatDayFull` (UTC-anchored) and do calendar arithmetic with
   `shiftDay` / `daysBetween`. `vitest.config.ts` pins `TZ=America/Los_Angeles` for the whole suite
   so this regression fails in CI rather than on a laptop.
4. **`recharts` is imported only from `admin/analytics/*Chart*.tsx` / `WeekdayProfileCard.tsx`**
   and never through `common/components/index.ts` or a storefront file — Next splits per route, so
   that discipline is the only thing keeping the ~120 KB gz chunk it lands in off every storefront
   page; after a change there, check with a build that no `(root)` route references the chunk
   carrying `victory-vendor`. In jsdom `ResponsiveContainer` measures 0 × 0 and renders nothing,
   so `OrdersAnalytics.test.tsx` swaps it for a fixed-width one and asserts text (legend, table
   twins), never geometry.
5. **One axis per chart** — the weekday profile is two small charts over one Пн–Нд axis, revenue
   per day is its own chart under the orders chart, never a second y axis; cancelled orders are
   the gray _context_ series beside placed ones (grouped, not stacked — they are a subset), the
   daily axis ticks on Mondays only (`weekStartTicks`, every day when there are fewer than two)
   with a `ReferenceLine` per Monday and a `ReferenceArea` wash per weekend (`weekendBands`) so
   week boundaries are read, not counted, and every chart has a text twin (`<details>` table,
   `aria-label` on heatmap cells).

`KpiTile` (`admin/_components/`) is shared with the feed page; its delta is painted by direction ×
`upIsGood`, and the paid-share delta is in percentage points («п.п.»), not percent of percent.
Definitions (`cancelled`, `revenue`, weekday denominators) belong to the backend — see
`fillando-be/src/docs/ORDER_ADMIN_API.md` § Dashboard statistics.

## Ads control («Реклама товарів»)

`src/app/admin/ads/`, tab «Реклама товарів» of the dashboard — `/admin?view=ad-products`, no
sidebar item; `/admin/ads` only redirects there. One read, `GET /admin/ads`, carries the period,
totals, rules, every active SKU with its Google Shopping figures / mode / `proposal` flag, and the
journal. Rules:

1. **The backend decides what is proposed** — the page never recomputes the rule, it only filters
   on `row.proposal` and explains a weak-but-not-yet-proposed SKU with `rowNote`.
2. **The mode control is a native `<select>` per row**, not the Radix one — the catalogue runs to
   hundreds of SKUs and the table is paged by 50 in local state (the shared `Pagination` writes
   `?page=` to the URL, which this client-side table does not read).
3. **No figures is not an error state** — with `stats_error` or no `fetched_at` the page shows a
   red notice and the modes stay editable.
4. **The autopilot switch is `rules.autopilot`, saved through the same `PUT /admin/ads/rules`** —
   switching it on asks `window.confirm` with the live thresholds, switching it off never asks,
   and the rules form passes the current flag through untouched; a SKU the autopilot holds off
   keeps mode `auto` and shows `auto_off_until`, and the journal marks who acted (`ActorBadge`:
   «Ви» / «Автоматика»).

Backend: `fillando-be/src/docs/ADS_CONTROL.md`.
