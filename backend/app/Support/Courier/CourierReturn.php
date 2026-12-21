<?php

namespace App\Support\Courier;

/**
 * Port of _shared/courierReturn.ts: return signals read from Steadfast tracking text
 * (trackings_by_invoice and tracking_update webhooks).
 *
 * Verified wording (Steadfast API, Nov 2026): "Consignment has been listed for reversed back." puts
 * the parcel on the merchant's return list. Hub messages ("received at SYLHET WAREHOUSE",
 * "received without listing at …") are NOT returns and never match.
 */
final class CourierReturn
{
    private const EXPECTED = [
        '/listed\s+for\s+revers(?:e|ed)\s+back/i',
        '/added\s+to\s+(?:the\s+)?return\s+list/i',
        '/out\s+for\s+return/i',
    ];

    // Merchant (sender) confirmed the returned parcel: merchant/sender/return-list wording next to
    // "received/confirmed", so warehouse receipts never count.
    private const RECEIVED = [
        '/(?:merchant|sender)\s+(?:has\s+)?(?:received|confirmed|accepted)/i',
        '/(?:received|confirmed|accepted)\s+by\s+(?:the\s+)?(?:merchant|sender)/i',
        '/returned\s+to\s+(?:the\s+)?(?:merchant|sender)/i',
        '/return\s+list\s+(?:has\s+been\s+)?(?:received|confirmed|completed)/i',
        '/revers(?:e|ed)\s+back\s+(?:has\s+been\s+)?(?:received|confirmed|completed)/i',
    ];

    public static function signal(mixed $text): ?string
    {
        $t = is_string($text) ? $text : '';
        if ($t === '') {
            return null;
        }
        foreach (self::RECEIVED as $r) {
            if (preg_match($r.'u', $t)) {
                return 'received';
            }
        }
        foreach (self::EXPECTED as $r) {
            if (preg_match($r.'u', $t)) {
                return 'expected';
            }
        }

        return null;
    }

    /** "received" beats "expected". */
    public static function strongest(array $texts): ?string
    {
        $best = null;
        foreach ($texts as $t) {
            $s = self::signal($t);
            if ($s === 'received') {
                return $s;
            }
            if ($s) {
                $best = $s;
            }
        }

        return $best;
    }

    /**
     * runReturnPass(): read tracking history for returned/partial/cancelled parcels and apply the
     * strongest signal. Unreadable parcels are skipped (next run retries); nothing is inferred from silence.
     *
     * @param  list<object{id: string, return_status: ?string}>  $candidates
     * @param  callable(object): ?list<string>  $trackings
     */
    public static function runPass(array $candidates, callable $trackings, string $source = 'polling'): array
    {
        $summary = ['checked' => 0, 'expected' => 0, 'received' => 0, 'errors' => 0];
        foreach ($candidates as $o) {
            $summary['checked']++;
            try {
                $texts = $trackings($o);
                if ($texts === null) {
                    $summary['errors']++;

                    continue;
                }
                $sig = self::strongest($texts);
                if (! $sig || ($sig === 'expected' && $o->return_status === 'expected')) {
                    continue;
                }
                $note = '';
                foreach (array_reverse($texts) as $t) {
                    if (self::signal($t) === $sig) {
                        $note = $t;
                        break;
                    }
                }
                $r = CourierDb::returnSignal($o->id, $sig, $source, $note);
                if ($r['result'] === 'applied') {
                    $summary[$sig]++;
                } elseif ($r['result'] === 'failed') {
                    $summary['errors']++;
                }
            } catch (\Throwable) {
                $summary['errors']++;
            }
        }

        return $summary;
    }
}
