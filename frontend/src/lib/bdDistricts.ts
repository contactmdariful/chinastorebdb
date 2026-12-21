/** Bangladesh's 64 districts (Bengali, English). Dhaka district counts as "inside Dhaka" for delivery. */
export const BD_DISTRICTS: { bn: string; en: string }[] = [
  ['ঢাকা', 'Dhaka'], ['গাজীপুর', 'Gazipur'], ['নারায়ণগঞ্জ', 'Narayanganj'], ['নরসিংদী', 'Narsingdi'], ['মানিকগঞ্জ', 'Manikganj'], ['মুন্সিগঞ্জ', 'Munshiganj'],
  ['কিশোরগঞ্জ', 'Kishoreganj'], ['টাঙ্গাইল', 'Tangail'], ['ফরিদপুর', 'Faridpur'], ['গোপালগঞ্জ', 'Gopalganj'], ['মাদারীপুর', 'Madaripur'], ['রাজবাড়ী', 'Rajbari'], ['শরীয়তপুর', 'Shariatpur'],
  ['চট্টগ্রাম', 'Chattogram'], ['কক্সবাজার', "Cox's Bazar"], ['কুমিল্লা', 'Cumilla'], ['ব্রাহ্মণবাড়িয়া', 'Brahmanbaria'], ['চাঁদপুর', 'Chandpur'], ['নোয়াখালী', 'Noakhali'], ['ফেনী', 'Feni'],
  ['লক্ষ্মীপুর', 'Lakshmipur'], ['খাগড়াছড়ি', 'Khagrachhari'], ['রাঙ্গামাটি', 'Rangamati'], ['বান্দরবান', 'Bandarban'],
  ['সিলেট', 'Sylhet'], ['মৌলভীবাজার', 'Moulvibazar'], ['হবিগঞ্জ', 'Habiganj'], ['সুনামগঞ্জ', 'Sunamganj'],
  ['রাজশাহী', 'Rajshahi'], ['বগুড়া', 'Bogura'], ['পাবনা', 'Pabna'], ['সিরাজগঞ্জ', 'Sirajganj'], ['নাটোর', 'Natore'], ['নওগাঁ', 'Naogaon'], ['চাঁপাইনবাবগঞ্জ', 'Chapainawabganj'], ['জয়পুরহাট', 'Joypurhat'],
  ['খুলনা', 'Khulna'], ['যশোর', 'Jashore'], ['সাতক্ষীরা', 'Satkhira'], ['বাগেরহাট', 'Bagerhat'], ['কুষ্টিয়া', 'Kushtia'], ['চুয়াডাঙ্গা', 'Chuadanga'], ['মেহেরপুর', 'Meherpur'], ['ঝিনাইদহ', 'Jhenaidah'], ['মাগুরা', 'Magura'], ['নড়াইল', 'Narail'],
  ['বরিশাল', 'Barishal'], ['ভোলা', 'Bhola'], ['পটুয়াখালী', 'Patuakhali'], ['পিরোজপুর', 'Pirojpur'], ['ঝালকাঠি', 'Jhalokati'], ['বরগুনা', 'Barguna'],
  ['রংপুর', 'Rangpur'], ['দিনাজপুর', 'Dinajpur'], ['গাইবান্ধা', 'Gaibandha'], ['কুড়িগ্রাম', 'Kurigram'], ['লালমনিরহাট', 'Lalmonirhat'], ['নীলফামারী', 'Nilphamari'], ['পঞ্চগড়', 'Panchagarh'], ['ঠাকুরগাঁও', 'Thakurgaon'],
  ['ময়মনসিংহ', 'Mymensingh'], ['জামালপুর', 'Jamalpur'], ['শেরপুর', 'Sherpur'], ['নেত্রকোনা', 'Netrokona'],
].map(([bn, en]) => ({ bn, en }));

export const zoneForDistrict = (bn: string): 'inside_dhaka' | 'outside_dhaka' => (bn === 'ঢাকা' ? 'inside_dhaka' : 'outside_dhaka');

/** Adds the chosen district to the end of the address unless the customer already wrote it. */
export function withDistrict(address: string, district: string | null): string {
  const d = BD_DISTRICTS.find((x) => x.bn === district);
  if (!d) return address;
  const a = address.toLowerCase();
  if (address.includes(d.bn) || a.includes(d.en.toLowerCase())) return address;
  return `${address.trim()}, ${d.bn}`;
}
