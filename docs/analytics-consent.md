# Analytics and cookie consent (Consent Mode v2, owner 2026-11-16)

gtag.js loads for **every** visitor (`common/components/Analytics.tsx`); the banner's answer
decides how it behaves, not whether it loads. The purchase conversion itself is described in
[checkout-flow.md §8](./checkout-flow.md#8-purchase-conversion).

**Always fire events through `common/lib/gtag.ts`** (which queues onto `window.dataLayer`), never
via `window.gtag(...)` directly — the library may not have loaded yet, and a direct call is
silently dropped.

## Consent: five rules

1. **The queue is opened by an inline script, not by React.** `consentBootstrapScript()`
   (`common/lib/consent-mode.ts`), printed first in `<body>` by the root layout, pushes
   `consent default` (all four signals `denied`), the stored «Прийняти» read straight from
   `localStorage`, then `js` and `config`; no event can precede the consent state it is sent
   under, so never move `config` into a component or an effect.
2. `Analytics` only loads the library and pushes `consent update` when the answer changes.
3. **Nothing of ours is stored or sent without `granted`** (`common/lib/ads-attribution.ts`): the
   ad click id of the visit (`gclid` / `gbraid` / `wbraid`) waits in memory until «Прийняти», then
   lives in `localStorage` for 90 days and goes to `POST /orders` as `attribution`; the buyer's
   e-mail and phone are kept in `sessionStorage` at checkout and sent once on the success page as
   enhanced-conversion `user_data`, set **before** the `conversion` event. Without consent the
   order carries `attribution: { consent }` and nothing else — the backend enforces the same rule.
4. **«Лише необхідні» removes what the tag stored** — `clearTagStorage` deletes the `_gcl_*` /
   `_ga*` cookies and the tag's `_gcl_ls` entry in `localStorage`; gtag.js does not, and a
   conversion sent after a withdrawal carried the old click id (stand check 2026-11-17). Within the
   same tab the tag still reads a click id from the tab's own navigation history — that is the tag,
   not our storage, and the privacy policy says so.
5. The banner text, the privacy policy §4/§7 and this code must say the same thing; change them
   together.

## Local hosts and testing the tag

**gtag.js is not loaded on a local host** (`isLocalHost` in `Analytics`: `localhost`,
`127.0.0.1`, `*.localhost`) — the tag id falls back to the production Ads account, and since the
tag no longer waits for «Прийняти» every dev page view and E2E order would be reported to it; the
queue is still filled, which is what the E2E specs read. To see the tag itself work, open the stand
under another name (Chrome `--host-resolver-rules="MAP stand.test 127.0.0.1"`) and **block** every
request to Google except `googletagmanager.com/gtag/js`.

Enhanced-conversion data leaves the browser only once «Allow user-provided data» is on in the
Google tag's settings of the Ads account: with it off the tag queues `user_data` and sends the
conversion without an `em` parameter (seen 2026-11-17).

## Purchase conversion (Ads)

The purchase conversion on `/checkout/success` fires on mount for offline methods (CASH / COD /
IBAN) but for LiqPay **only** once the order lookup reports `payment_status === 'PAID'` — LiqPay
redirects to the success page on cancel and failure too, so for card payments mount ≠ purchase
(see [checkout-flow.md](./checkout-flow.md#8-purchase-conversion)).

## GA4 (Plan-0010 F12)

GA4 shares the tag: `Analytics.tsx` adds a second `config` line when
`NEXT_PUBLIC_GOOGLE_ANALYTICS_ID` is set, and `common/lib/ga4-events.ts` wraps `view_item` /
`add_to_cart` / `begin_checkout` / `purchase` over the same queued `gtag()`. All four are no-ops
until the property id exists. Three rules:

1. **`item_id` is the SKU on every event** — the feed's `g:id`; cart lines carry it
   (`CartVariant.sku` from the backend, `GuestItemMeta.sku` written by every `addItem` call) and
   `begin_checkout` sends it, never `variant_id`; a guest line stored before that omits `item_id`
   rather than inventing one.
2. **Every «В кошик» reports `add_to_cart`** — the product page, the catalogue card and the price
   sheet, at the price paid (`effectivePrice`).
3. **A purchase is reported once per order and browser** — the success page needs `?order=` (a
   bare visit sent a conversion with an empty transaction id) and `claimPurchaseTracking(order)`
   (localStorage, fails open) stops a reload or the way back from repeating the Ads conversion and
   the GA4 `purchase`; consent is not a condition any more — the tag is always loaded and sends a
   cookieless ping without it.

The Ads pixel stays the only conversion for bidding — never import the GA4 `purchase` into Ads as
a conversion, or every order counts twice (TD-0006 §5.5).
