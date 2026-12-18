import { sanitizeTextInput } from './security';

/**
 * Structured Indonesian delivery address model split cleanly into:
 * - Bagian A (Administrative Area): auto-filled from Mapbox Reverse/Forward Geocoding, manually editable
 * - Bagian B (House Details): manual user input, NEVER overwritten when Mapbox pin moves
 */
export interface AddressAdminArea {
  province: string;
  city: string;
  district: string;
  subdistrict: string;
  street: string;
}

export interface AddressHouseDetails {
  rt: string;
  rw: string;
  blockNumber: string;
  landmark: string;
}

export interface AddressDetail extends AddressAdminArea, AddressHouseDetails {}

export interface GeocodeSearchSuggestion {
  id: string;
  label: string;
  placeName: string;
  lat: number;
  lng: number;
  adminArea: AddressAdminArea;
}

export const EMPTY_ADDRESS_DETAIL: AddressDetail = {
  province: '',
  city: '',
  district: '',
  subdistrict: '',
  street: '',
  rt: '',
  rw: '',
  blockNumber: '',
  landmark: '',
};

/**
 * Normalize RT / RW inputs to safe digits (max 4 chars, e.g., "002").
 */
export function sanitizeRtRw(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw)
    .replace(/[^0-9]/g, '')
    .slice(0, 4);
}

/**
 * Sanitize untrusted AddressDetail payload from client or Firestore.
 */
export function sanitizeAddressDetail(raw: unknown): AddressDetail {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_ADDRESS_DETAIL };
  }
  const obj = raw as Record<string, unknown>;
  return {
    province: sanitizeTextInput(obj.province, 80),
    city: sanitizeTextInput(obj.city, 80),
    district: sanitizeTextInput(obj.district, 80),
    subdistrict: sanitizeTextInput(obj.subdistrict, 80),
    street: sanitizeTextInput(obj.street, 140),
    rt: sanitizeRtRw(obj.rt),
    rw: sanitizeRtRw(obj.rw),
    blockNumber: sanitizeTextInput(obj.blockNumber, 80),
    landmark: sanitizeTextInput(obj.landmark, 180),
  };
}

/**
 * Merges incoming Mapbox Bagian A administrative fields into current AddressDetail
 * while strictly preserving Bagian B (rt, rw, blockNumber, landmark).
 */
export function mergeAdminAreaPreservingHouseDetails(
  current: AddressDetail,
  incoming: Partial<AddressAdminArea>
): AddressDetail {
  return {
    province:
      incoming.province !== undefined
        ? sanitizeTextInput(incoming.province, 80)
        : current.province,
    city:
      incoming.city !== undefined
        ? sanitizeTextInput(incoming.city, 80)
        : current.city,
    district:
      incoming.district !== undefined
        ? sanitizeTextInput(incoming.district, 80)
        : current.district,
    subdistrict:
      incoming.subdistrict !== undefined
        ? sanitizeTextInput(incoming.subdistrict, 80)
        : current.subdistrict,
    street:
      incoming.street !== undefined
        ? sanitizeTextInput(incoming.street, 140)
        : current.street,
    // Bagian B is NEVER overwritten by map pin updates
    rt: current.rt,
    rw: current.rw,
    blockNumber: current.blockNumber,
    landmark: current.landmark,
  };
}

/**
 * Parses a Mapbox Geocoding v5 GeoJSON feature into structured Indonesian
 * Bagian A administrative fields (Provinsi, Kota/Kabupaten, Kecamatan, Kelurahan/Desa, Jalan/Cluster).
 */
export function parseMapboxFeatureToAdminArea(
  feature: Record<string, unknown> | null | undefined
): AddressAdminArea {
  if (!feature || typeof feature !== 'object') {
    return {
      province: '',
      city: '',
      district: '',
      subdistrict: '',
      street: '',
    };
  }

  let province = '';
  let city = '';
  let district = '';
  let subdistrict = '';
  let street = '';

  const placeTypes = Array.isArray(feature.place_type)
    ? (feature.place_type as unknown[]).filter((t): t is string => typeof t === 'string')
    : [];
  const text =
    typeof feature.text_id === 'string' && feature.text_id.trim()
      ? feature.text_id.trim()
      : typeof feature.text === 'string'
        ? feature.text.trim()
        : '';
  const addressNumber =
    typeof feature.address === 'string' ? feature.address.trim() : '';

  if (
    placeTypes.includes('address') ||
    placeTypes.includes('poi') ||
    placeTypes.includes('neighborhood')
  ) {
    street = addressNumber && text ? `${text} No. ${addressNumber}` : text;
  } else if (placeTypes.includes('locality')) {
    subdistrict = text;
  } else if (placeTypes.includes('district')) {
    district = text;
  } else if (placeTypes.includes('place')) {
    city = text;
  } else if (placeTypes.includes('region')) {
    province = text;
  }

  const context = Array.isArray(feature.context)
    ? (feature.context as Array<Record<string, unknown>>)
    : [];

  for (const ctx of context) {
    const id = typeof ctx.id === 'string' ? ctx.id : '';
    const ctxText =
      typeof ctx.text_id === 'string' && ctx.text_id.trim()
        ? ctx.text_id.trim()
        : typeof ctx.text === 'string'
          ? ctx.text.trim()
          : '';
    if (!ctxText) continue;

    if (id.startsWith('neighborhood.') && !street) {
      street = ctxText;
    } else if (id.startsWith('locality.') && !subdistrict) {
      subdistrict = ctxText;
    } else if (id.startsWith('district.') && !district) {
      district = ctxText;
    } else if (id.startsWith('place.') && !city) {
      city = ctxText;
    } else if (id.startsWith('region.') && !province) {
      province = ctxText;
    }
  }

  // Fallback for Indonesia where Mapbox sometimes puts Kecamatan in `locality` or `place`
  if (!street && typeof feature.place_name === 'string') {
    const firstPart = feature.place_name.split(',')[0]?.trim() ?? '';
    if (firstPart && firstPart !== subdistrict && firstPart !== city) {
      street = firstPart;
    }
  }

  return {
    province: sanitizeTextInput(province, 80),
    city: sanitizeTextInput(city, 80),
    district: sanitizeTextInput(district, 80),
    subdistrict: sanitizeTextInput(subdistrict, 80),
    street: sanitizeTextInput(street, 140),
  };
}

/**
 * Formats structured Bagian A + Bagian B fields into a crisp, readable
 * Indonesian courier address string (max 240 chars for Firestore order compliance).
 */
export function formatFullIndonesianAddress(detail: AddressDetail): string {
  const parts: string[] = [];

  const streetPart = detail.street.trim();
  const blockPart = detail.blockNumber.trim();
  if (streetPart && blockPart) {
    parts.push(`${streetPart}, ${blockPart}`);
  } else if (streetPart) {
    parts.push(streetPart);
  } else if (blockPart) {
    parts.push(blockPart);
  }

  const rt = detail.rt.trim();
  const rw = detail.rw.trim();
  if (rt && rw) {
    parts.push(`RT ${rt}/RW ${rw}`);
  } else if (rt) {
    parts.push(`RT ${rt}`);
  } else if (rw) {
    parts.push(`RW ${rw}`);
  }

  if (detail.subdistrict.trim()) {
    parts.push(`Kel. ${detail.subdistrict.trim()}`);
  }
  if (detail.district.trim()) {
    parts.push(`Kec. ${detail.district.trim()}`);
  }
  if (detail.city.trim()) {
    parts.push(detail.city.trim());
  }
  if (detail.province.trim()) {
    parts.push(detail.province.trim());
  }

  return sanitizeTextInput(parts.join(', '), 240);
}

/**
 * Builds a concise forward-geocoding query string from Bagian A fields
 * when the user clicks "Sesuaikan Pin ke Alamat".
 */
export function buildGeocodeQueryFromAdminArea(area: AddressAdminArea): string {
  const parts = [
    area.street.trim(),
    area.subdistrict.trim(),
    area.district.trim(),
    area.city.trim(),
    area.province.trim(),
  ].filter(Boolean);
  return sanitizeTextInput(parts.join(', '), 180);
}

/**
 * Checks if at least one meaningful administrative or street field is filled.
 */
export function hasMinimalIndonesianAddress(detail: AddressDetail): boolean {
  const formatted = formatFullIndonesianAddress(detail);
  return formatted.length >= 5;
}
