# Sitewide performance work — 22 November 2026

## Measured baseline
Published visitor metrics from the preceding seven days, collapsed to one peak reading per metric series. These span multiple deployments and are not post-fix measurements.

| Page | FCP p75 / count | LCP p75 / count | INP p75 / count |
| --- | --- | --- | --- |
| Home | 1.875s / 48 | 2.284s / 47 | 220ms / 30 |
| Product: shoe rack | 2.768s / 2,092 | 4.638s / 2,019 | 312ms / 330 |
| Admin dashboard | 2.933s / 284 | 3.960s / 91 | 338ms / 44 |
| Admin orders | 1.866s / 135 | 3.016s / 119 | 446ms / 54 |

Google good thresholds: FCP ≤1.8s, LCP ≤2.5s, INP ≤200ms, CLS ≤0.1. There are no usable Shop/category readings in this window; those pages cannot be ranked as slow from visitor evidence. The homepage LCP is good, but its FCP/INP need improvement. Product first paint and largest content are both outside good thresholds. Admin orders paints earlier than its final content and has poor interactions; it needs authenticated observation, not speculative rewrites of business workflows.

## Implemented across routes
- Shop/category/brand/search fetch and render at most 16 products per page; arrow navigation replaces a growing full-catalog DOM. Exact counts and deterministic ordering retained.
- Category OR-within-group/AND-between-group, literal search, brand, price and sorting run before database pagination. Filter-only joins do not strip cart variants/categories.
- Price bounds use two single-row reads rather than deriving the slider from one page; slider reads are debounced and obsolete requests are cancellable.
- Read errors show Retry, not an empty-catalog claim. Filter changes reset pagination; removing the last page through freshness updates recovers to a valid page.
- Product cards no longer schedule individual viewport/idle imports; hover/touch/focus intent still warms detail. Color projections are memoized, option dialogs mount only when opened, and cards no longer declare multiple high-priority images.
- Fourteen existing fallback images converted at identical dimensions to WebP: 404,331 → 337,766 bytes (16.5% smaller). Originals retained. No generated/replacement imagery.
- Both homepage carousels stop offscreen, on hidden tabs and under reduced-motion preference; initial autoplay waits for page load. Visible behavior and timings retained; event listeners clean up.
- Idle public prefetch no longer runs on admin/Shop/category/brand/search/transactional pages and waits for load on eligible routes.
- Prerender requires successful active listing data, embeds only active allowlisted public page queries, and restores them only on matching paths within the existing freshness window.
- Build output writes pristine empty application shells for cart/checkout/customer/admin/success routes; Vercel private-route fallback targets that shell rather than homepage HTML. No session/cart/order data is captured.
- Existing global non-blocking fonts, responsive managed image transformation, click-only video players, delayed consent-aware Pixel loading, route lazy loading and public-cache revision checks retained. Reducing font families/weights was rejected for this implementation because it would change appearance.

## Verification and limits
- Real anonymous catalog reads worked against the existing connected service; no SQL/permissions/provider handlers changed.
- Desktop 1280×1800 and mobile 390×844: forward/back pages with disjoint product IDs, global low-price sorting, living-room category filtering, populated brand route, literal Massager search and Shop product → saved local cart → cart readback passed. Home banner rendered, no page exceptions or horizontal overflow observed.
- All writes/functions/Meta/courier destinations were blocked during browser checks. No order confirmation, customer message, stock mutation, courier request or advertising event was transmitted.
- Focused regression tests cover page ranges, server filters, preserved variant/category data, cache freshness, listing bootstrap isolation/expiry, carousel scheduling and pristine shells.
- No manual production build or publication performed. Hosted shell routing and captured HTML sizes require the next platform publish; performance score improvement is not claimed.
- Authenticated admin flows remain unverified: the external unmanaged Supabase environment does not provide the user's existing session. No credentials or alternative account used.

## Remaining release/measurement gates
1. Publish → Update to deliver the frontend/build changes; verify direct cart/admin loads use the empty shell and collection HTML contains only one page.
2. Gather post-release visitor p75/count/good-rate per route (at least 30 readings before calling a page slow). Do not infer a sitewide 90+ score.
3. Inspect dashboard/orders interaction and query timing using the currently signed-in admin session when it is available. Preserve existing chunking, role isolation and business behavior; any database tuning needs its own read-only evidence first.