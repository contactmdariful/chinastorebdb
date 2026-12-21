# resources/geo

- `v4.bin`, `v6.bin`: IP → country, built at deploy from the regional internet registries (tools/build-geoip.php). Not in git.
- `bd-areas.json`: Bangladesh upazilas, city thanas, post offices and postcodes (Bangla + English names) for
  `App\Support\Geo\BdAddress`. Built from `@bangladeshi/bangladesh-address` 3.1.0 (MIT licence,
  https://www.npmjs.com/package/@bangladeshi/bangladesh-address), plus Bangla names for common Dhaka / Chattogram /
  Gazipur / Narayanganj areas and the district head post office codes of Dhaka (1000), Chattogram (4000) and Cumilla (3500).
