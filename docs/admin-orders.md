# Admin: orders

The order list and the order page of the admin (`/admin/orders`, `/admin/orders/[id]`). The
orders dashboard at `/admin` is in [admin-analytics-and-ads.md](./admin-analytics-and-ads.md);
the backend contract in `fillando-be/src/docs/ORDER_ADMIN_API.md`.

## Order list (`/admin/orders`)

- Loads a paginated order list with `order_status` and `payment_status` filters via `GET /orders`.
  Filters and page size live in the URL (`parseOrdersListParams` / `ordersListQuery`), paginated
  by the shared `Pagination` — see [storefront-catalog.md](./storefront-catalog.md#seo-and-indexing-td-0002-54-plan-0004-pr-3).
- The list rows already carry `nova_post_ttn`, shown in a «ТТН» column (a warehouse icon titled
  «Самовивіз» for a pickup, a dash otherwise when none).
- «Скопіювати» beside «Звіт» (`CopyAwaitingTtnButton`) walks every page of the current filter
  through `ordersApi.getAllPages` and puts `formatAwaitingTtnList(orders)` on the clipboard — the
  «number + phone» list of orders still waiting for a TTN (`isAwaitingTtn`: no TTN, not a pickup,
  not cancelled/returned), numbered from the oldest up; an empty list is a toast, never an empty
  clipboard.

## Order page (`/admin/orders/[id]`)

Loads details via `GET /orders/:id` and supports full edit with `PATCH /orders/:id` plus quick
updates via `PATCH /orders/:id/status`, `PATCH /orders/:id/payment-status`,
`PATCH /orders/:id/ttn`.

- **«Знижка магазину»** (`ManualDiscountCard`) sends `PATCH /orders/:id` with
  `{ manual_discount: { amount, reason } | null }` — a fixed UAH discount on top of the coupon,
  read-only once `payment_status` is `PAID`/`REFUNDED`; the backend's refusals are Ukrainian and
  shown as is. The cabinet shows the manual discount's amount only; `reason` never reaches the
  buyer.
- **Nova Post address** of the edit form (`NovaPostAddressFields`, owner 2026-11-18) suggests
  cities and branches from the checkout's endpoints: the stored address has no city ref, so the
  city is recognised by its exact name among the suggestions, a picked branch fills description
  and number together, and `normalizeDeliveryAddress` sends the number as a number (typed text was
  a 400).
- **`applied_discount` is the coupon object** (`code`, `discount_percent`, `discount_amount`),
  never a number — both the admin and the cabinet schemas used to read it as one and silently
  dropped the coupon line.

### Editing the lines («Редагування замовлення»)

The card edits the lines (FRD §9.2 — replacing a spool that sold out after the buyer paid):

- `OrderLinePicker` («Додати товар») searches the public price sheet
  (`GET /products/price-sheet?q=`, the one flat ACTIVE-only variant list with colour, article,
  today's price and stock) and appends `{ variant_id, quantity: 1 }` to the local `items`. It
  relies only on `name`, `color`, `article`, price and stock of that endpoint.
- A kept line renders from the order's snapshot, a new one from the picked `AdminVariant` held in
  `addedLines` state until the save answers with the stored line.
- `previewOrderTotals` / `settlementDelta` (`orders.utils`) show «Нова сума» before saving — a kept
  line at its snapshot `price` / `list_price`, a new one at today's `sale_price ?? price`, the
  coupon re-priced with the shared `couponDiscountAmount` — and on a `PAID` order «Клієнт оплатив
  X. Доплата / Повернути Y»; the server's answer replaces the preview and the toast repeats the
  settlement.
- `status_history` has a third `field`, `items` (totals as `from`/`to`, the change and the
  settlement in `note`), so the card is «Історія змін».
- The backend's coded refusals for a line edit (`OUT_OF_STOCK`, `INSUFFICIENT_STOCK`,
  `DUPLICATE_ORDER_LINE`, `LIQPAY_SESSION_ACTIVE`…) are Ukrainian and shown as is, never through
  `mapOrderErrorMessage`.

## Order statuses (TD-0011, `fillando-meta`)

Three rules:

1. **The dropdown lists every status, the server decides which are enabled.**
   `OrderStatusActions` greys out everything outside `order.allowed_status_transitions`; the
   backend answers anything else with `409 INVALID_STATUS_TRANSITION`, so never enable an item
   locally. SHIPPED (set by the TTN — on any delivery method, a pickup with a TTN was posted after
   all) and COMPLETED (DELIVERED + PAID) are therefore always grey, and the line under the dropdown
   says so; for a pickup it names «Доставлено» as the handover. An older backend that omits the
   list restricts nothing.
2. **The status mutation is not optimistic.** The answer can differ from the choice (a paid
   delivery lands on COMPLETED, a cancellation voids the payment, saving a TTN ships the order), so
   the cache takes the server's order; on `ORDER_STATUS_CHANGED` / `INVALID_STATUS_TRANSITION`
   (`err.details.code`) the page refetches.
3. **`PROCESSING` is «Очікує підтвердження»** — the admin has written to the buyer and waits; it
   sits between NEW and CONFIRMED, and the buyer may still change the payment method in it
   (`PAYMENT_CHANGEABLE_ORDER_STATUSES` in the cabinet mirrors the backend's «not shipped yet»).

`StatusHistoryCard` shows `status_history` (admin responses only; the buyer's schema never sees
it). `RETURNING` («Повертається») counts as closed in the cabinet: no «ви можете оплатити».
