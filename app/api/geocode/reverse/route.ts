import { NextRequest, NextResponse } from 'next/server';
import {
  parseMapboxFeatureToAdminArea,
  type AddressAdminArea,
} from '@/lib/address';
import { isValidCoordinate } from '@/lib/shipping';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `geocode-reverse:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak permintaan lokasi. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  const lat = Number(req.nextUrl.searchParams.get('lat'));
  const lng = Number(req.nextUrl.searchParams.get('lng'));
  if (!isValidCoordinate(lat, lng)) {
    return NextResponse.json(
      { error: 'Koordinat lat/lng tidak valid.' },
      { status: 400 }
    );
  }

  const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(
      {
        source: 'fallback',
        placeName: '',
        adminArea: {
          province: '',
          city: '',
          district: '',
          subdistrict: '',
          street: '',
        } satisfies AddressAdminArea,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url =
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng.toFixed(6)},${lat.toFixed(6)}.json` +
      `?access_token=${encodeURIComponent(token)}` +
      `&country=ID&language=id&types=address,poi,neighborhood,locality,district,place,region&limit=1`;

    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          source: 'fallback',
          placeName: '',
          adminArea: {
            province: '',
            city: '',
            district: '',
            subdistrict: '',
            street: '',
          } satisfies AddressAdminArea,
        },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const data = (await res.json()) as {
      features?: Array<Record<string, unknown>>;
    };
    const topFeature = Array.isArray(data.features) ? data.features[0] : null;
    const adminArea = parseMapboxFeatureToAdminArea(topFeature);
    const placeName =
      typeof topFeature?.place_name === 'string'
        ? topFeature.place_name
        : '';

    return NextResponse.json(
      {
        source: 'mapbox',
        placeName,
        adminArea,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      {
        source: 'fallback',
        placeName: '',
        adminArea: {
          province: '',
          city: '',
          district: '',
          subdistrict: '',
          street: '',
        } satisfies AddressAdminArea,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } finally {
    clearTimeout(timeout);
  }
}
