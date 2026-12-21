<?php

namespace App\Support\Finance;

/**
 * Reads the first sheet of an .xlsx (or a .csv) into rows of strings, without extra packages:
 * an .xlsx is a zip of XML parts (shared strings + sheet1).
 */
final class SheetRows
{
    /** @return list<list<string>> */
    public static function read(string $bytes, string $name): array
    {
        if (str_starts_with($bytes, "PK\x03\x04")) {
            return self::xlsx($bytes);
        }
        if (preg_match('/\.xlsx?$/i', $name)) {
            throw new \InvalidArgumentException('This file is not a readable .xlsx');
        }

        return self::csv($bytes);
    }

    private static function csv(string $bytes): array
    {
        $bytes = preg_replace('/^\xEF\xBB\xBF/', '', $bytes) ?? $bytes;
        $h = fopen('php://memory', 'r+');
        fwrite($h, $bytes);
        rewind($h);
        $rows = [];
        while (($r = fgetcsv($h, 0, ',', '"', '')) !== false) {
            $rows[] = array_map(fn ($v) => trim((string) $v), $r);
        }
        fclose($h);

        return $rows;
    }

    private static function xlsx(string $bytes): array
    {
        if (! class_exists(\ZipArchive::class)) {
            throw new \RuntimeException('The server cannot open .xlsx files; upload a .csv instead');
        }
        $tmp = tempnam(sys_get_temp_dir(), 'sheet');
        file_put_contents($tmp, $bytes);
        $zip = new \ZipArchive;
        try {
            if ($zip->open($tmp) !== true) {
                throw new \InvalidArgumentException('This file is not a readable .xlsx');
            }
            $shared = [];
            if (($xml = $zip->getFromName('xl/sharedStrings.xml')) !== false) {
                $sx = self::xml($xml);
                foreach ($sx->si as $si) {
                    $shared[] = isset($si->t) ? (string) $si->t : implode('', array_map(fn ($r) => (string) $r->t, iterator_to_array($si->r, false)));
                }
            }
            $sheetXml = $zip->getFromName('xl/worksheets/sheet1.xml');
            if ($sheetXml === false) {
                throw new \InvalidArgumentException('No sheet found in this file');
            }
            $sheet = self::xml($sheetXml);
            $rows = [];
            foreach ($sheet->sheetData->row as $row) {
                $cells = [];
                foreach ($row->c as $c) {
                    $ref = (string) $c['r'];
                    $col = self::colIndex(preg_replace('/\d+/', '', $ref) ?: 'A');
                    $type = (string) $c['t'];
                    $v = $type === 'inlineStr' ? (string) $c->is->t : (string) $c->v;
                    if ($type === 's') {
                        $v = $shared[(int) $v] ?? '';
                    }
                    $cells[$col] = trim($v);
                }
                if ($cells === []) {
                    continue;
                }
                $line = array_fill(0, max(array_keys($cells)) + 1, '');
                foreach ($cells as $i => $v) {
                    $line[$i] = $v;
                }
                $rows[] = $line;
                if (count($rows) > 20000) {
                    throw new \InvalidArgumentException('File too long (over 20,000 rows)');
                }
            }

            return $rows;
        } finally {
            $zip->close();
            @unlink($tmp);
        }
    }

    private static function xml(string $xml): \SimpleXMLElement
    {
        $x = simplexml_load_string($xml, \SimpleXMLElement::class, LIBXML_NONET | LIBXML_NOCDATA);
        if ($x === false) {
            throw new \InvalidArgumentException('Broken sheet');
        }

        return $x;
    }

    private static function colIndex(string $letters): int
    {
        $n = 0;
        foreach (str_split(strtoupper($letters)) as $ch) {
            $n = $n * 26 + (ord($ch) - 64);
        }

        return $n - 1;
    }
}
