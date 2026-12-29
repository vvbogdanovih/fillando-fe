# Product JSON-LD and shipping estimate

**Product JSON-LD has one author.** `products/[slug]/product-jsonld.utils.ts`
(`buildProductJsonLd`) builds the whole `Product` node; nothing else emits product structured
data. The `ProductGroup` model and how it was checked on the stand are in
[general-catalog.md](./general-catalog.md#productgroup-structured-data-2026-10-28-local-stand-f09);
promo pricing in the markup in [promo-prices.md](./promo-prices.md#2-the-pair-the-page-shows-is-the-pair-the-feed-sends).

## Every field degrades by absence, never by placeholder

- No `brand` without `product.manufacturer` — on a v2 page the product's brand entity, else the
  characteristic marked «Бренд» (`semantic: 'brand'`, owner decision 2026-11-05), never a label
  like «Виробник»; on a v1 page the «Виробник» attribute; never `SITE_NAME`, never the vendor.
- No `weight`/`shippingDetails` without `weight_g`.
- No group unless there is more than one sibling (the variant switcher's threshold).
- `availability: Discontinued` for an archived variant.

## Groups

A group with a supported axis (colour — v1 filament or a v2 `semantic: color` axis — size,
material) is a self-contained `ProductGroup` on every SKU page (Plan-0010 F09, TD-0013 SEO
matrix): `productGroupID`, `variesBy`, the full `Product` of this SKU first in `hasVariant` and
URL-only `Product`s for the other public SKUs, never a `ProductGroup.url`. Any other axis
(current, length) is not passed off as a variant property: a plain `Product` with
`inProductGroupWithID` and the axis as `additionalProperty`. `productGroupID` belongs to the
`ProductGroup` only — on a `Product` node it is silently ignored.

A v2 page takes `material`/`size` from `semantic_values` (the backend's `materialOf`, the same
rule as the feed's `g:material`), never from the `polymer` key.

## Shipping

Shipping is a weight table in `common/utils/shipping.utils.ts` whose numbers come from
`fillando-be/scripts/shipping-rates.js`; do not edit them by hand.

**`estimateShipping` no longer returns `null`** — it answers one of three states, `quoted` /
`weight_unknown` / `above_table`, and only `quoted` carries a ₴ figure, so only `quoted` may become
a number on the page or an `OfferShippingDetails` node (`buildShippingDetails` returns `undefined`
for the other two). A non-positive weight counts as unknown, because `0` is what an unfilled field
backfills to: while both cases shared one `null`, a stored `0 g` was quoted the cheapest tier as if
it had been measured, and a parcel heavier than the top step told the shopper its weight was not
specified when it was.
