<?php

namespace App\Support\Geo;

use App\Support\Meta\MetaMatching;

/**
 * Division, district, upazila/thana and postcode from a one-line Bangladeshi address (Bangla, English or mixed),
 * for Meta's ct / st / zp. Dictionary only (resources/geo/bd-areas.json, built from the MIT-licensed
 * @bangladeshi/bangladesh-address data: upazilas, city thanas, post offices, postcodes). Never guesses a place that
 * is not in the list; returns confidence 0 when nothing matched.
 *
 * @return array{division: ?string, district: ?string, area: ?string, postcode: ?string, confidence: float}
 */
final class BdAddress
{
    private const BN_DIGITS = ['০' => '0', '১' => '1', '২' => '2', '৩' => '3', '৪' => '4', '৫' => '5', '৬' => '6', '৭' => '7', '৮' => '8', '৯' => '9'];

    public static function parse(?string $address, ?string $zone = null): array
    {
        $none = ['division' => null, 'district' => null, 'area' => null, 'postcode' => null, 'confidence' => 0.0];
        $raw = trim(strtr(MetaMatching::nfkc((string) $address), self::BN_DIGITS));
        if ($raw === '') {
            return $none;
        }
        $district = MetaMatching::districtFromAddress($raw) ?? ($zone === 'inside_dhaka' ? 'dhaka' : null);
        $districtTyped = MetaMatching::districtFromAddress($raw) !== null;

        // English words and 2–3 word joins ("mirpur 10" → mirpur, "cox's bazar" → coxsbazar)
        $clean = preg_replace('/[^a-z]+/', ' ', preg_replace("/['’`.]/u", '', mb_strtolower($raw)));
        $words = array_values(array_filter(explode(' ', trim((string) $clean)), fn ($w) => $w !== ''));
        $grams = [];
        foreach ($words as $i => $w) {
            $grams[$w] = true;
            if ($i > 0) {
                $grams[$words[$i - 1].$w] = true;
            }
            if ($i > 1) {
                $grams[$words[$i - 2].$words[$i - 1].$w] = true;
            }
        }

        $hits = [];
        foreach (self::areas() as $a) {
            $score = 0;
            foreach ($a['bn'] as $bn) {
                if (mb_strlen($bn) >= 3 && str_contains($raw, $bn)) {
                    $score = max($score, mb_strlen($bn) * 2);
                }
            }
            if ($a['en'] !== '') {
                if (isset($grams[$a['en']])) {
                    $score = max($score, strlen($a['en']));
                } elseif (strlen($a['en']) > 5) {
                    foreach ($grams as $g => $_) {
                        if (abs(strlen($g) - strlen($a['en'])) <= 1 && levenshtein($g, $a['en']) <= 1) {
                            $score = max($score, strlen($a['en']) - 1);
                            break;
                        }
                    }
                }
            }
            if ($score > 0) {
                $hits[] = $a + ['score' => $score];
            }
        }
        if ($district !== null) {
            $hits = array_values(array_filter($hits, fn ($h) => $h['d'] === $district));
        } else {
            // No district named: only a place name that exists in one district only decides it.
            $hits = array_values(array_filter($hits, fn ($h) => ! $h['amb']));
            $districts = array_unique(array_column($hits, 'd'));
            if (count($districts) !== 1) {
                $hits = [];
            }
        }
        usort($hits, fn ($a, $b) => $b['score'] <=> $a['score']);
        $area = $hits[0] ?? null;
        $district ??= $area['d'] ?? null;

        $postcode = null;
        if (preg_match_all('/(?:^|\D)(\d{4})(?=\D|$)/', $raw, $m)) {
            foreach ($m[1] as $c) {
                if ((int) $c >= 1000 && (int) $c <= 9499) {
                    $postcode = $c;
                    break;
                }
            }
        }
        $postcode ??= $area['zp'] ?? null;
        if ($postcode === null && $district !== null && ($area !== null || $districtTyped)) {
            $postcode = self::districtPostcodes()[$district] ?? null; // the district town's head post office
        }

        if ($district === null) {
            return $postcode !== null ? ['postcode' => $postcode] + $none : $none;
        }
        $confidence = match (true) {
            $area !== null && ($districtTyped || $zone === 'inside_dhaka') => 0.9,
            $area !== null => 0.75,
            $districtTyped => 0.6,
            default => 0.4, // only "inside Dhaka" chosen
        };

        return ['division' => MetaMatching::divisionOfDistrict($district), 'district' => $district, 'area' => $area['en'] ?? null,
            'postcode' => $postcode, 'confidence' => $confidence];
    }

    /** @return array<string, string> district => head post office code */
    private static function districtPostcodes(): array
    {
        static $codes;
        if ($codes === null) {
            $data = json_decode((string) @file_get_contents(resource_path('geo/bd-areas.json')), true);
            $codes = is_array($data['district_zp'] ?? null) ? $data['district_zp'] : [];
        }

        return $codes;
    }

    /** @return list<array{en: string, bn: list<string>, d: string, zp: ?string, amb: bool}> */
    private static function areas(): array
    {
        static $areas;
        if ($areas === null) {
            $data = json_decode((string) @file_get_contents(resource_path('geo/bd-areas.json')), true);
            $areas = is_array($data['areas'] ?? null) ? $data['areas'] : [];
        }

        return $areas;
    }
}
