<?php

namespace Tests\Feature;

use App\Support\Geo\BdAddress;
use App\Support\Meta\MetaMatching;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/** Place from a one-line address (Bangla, English, mixed, misspelt) for Meta's ct / st / zp. */
class BdAddressTest extends TestCase
{
    public static function addresses(): array
    {
        return [
            'Bangla Dhaka thana' => ['বাসা ১২, রোড ৫, মিরপুর ১০, ঢাকা', 'inside_dhaka', 'dhaka', 'mirpur', '1216'],
            'English upazila + old district name' => ['Chandina, Comilla', 'outside_dhaka', 'cumilla', 'chandina', '3510'],
            'Bangla upazila' => ['গ্রাম: চরপাড়া, ডাকঘর: কালিহাতী, টাঙ্গাইল', 'outside_dhaka', 'tangail', 'kalihati', '1970'],
            'Dhaka area, no district written' => ['House 7, Road 3, Uttara Sector 10', 'inside_dhaka', 'dhaka', 'uttara', '1230'],
            'typed postcode wins' => ['Mohammadpur Town Hall, Dhaka 1207', 'inside_dhaka', 'dhaka', 'mohammadpur', '1207'],
            'Bangla city area (post office)' => ['নারায়ণগঞ্জ ফতুল্লা', 'outside_dhaka', 'narayanganj', 'fatullah', '1420'],
            'place unique to one district' => ['Savar', 'outside_dhaka', 'dhaka', 'savar', '1340'],
            'sadar town' => ['Kalibari bazar, Brahmanbaria sadar', 'outside_dhaka', 'brahmanbaria', null, null],
            'one-letter typo' => ['Chandinaa bazar, cumilla', 'outside_dhaka', 'cumilla', 'chandina', '3510'],
            'district only' => ['Sylhet', 'outside_dhaka', 'sylhet', null, '3100'],
            'nothing known' => ['near the big mosque', 'outside_dhaka', null, null, null],
        ];
    }

    #[DataProvider('addresses')]
    public function test_reads_the_place(string $address, string $zone, ?string $district, ?string $area, ?string $postcode): void
    {
        $r = BdAddress::parse($address, $zone);
        $this->assertSame($district, $r['district'], $address);
        if ($area !== null) {
            $this->assertSame($area, $r['area'], $address);
        }
        if ($postcode !== null) {
            $this->assertSame($postcode, $r['postcode'], $address);
        }
        $this->assertSame($district === null ? 0.0 : true, $district === null ? $r['confidence'] : $r['confidence'] > 0);
    }

    public function test_meta_fields_carry_postcode_and_division(): void
    {
        $c = ['name' => 'মোঃ রহিম উদ্দিন', 'phone' => '০১৭১২৩৪৫৬৭৮', 'address' => 'Chandina, Comilla', 'shippingZone' => 'outside_dhaka'];
        $n = MetaMatching::withPlace(MetaMatching::normalizeCustomer($c), null, $c['address'], $c['shippingZone']);
        $this->assertSame(['8801712345678', 'cumilla', 'chattogram', '3510', 'bd'], [$n['ph'], $n['ct'], $n['st'], $n['zp'], $n['country']]);
        // Staff-checked place wins over the address
        $n = MetaMatching::withPlace(MetaMatching::normalizeCustomer($c), ['district' => 'feni', 'postcode' => '3900'], $c['address'], null);
        $this->assertSame(['feni', 'chattogram', '3900'], [$n['ct'], $n['st'], $n['zp']]);
        $this->assertSame(hash('sha256', 'zb_cust_8801712345678'), MetaMatching::customerId('01712-345678'));
        $this->assertSame('2400:c600:1:2::3', MetaMatching::publicIpv6('2400:c600:1:2::3'));
        $this->assertNull(MetaMatching::publicIpv6('fd00::1'));
        $this->assertNull(MetaMatching::publicIpv6('103.1.2.3'));
    }
}
