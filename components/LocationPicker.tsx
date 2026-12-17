'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
} from 'lucide-react';
import {
  calculateShippingCost,
  fetchRouteDistanceKm,
  formatDistanceKm,
  type Coordinates,
  type RouteDistanceResult,
  type ShippingCalculation,
} from '@/lib/shipping';
import { formatRupiah } from '@/lib/cart-utils';

const DynamicLocationPickerMap = dynamic(
  () => import('@/components/LocationPickerMap'),
  {
    ssr: false,
    loading: () => (
      <div
        aria-label="Memuat peta lokasi"
        className="w-full h-[260px] lg:h-[340px] rounded-xl border border-[#E5E5E0] bg-[#F4F3EF] flex flex-col items-center justify-center gap-2 text-xs text-[#71717A]"
      >
        <Loader2 className="w-4 h-4 animate-spin text-[#0A1410]" strokeWidth={1.5} />
        <span>Memuat peta pengantaran...</span>
      </div>
    ),
  }
);

export interface LocationSelectionState {
  coords: Coordinates;
  route: RouteDistanceResult | null;
  shipping: ShippingCalculation | null;
  isCalculating: boolean;
}

interface LocationPickerProps {
  value: Coordinates;
  onChange: (state: LocationSelectionState) => void;
}

export function LocationPicker({ value, onChange }: LocationPickerProps) {
  const [coords, setCoords] = useState<Coordinates>(value);
  const [flyTrigger, setFlyTrigger] = useState(0);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [isCalculating, setIsCalculating] = useState(true);
  const [routeResult, setRouteResult] = useState<RouteDistanceResult | null>(
    null
  );
  const [shipping, setShipping] = useState<ShippingCalculation | null>(null);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const requestSeqRef = useRef(0);

  // Debounced OSRM driving route distance calculation (500ms) with Haversine x 1.3 fallback
  useEffect(() => {
    let active = true;
    const seq = ++requestSeqRef.current;

    const timer = window.setTimeout(async () => {
      if (!active) return;
      setIsCalculating(true);
      onChangeRef.current({
        coords,
        route: routeResult,
        shipping,
        isCalculating: true,
      });

      const route = await fetchRouteDistanceKm(coords, 5000);
      if (!active || seq !== requestSeqRef.current) return;

      const calc = calculateShippingCost(route.distanceKm);
      setRouteResult(route);
      setShipping(calc);
      setIsCalculating(false);
      onChangeRef.current({
        coords,
        route,
        shipping: calc,
        isCalculating: false,
      });
    }, 500);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
    // Intentionally depend on primitive lat/lng so map settle triggers one debounced OSRM lookup
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coords.lat, coords.lng]);

  const handleCenterChange = useCallback((next: Coordinates) => {
    setGeoError(null);
    setCoords(next);
  }, []);

  const handleUseCurrentLocation = () => {
    setGeoError(null);

    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      setGeoError(
        'Browser Anda tidak mendukung deteksi lokasi otomatis. Geser peta secara manual untuk menentukan pin.'
      );
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const next: Coordinates = {
          lat: Math.round(position.coords.latitude * 1000000) / 1000000,
          lng: Math.round(position.coords.longitude * 1000000) / 1000000,
        };
        setCoords(next);
        setFlyTrigger((n) => n + 1);
        setIsLocating(false);
      },
      (error) => {
        setIsLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError(
            'Izin lokasi ditolak. Aktifkan izin lokasi di browser atau geser pin di peta secara manual.'
          );
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setGeoError(
            'Sinyal lokasi tidak tersedia saat ini. Silakan geser peta secara manual.'
          );
        } else if (error.code === error.TIMEOUT) {
          setGeoError(
            'Waktu deteksi lokasi habis. Coba lagi atau geser peta ke titik rumah Anda.'
          );
        } else {
          setGeoError(
            'Tidak dapat membaca lokasi Anda. Silakan geser peta secara manual.'
          );
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 30000,
      }
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs text-[#71717A]">
          <MapPin className="w-3.5 h-3.5 text-[#0A1410]" strokeWidth={1.5} />
          <span>Titik Pengantaran</span>
        </div>

        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={isLocating}
          className="h-9 px-3 rounded-lg bg-white border border-[#E5E5E0] text-xs font-medium text-[#0A1410] hover:border-[#0A1410]/40 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {isLocating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
          ) : (
            <Crosshair className="w-3.5 h-3.5" strokeWidth={1.5} />
          )}
          <span>
            {isLocating ? 'Mencari Lokasi...' : 'Gunakan Lokasi Saya Saat Ini'}
          </span>
        </button>
      </div>

      <DynamicLocationPickerMap
        position={coords}
        flyTrigger={flyTrigger}
        onCenterChange={handleCenterChange}
      />

      {geoError && (
        <div
          role="alert"
          className="bg-white border border-[#E5E5E0] rounded-xl p-3 flex items-start gap-2 text-xs text-[#B91C1C]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
          <span>{geoError}</span>
        </div>
      )}

      <div className="bg-white border border-[#E5E5E0] rounded-xl p-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-[#71717A]">
            <Navigation className="w-3.5 h-3.5 text-[#0A1410]" strokeWidth={1.5} />
            <span>Jarak Rute dari Outlet</span>
          </div>

          {isCalculating ? (
            <div className="mt-1 flex items-center gap-1.5 text-xs text-[#71717A]">
              <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
              <span>Menghitung rute jalan...</span>
            </div>
          ) : shipping ? (
            <div className="mt-1 flex items-baseline gap-2 flex-wrap">
              <span
                data-testid="delivery-distance"
                className="font-mono tabular-nums text-sm font-semibold text-[#0A1410]"
              >
                {formatDistanceKm(shipping.distanceKm)}
              </span>
              <span aria-hidden="true" className="text-[#D4D4CE]">
                ·
              </span>
              <span
                className={`text-xs ${
                  shipping.inRange ? 'text-[#71717A]' : 'text-[#B91C1C] font-medium'
                }`}
              >
                {shipping.zoneLabel}
              </span>
            </div>
          ) : null}

          <p className="mt-1 font-mono tabular-nums text-[11px] text-[#A1A1AA]">
            {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
          </p>
        </div>

        <div className="text-right shrink-0">
          <span className="block text-[11px] text-[#71717A]">Ongkir</span>
          {isCalculating ? (
            <span className="mt-0.5 inline-block h-4 w-16 rounded bg-[#EFECE6] animate-pulse" />
          ) : shipping?.inRange ? (
            <span
              data-testid="delivery-fee"
              className="font-mono tabular-nums text-sm font-semibold text-[#0A1410] whitespace-nowrap"
            >
              {formatRupiah(shipping.shippingFee)}
            </span>
          ) : (
            <span className="text-xs font-medium text-[#B91C1C]">
              Tidak Tersedia
            </span>
          )}
        </div>
      </div>

      {!isCalculating && shipping && !shipping.inRange && (
        <div
          role="alert"
          className="bg-white border border-[#B91C1C]/30 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-[#B91C1C]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
          <p className="leading-relaxed">{shipping.outOfRangeMessage}</p>
        </div>
      )}
    </div>
  );
}
