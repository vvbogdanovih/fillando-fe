# Promo prices («Акція», TD-0012)

Four rules. How a promotion reaches the cache is in
[cache-revalidation.md](./cache-revalidation.md#promotions); how a coupon meets a promo line at
checkout is in [checkout-flow.md](./checkout-flow.md#6-error-placement-on-the-checkout-form).

## 1. Never print `variant.price` on the storefront

Every buyer-facing figure goes through `effectivePrice` / `PriceTag`
(`common/utils/price.utils.ts`, `common/components/PriceTag.tsx`); `price` is the regular price
and only `PriceTag`'s `<s>` may show it.

The trio `sale_price` / `promo_percent` / `promo_ends_at` is derived server-side and is null (or,
from an older backend, absent) without an active promotion — so `isPromoActive(item)` is called
**without a clock** on server data: `promo_ends_at` is checked only when `now` is passed, and only
for data nobody re-derived (a guest `_meta` snapshot from localStorage). Judging server data by
the browser's clock would print one price on the server and another after hydration.

The visible price and JSON-LD trust the same snapshot until fresh data arrives. The product route
serializes `renderedAt` for the JSON-LD fallback validity window (+90 days), so midnight cannot
change it during hydration.

## 2. The pair the page shows is the pair the feed sends

`buildProductJsonLd` emits `offers.price = sale_price ?? price`, a `priceSpecification` ListPrice
equal to `price` while on promo, and `priceValidUntil = promo_ends_at` when set — nothing invented
without a promo, and nothing on an archived variant (the page prints its regular price only, so
the markup does too). See [product-jsonld.md](./product-jsonld.md).

## 3. Coupons never stack on promo lines — the larger discount wins

Rule revised by the owner 2026-10-05. The checkout preview is
`couponDiscountAmount(displayItems, percent)` (`price.utils.ts`), per line
`max(0, listPrice × qty × percent/100 − (listPrice − price) × qty)`, so a regular line takes the
full percent, a −10 % sale met by a −15 % coupon ends at 15 % off the regular price, and a coupon
no larger than the sale adds nothing. The server does the same at `POST /orders`
(`fillando-be/src/modules/order/coupon-pricing.ts`, `COUPON_NOT_APPLICABLE` when the sum is 0) —
keep the two in step, their specs share the same figures.

The lines under the coupon field are the only place this is explained — and they are a preview,
never a reason to drop the coupon from the request: the server decides, and its
`COUPON_NOT_APPLICABLE` lands under the field. Guest `_meta.price` stays the regular price, with
`sale_price` / `promo_ends_at` riding beside it so an expired promo in localStorage falls back
locally (`isPromoActive`).

## 4. Admin

- **The admin sends `promo_percent` / `promo_ends_at` on every variant save** (nullable, like
  `color_id` and `weight_g`); the product-wide `PromotionCard` uses
  `PATCH /products/:id/promotion` and writes the returned array into `['variants', productId]`.
- `supplier_price` in the admin variant response is what the shop pays — the below-cost warning
  compares the previewed sale price against it and never blocks the save.
- Stored promo fields outlive their end date (the backend derives «no promo» on read), so the
  admin reads them through `promoStateOf` (`none` / `live` / `ended`): an ended promotion is
  labelled «завершилась», not struck through, and `VariantModal` does not prefill it — re-sending a
  past `promo_ends_at` would make the backend refuse every other edit of that variant.
- The modal prefills any configured, non-expired promotion regardless of `promoStateOf`: a saving
  that currently rounds away must survive a price edit or later Prom sync.
- Rounding is half up on both sides (`previewSalePrice` = `floor(x + 0.5)`), and a percent that
  rounds to no saving (sale ≥ price, or 0) is no promotion anywhere — `promoStateOf` answers `none`
  for it, so the table never strikes a price through for a sale the storefront does not give.
