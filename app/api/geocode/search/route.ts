import { NextRequest, NextResponse } from 'next/server';
import {
  parseMapboxFeatureToAdminArea,
  type GeocodeSearchSuggestion,
} from '@/lib/address';
import { OUTLET_LAT, OUTLET_LNG } from '@/lib/shipping';
import { sanitizeTextInput } from '@/lib/security';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const clientIp = extractClientIp(req);
  const rl = checkRateLimit({
    key: `geocode-search:${clientIp}`,
    limit: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      {
        suggestions: [],
        error: `Terlalu banyak pencarian lokasi. Coba lagi dalam ${rl.retryAfterSeconds} detik.`,
      },
      {
        status: 429,
        headers: { 'Retry-After': String(rl.retryAfterSeconds) },
      }
    );
  }

  const q = sanitizeTextInput(req.nextUrl.searchParams.get('q'), 140);
  if (q.length < 2) {
    return NextResponse.json(
      { suggestions: [] },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const token = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim();
  if (!token) {
    return NextResponse.json(
      {
        source: 'fallback',
        suggestions: [],
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const url =
      `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json` +
      `?access_token=${encodeURIComponent(token)}` +
      `&country=ID&language=id&autocomplete=true&limit=5` +
      `&proximity=${OUTLET_LNG.toFixed(6)},${OUTLET_LAT.toFixed(6)}`;

    const res = await fetch(url, {
      signal: controller.signal,
      cache: 'no-store',
    });

    if (!res.ok) {
      return NextResponse.json(
        { source: 'fallback', suggestions: [] },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const data = (await res.json()) as {
      features?: Array<Record<string, unknown>>;
    };

    const suggestions: GeocodeSearchSuggestion[] = [];
    for (const feature of data.features ?? []) {
      const center = Array.isArray(feature.center) ? feature.center : null;
      const lng = center && typeof center[0] === 'number' ? center[0] : NaN;
      const lat = center && typeof center[1] === 'number' ? center[1] : NaN;
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;

      const label =
        typeof feature.text_id === 'string' && feature.text_id.trim()
          ? feature.text_id.trim()
          : typeof feature.text === 'string'
            ? feature.text.trim()
            : '';
      const placeName =
        typeof feature.place_name === 'string'
          ? feature.place_name.trim()
          : label;

      if (!placeName) continue;

      suggestions.push({
        id:
          typeof feature.id === 'string'
            ? feature.id
            : `${lat.toFixed(5)},${lng.toFixed(5)}`,
        label: label || placeName.split(',')[0] || placeName,
        placeName,
        lat,
        lng,
        adminArea: parseMapboxFeatureToAdminArea(feature),
      });
    }

    return NextResponse.json(
      { source: 'mapbox', suggestions },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      { source: 'fallback', suggestions: [] },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } finally {
    clearTimeout(timeout);
  }
}
