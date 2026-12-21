<?php

namespace Tests\Unit;

use App\Support\Import\ValueConverter;
use InvalidArgumentException;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class ValueConverterTest extends TestCase
{
    private function converter(): ValueConverter
    {
        return new ValueConverter('https://zouuffgvmiekphfuoqay.supabase.co', 'https://chinastorebdb.com');
    }

    public static function cases(): array
    {
        return [
            'timestamptz short offset' => ['2026-11-23 04:35:47.0618+00', 'datetime', '2026-11-23 04:35:47.061800'],
            'timestamptz Dhaka offset → UTC' => ['2026-11-23 10:35:47+06', 'datetime', '2026-11-23 04:35:47.000000'],
            'timestamptz half-hour offset' => ['2026-11-23 04:35:47.123456+05:30', 'datetime', '2026-11-22 23:05:47.123456'],
            'bool true' => [true, 'tinyint', 1],
            'bool false' => [false, 'tinyint', 0],
            'bool text t' => ['t', 'tinyint', 1],
            'date' => ['2026-11-29', 'date', '2026-11-29'],
            'null json' => [null, 'json', null],
            'bangla text untouched' => ['বাংলা টেক্সট', 'text', 'বাংলা টেক্সট'],
            'decimal untouched' => ['3499.00', 'decimal', '3499.00'],
            'storage url' => ['https://zouuffgvmiekphfuoqay.supabase.co/storage/v1/object/public/product-images/a b.jpg', 'text',
                'https://chinastorebdb.com/storage/v1/object/public/product-images/a b.jpg'],
            'escaped storage url in json' => ['{"u":"https:\/\/zouuffgvmiekphfuoqay.supabase.co\/storage\/v1\/object\/public\/branding\/logo.png"}', 'json',
                '{"u":"https:\/\/chinastorebdb.com\/storage\/v1\/object\/public\/branding\/logo.png"}'],
            'non-storage supabase url untouched' => ['https://zouuffgvmiekphfuoqay.supabase.co/functions/v1/x', 'text', 'https://zouuffgvmiekphfuoqay.supabase.co/functions/v1/x'],
            'render url in json' => ['{"u":"https://zouuffgvmiekphfuoqay.supabase.co/storage/v1/render/image/public/product-images/x.webp?width=400"}', 'json',
                '{"u":"https://chinastorebdb.com/storage/v1/render/image/public/product-images/x.webp?width=400"}'],
        ];
    }

    #[DataProvider('cases')]
    public function test_converts_supabase_values(mixed $in, string $type, mixed $expected): void
    {
        $this->assertSame($expected, $this->converter()->convert($in, $type));
    }

    public function test_rejects_invalid_json(): void
    {
        $this->expectException(InvalidArgumentException::class);
        $this->converter()->convert('{bad', 'json');
    }

    public function test_no_rewrite_without_storage_base(): void
    {
        $c = new ValueConverter('https://zouuffgvmiekphfuoqay.supabase.co', null);
        $url = 'https://zouuffgvmiekphfuoqay.supabase.co/storage/v1/object/public/branding/logo.png';
        $this->assertSame($url, $c->convert($url, 'text'));
    }
}
