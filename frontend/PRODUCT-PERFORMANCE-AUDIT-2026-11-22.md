# Product performance audit — November 22, 2026

Page: `/product/zabely-luxesteel-shoe-organizer-rack`

## Supplied reports

Report `cy9kqvc6hd`, captured 09:59 UTC:

| Metric | Mobile | Desktop |
| --- | ---: | ---: |
| Performance | 43 | 58 |
| FCP | 5.7 s | 1.2 s |
| LCP | 13.6 s | 2.4 s |
| TBT | 580 ms | 600 ms |
| CLS | 0 | 0.011 |

The reports include approximately 2,006 KiB of YouTube resources and 962 ms of YouTube main-thread work. The unused-JavaScript audit lists duplicate player resources. Unlike previous assumptions, the current published page DOES contain the privacy-enhanced embed: this is not simply an unpublished old-video fix.

## Real visitors

Seven-day measurement window ending approximately 10:03 UTC; bots excluded, repeated emissions collapsed to the maximum per metric series. Results aggregate device types; they are not separate mobile/desktop estimates.

| Metric | Readings | p75 | Good rate | Google good threshold |
| --- | ---: | ---: | ---: | ---: |
| FCP | 2,083 | 2.764 s | 29.4% | ≤1.8 s |
| LCP | 2,010 | 4.630 s | 45.9% | ≤2.5 s |
| INP | 327 | 312 ms | 59.3% | ≤200 ms |
| CLS | 2,038 | 0 | 95.4% | ≤0.1 |

These counts establish a real loading/interaction issue, with stable layout. No PageSpeed API was called.

## Reproduced root cause and fix

An anonymous GET of the published HTML contains a live YouTube iframe. The build capture waits long enough for the load-plus-idle hook to replace the poster with a player. Visitors therefore download that captured iframe before React boots; createRoot then removes it and creates another player. The prior runtime deferral cannot protect a player already baked into HTML.

- Build capture now explicitly keeps product embeds on their poster instead of starting a player.
- The poster remains in the mounted component, hidden once playback begins, so the HTML postprocessor can restore it even if an embed accidentally mounts during capture.
- The postprocessor removes only marked product player containers and unhides their posters; unrelated iframes remain unchanged. Missing posters fail that route's capture rather than shipping an unsafe player snapshot.
- The exact YouTube poster URL is preloaded immediately after charset, before app resources, on product snapshots. Runtime URL changes/unmount clean up the preload.
- Normal visitors still request autoplay with sound after load and idle, or start immediately on tap. Direct videos are unchanged.

## Verification

- 11 focused application tests passed, including both embed providers, capture suppression, preload cleanup, audible autoplay and free-delivery rules.
- 7 saved-HTML tests passed, including player removal, unrelated-frame preservation, idempotence, missing-poster failure and preload ordering.
- Browser capture/reload harness used the real product, public reads and product bootstrap at 1280×1800 and 390×844. Captured HTML was processed by the actual saved-HTML helpers and served back through localhost.
- Both sizes: zero player requests during capture, exactly one runtime player navigation after reload, autoplay=1/mute=0, early poster preload, gallery/zoom/quantity working, no horizontal overflow or runtime errors.
- Player responses were intercepted for request-count verification; provider playback success is not asserted. All non-read requests and Meta destinations were blocked; no writes were forwarded.
- Preview diagnostics report build OK; diff integrity checks passed. No manual production build was run.

## Remaining limitations

Normal autoplay still downloads one YouTube player. Making it tap-only would change existing behavior and was not done. Fonts, Facebook resources and hosting cache lifetimes remain report costs; this request does not alter tracking, consent, fonts or provider infrastructure. Routes are already lazy-loaded, so no new route split was necessary.

No order, courier, SMS, stock, database or Meta behavior changed. The original delivery box and product appearance are preserved. Nothing was published; new live scores and post-release visitor p75 require Publish → Update and subsequent measurements.