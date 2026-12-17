'use client';

import React, { useState } from 'react';
import { MapPin, Navigation, ShieldAlert } from 'lucide-react';
import { formatDistanceKm, OUTLET_LAT, OUTLET_LNG } from '@/lib/shipping';

interface AdminOrderMiniMapProps {
  lat: number | null | undefined;
  lng: number | null | undefined;
  distanceKm: number | null | undefined;
  address: string;
  landmark?: string;
}

/**
 * Quota-saving Courier / Admin Map Verification card:
 * Shows a lightweight static Mapbox mini preview + full address/landmark + real road distance,
 * paired with a prominent 1-click "Buka Rute di Google Maps" deep-link (no in-web turn-by-turn).
 */
export function AdminOrderMiniMap({
  lat,
  lng,
  distanceKm,
  address,
  landmark,
}: AdminOrderMiniMapProps) {
  const [imgFailed, setImgFailed] = useState(false);

  const hasCoords =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng);

  if (!hasCoords) return null;

  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim() ?? '';
  const googleMapsDirUrl = `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(6)},${lng.toFixed(6)}`;

  const staticMapUrl =
    mapboxToken && !imgFailed
      ? `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/pin-s-c+0A1410(${OUTLET_LNG},${OUTLET_LAT}),pin-s-home+003D29(${lng},${lat})/auto/360x150@2x?padding=32&access_token=${encodeURIComponent(mapboxToken)}`
      : null;

  const isSuspiciousDistance =
    typeof distanceKm === 'number' && (distanceKm > 15 || distanceKm < 0.05);

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#F5F7F6] overflow-hidden">
      <div className="grid grid-cols-1 sm:grid-cols-[156px_1fr] items-stretch">
        {/* Lightweight Static Mini Pin Preview */}
        <div className="relative min-h-[112px] bg-[#E6F2EE] border-b sm:border-b-0 sm:border-r border-[#E5E7EB] flex items-center justify-center overflow-hidden">
          {staticMapUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={staticMapUrl}
              alt={`Pin lokasi antar ${lat.toFixed(5)}, ${lng.toFixed(5)}`}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover min-h-[112px]"
            />
          ) : (
            <div className="w-full h-full min-h-[112px] p-3 flex flex-col items-center justify-center text-center gap-1.5 bg-gradient-to-br from-[#E6F2EE] to-[#F5F7F6]">
              <div className="w-8 h-8 rounded-full bg-[#003D29] text-white flex items-center justify-center shadow-sm">
                <MapPin className="w-4 h-4" strokeWidth={1.75} />
              </div>
              <span className="font-mono tabular-nums text-[10px] font-semibold text-[#003D29]">
                {lat.toFixed(5)}, {lng.toFixed(5)}
              </span>
            </div>
          )}

          {typeof distanceKm === 'number' && (
            <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-md bg-white/95 border border-black/10 font-mono tabular-nums text-[10px] font-semibold text-[#003D29] shadow-xs">
              {formatDistanceKm(distanceKm)}
            </span>
          )}
        </div>

        {/* Address, Landmark & 1-Click Google Maps Route Launcher */}
        <div className="p-3 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#003D29]">
                <ShieldAlert className="w-3 h-3" strokeWidth={1.75} />
                Lokasi Antar &amp; Rute Kurir
              </span>
              {isSuspiciousDistance && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-[#B45309]">
                  Perlu Cek Jarak
                </span>
              )}
            </div>
            <p className="text-xs text-[#0A1410] font-medium leading-snug line-clamp-2">
              {address || 'Alamat belum diisi'}
            </p>
            {landmark && (
              <p className="text-[11px] text-[#4B5563] truncate">
                Patokan: {landmark}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E7EB]">
            <span className="font-mono tabular-nums text-[10px] text-[#4B5563]">
              {lat.toFixed(5)}, {lng.toFixed(5)}
            </span>
            <a
              href={googleMapsDirUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="admin-open-google-maps-route"
              className="h-8 px-3 rounded-lg bg-[#003D29] hover:bg-[#002B1D] text-white text-[11px] font-semibold transition-colors inline-flex items-center gap-1.5 shadow-xs"
            >
              <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Buka Rute di Google Maps</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
