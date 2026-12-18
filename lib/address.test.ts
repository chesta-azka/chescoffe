import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGeocodeQueryFromAdminArea,
  EMPTY_ADDRESS_DETAIL,
  formatFullIndonesianAddress,
  mergeAdminAreaPreservingHouseDetails,
  parseMapboxFeatureToAdminArea,
  sanitizeAddressDetail,
  sanitizeRtRw,
  type AddressDetail,
} from './address';

test('parseMapboxFeatureToAdminArea extracts Indonesian administrative hierarchy', () => {
  const feature = {
    place_type: ['address'],
    text: 'Jl. Cisauk Raya',
    address: '12',
    place_name: 'Jl. Cisauk Raya 12, Cisauk, Tangerang, Banten, Indonesia',
    context: [
      { id: 'locality.1', text: 'Cisauk' },
      { id: 'district.2', text: 'Cisauk' },
      { id: 'place.3', text: 'Kabupaten Tangerang' },
      { id: 'region.4', text: 'Banten' },
    ],
  };

  const area = parseMapboxFeatureToAdminArea(feature);
  assert.equal(area.street, 'Jl. Cisauk Raya No. 12');
  assert.equal(area.subdistrict, 'Cisauk');
  assert.equal(area.district, 'Cisauk');
  assert.equal(area.city, 'Kabupaten Tangerang');
  assert.equal(area.province, 'Banten');
});

test('mergeAdminAreaPreservingHouseDetails updates Bagian A without ever touching Bagian B', () => {
  const current: AddressDetail = {
    province: 'Banten',
    city: 'Tangerang',
    district: 'Cisauk',
    subdistrict: 'Sampora',
    street: 'Cluster Lama',
    rt: '002',
    rw: '005',
    blockNumber: 'Blok B2 No. 14',
    landmark: 'Pagar hitam dekat pos satpam',
  };

  const merged = mergeAdminAreaPreservingHouseDetails(current, {
    province: 'Banten',
    city: 'Kota Tangerang Selatan',
    district: 'Serpong',
    subdistrict: 'Cilenggang',
    street: 'Jl. BSD Raya Utama',
  });

  assert.equal(merged.street, 'Jl. BSD Raya Utama');
  assert.equal(merged.city, 'Kota Tangerang Selatan');
  // Bagian B strictly preserved
  assert.equal(merged.rt, '002');
  assert.equal(merged.rw, '005');
  assert.equal(merged.blockNumber, 'Blok B2 No. 14');
  assert.equal(merged.landmark, 'Pagar hitam dekat pos satpam');
});

test('formatFullIndonesianAddress formats Bagian A + Bagian B cleanly', () => {
  const formatted = formatFullIndonesianAddress({
    province: 'Banten',
    city: 'Kabupaten Tangerang',
    district: 'Cisauk',
    subdistrict: 'Suradita',
    street: 'Cluster Serpong Garden',
    rt: '002',
    rw: '005',
    blockNumber: 'Blok B2 No. 14',
    landmark: 'Pagar hitam',
  });

  assert.equal(
    formatted,
    'Cluster Serpong Garden, Blok B2 No. 14, RT 002/RW 005, Kel. Suradita, Kec. Cisauk, Kabupaten Tangerang, Banten'
  );
  assert.ok(formatted.length <= 240);
});

test('sanitizeRtRw strips non-numeric characters and caps length at 4', () => {
  assert.equal(sanitizeRtRw('002a<script>'), '002');
  assert.equal(sanitizeRtRw('123456'), '1234');
  assert.equal(sanitizeRtRw(null), '');
});

test('sanitizeAddressDetail strips HTML/XSS and returns clean AddressDetail', () => {
  const clean = sanitizeAddressDetail({
    ...EMPTY_ADDRESS_DETAIL,
    street: '<b>Cluster Aman</b>',
    rt: '01!',
    rw: '09',
    blockNumber: 'Blok C3 <script>alert(1)</script>',
  });

  assert.equal(clean.street, 'Cluster Aman');
  assert.equal(clean.rt, '01');
  assert.equal(clean.rw, '09');
  assert.ok(!clean.blockNumber.includes('<script>'));
});

test('buildGeocodeQueryFromAdminArea joins non-empty Bagian A parts', () => {
  const q = buildGeocodeQueryFromAdminArea({
    province: 'Banten',
    city: 'Tangerang',
    district: 'Cisauk',
    subdistrict: '',
    street: 'Serpong Garden',
  });
  assert.equal(q, 'Serpong Garden, Cisauk, Tangerang, Banten');
});
