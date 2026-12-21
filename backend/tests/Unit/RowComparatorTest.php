<?php

namespace Tests\Unit;

use App\Support\Import\RowComparator;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class RowComparatorTest extends TestCase
{
    public static function same(): array
    {
        return [
            'decimal scale' => ['3499', '3499.00', 'decimal'],
            'bool' => [1, '1', 'tinyint'],
            'json key order and spacing' => ['{"b": 1, "a": {"y": 2, "x": [1, 2]}}', '{"a":{"x":[1,2],"y":2},"b":1}', 'json'],
            'json unicode' => ['{"t":"বাং"}', '{"t":"বাং"}', 'json'],
            'datetime padding' => ['2026-11-23 04:35:47.0618', '2026-11-23 04:35:47.061800', 'datetime'],
            'null' => [null, null, 'text'],
            'bangla text' => ['বাসা স্কুল রোড', 'বাসা স্কুল রোড', 'text'],
        ];
    }

    public static function different(): array
    {
        return [
            'decimal value' => ['3499', '3499.01', 'decimal'],
            'null vs empty' => [null, '', 'text'],
            'json value' => ['{"a":1}', '{"a":2}', 'json'],
            'json array order matters' => ['[1,2]', '[2,1]', 'json'],
            'datetime microsecond' => ['2026-11-23 04:35:47.061800', '2026-11-23 04:35:47.061801', 'datetime'],
            'text case' => ['Dhaka', 'dhaka', 'text'],
            'trailing space' => ['Dhaka ', 'Dhaka', 'text'],
        ];
    }

    #[DataProvider('same')]
    public function test_same(mixed $a, mixed $b, string $type): void
    {
        $this->assertTrue((new RowComparator)->same($a, $b, $type));
    }

    #[DataProvider('different')]
    public function test_different(mixed $a, mixed $b, string $type): void
    {
        $this->assertFalse((new RowComparator)->same($a, $b, $type));
    }
}
