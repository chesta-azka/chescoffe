'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  CheckCircle2,
  LocateFixed,
  Loader2,
  MapPin,
  Route,
  Save,
} from 'lucide-react';
import {
  calculateShippingCost,
  fetchRouteDistanceKm,
  formatDistanceKm,
  OUTLET_LAT,
  OUTLET_LNG,
  type Coordinates,
  type RouteDistanceResult,
  type ShippingCalculation,
} from '@/lib/shipping';
import { formatRupiah } from '@/lib/cart-utils';
import {
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
  type GuestProfile,
} from '@/lib/guest-profile';

const LocationPickerMap = dynamic(
  () => import('@/components/LocationPickerMap'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[270px] lg:h-[340px] rounded-xl border border-[#E5E7EB] bg-[#F5F7F6] flex flex-col items-center justify-center gap-2 text-xs text-[#4B5563]">
        <Loader2 className="w-4 h-4 animate-spin text-[#003D29]" strokeWidth={1.5} />
        <span>Memuat peta interaktif...</span>
      </div>
    ),
  }
);

export const INITIAL_DELIVERY_COORDS: Coordinates = {
  lat: Number((OUTLET_LAT + 0.0034).toFixed(6)),
  lng: Number((OUTLET_LNG + 0.0032).toFixed(6)),
};

export interface AddressPickerState {
  name: string;
  phone: string;
  address: string;
  landmark: string;
  coords: Coordinates;
  route: RouteDistanceResult | null;
  shipping: ShippingCalculation | null;
  isCalculating: boolean;
}

export interface AddressPickerErrors {
  name?: string;
  phone?: string;
  address?: string;
  landmark?: string;
}

interface AddressPickerProps {
  fulfillmentType?: 'delivery' | 'pickup';
  defaultName?: string;
  defaultPhone?: string;
  defaultAddress?: string;
  defaultLandmark?: string;
  errors?: AddressPickerErrors;
  onClearError?: (field: keyof AddressPickerErrors) => void;
  onChange: (state: AddressPickerState) => void;
}

export function AddressPicker({
  fulfillmentType = 'delivery',
  defaultName = '',
  defaultPhone = '',
  defaultAddress = '',
  defaultLandmark = '',
  errors = {},
  onClearError,
  onChange,
}: AddressPickerProps) {
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [coords, setCoords] = useState<Coordinates>(INITIAL_DELIVERY_COORDS);
  const [flyTrigger, setFlyTrigger] = useState(0);

  const [isHydratedFromStorage, setIsHydratedFromStorage] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const [isCalculating, setIsCalculating] = useState(true);
  const [route, setRoute] = useState<RouteDistanceResult | null>(null);
  const [shipping, setShipping] = useState<ShippingCalculation | null>(null);

  const hasUserEditedNameRef = useRef(false);
  const requestSeqRef = useRef(0);
  const onChangeRef = useRef(onChange);

  const savedNotice =
    isHydratedFromStorage &&
    Boolean(name.trim() || phone.trim() || address.trim() || landmark.trim());

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // 1. Hydrate from localStorage (`chescoffe_guest_profile`) asynchronously after mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = loadGuestProfileFromStorage();
      if (saved) {
        if (saved.name) {
          setName(saved.name);
          hasUserEditedNameRef.current = true;
        }
        if (saved.phone) setPhone(saved.phone);
        if (saved.address) setAddress(saved.address);
        if (saved.landmark) setLandmark(saved.landmark);
        if (typeof saved.lat === 'number' && typeof saved.lng === 'number') {
          setCoords({ lat: saved.lat, lng: saved.lng });
          setFlyTrigger((c) => c + 1);
        }
      }
      setIsHydratedFromStorage(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Fill logged-in profile details only if localStorage/field is currently empty
  useEffect(() => {
    if (!isHydratedFromStorage) return;
    const timer = window.setTimeout(() => {
      if (!hasUserEditedNameRef.current && !name.trim() && defaultName.trim()) {
        setName(defaultName.trim());
      }
      if (!phone.trim() && defaultPhone.trim()) {
        setPhone(defaultPhone.trim());
      }
      if (!address.trim() && defaultAddress.trim()) {
        setAddress(defaultAddress.trim());
      }
      if (!landmark.trim() && defaultLandmark.trim()) {
        setLandmark(defaultLandmark.trim());
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    address,
    defaultAddress,
    defaultLandmark,
    defaultName,
    defaultPhone,
    isHydratedFromStorage,
    landmark,
    name,
    phone,
  ]);

  // 2. Auto-save every change to localStorage (`chescoffe_guest_profile`)
  useEffect(() => {
    if (!isHydratedFromStorage) return;
    const profile: GuestProfile = {
      name,
      phone,
      address,
      landmark,
      lat: coords.lat,
      lng: coords.lng,
    };
    saveGuestProfileToStorage(profile);
  }, [address, coords.lat, coords.lng, isHydratedFromStorage, landmark, name, phone]);

  // 3. Recompute shipping distance & fee whenever pin coordinates change
  useEffect(() => {
    const seq = ++requestSeqRef.current;
    const timer = window.setTimeout(async () => {
      setIsCalculating(true);
      const result = await fetchRouteDistanceKm(coords);
      if (seq !== requestSeqRef.current) return;
      const calc = calculateShippingCost(result.distanceKm);
      setRoute(result);
      setShipping(calc);
      setIsCalculating(false);
    }, 280);

    return () => window.clearTimeout(timer);
  }, [coords]);

  // 4. Emit combined AddressPicker state upstream
  useEffect(() => {
    onChangeRef.current({
      name,
      phone,
      address,
      landmark,
      coords,
      route,
      shipping,
      isCalculating,
    });
  }, [address, coords, isCalculating, landmark, name, phone, route, shipping]);

  const handleCoordsChange = useCallback((next: Coordinates) => {
    setGeoError(null);
    setCoords(next);
  }, []);

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoError(
        'Browser tidak mendukung GPS. Silakan klik atau geser pin pada peta secara manual.'
      );
      return;
    }

    setIsLocating(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next: Coordinates = {
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        };
        setCoords(next);
        setFlyTrigger((c) => c + 1);
        setIsLocating(false);
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError(
            'Izin lokasi ditolak. Aktifkan izin lokasi browser atau geser pin di peta secara manual.'
          );
        } else {
          setGeoError(
            'Lokasi GPS belum terdeteksi. Silakan klik atau geser pin di peta secara manual.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Data Penerima & Alamat (Auto-saved in localStorage) */}
      <section
        aria-labelledby="section-buyer-info"
        className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E5E7EB]">
          <div>
            <h2
              id="section-buyer-info"
              className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]"
            >
              {fulfillmentType === 'pickup'
                ? '1. Data Pemesan Pick-Up'
                : '1. Data Penerima & Alamat'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4B5563]">
              {fulfillmentType === 'pickup'
                ? 'Untuk konfirmasi saat kopi siap diambil di Gerbang Cluster.'
                : 'Isi sekali saja — data otomatis tersimpan di perangkatmu untuk pesanan berikutnya.'}
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#003D29] bg-[#E6F2EE] px-2.5 py-1 rounded-lg">
              <Save className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Tersimpan otomatis</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="receiver-name"
              className="block text-xs font-medium text-[#0A1410] mb-1.5"
            >
              Nama Penerima <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="receiver-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                hasUserEditedNameRef.current = true;
                setName(e.target.value);
                onClearError?.('name');
              }}
              placeholder="Nama lengkap penerima"
              maxLength={100}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29] transition-colors"
            />
            {errors.name && (
              <p role="alert" className="mt-1.5 text-xs text-[#B91C1C]">
                {errors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="receiver-whatsapp"
              className="block text-xs font-medium text-[#0A1410] mb-1.5"
            >
              Nomor WhatsApp <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="receiver-whatsapp"
              type="tel"
              inputMode="numeric"
              required
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                onClearError?.('phone');
              }}
              placeholder="08xxxxxxxxxx atau 628xxxxxxxxxx"
              maxLength={20}
              className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-sm font-mono tabular-nums text-[#0A1410] placeholder:font-sans placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29] transition-colors"
            />
            {errors.phone && (
              <p role="alert" className="mt-1.5 text-xs text-[#B91C1C]">
                {errors.phone}
              </p>
            )}
          </div>
        </div>

        {fulfillmentType === 'delivery' && (
          <>
            <div>
              <label
                htmlFor="receiver-address"
                className="block text-xs font-medium text-[#0A1410] mb-1.5"
              >
                Alamat Lengkap <span className="text-[#B91C1C]">*</span>
              </label>
              <textarea
                id="receiver-address"
                rows={2}
                required
                value={address}
                onChange={(e) => {
                  setAddress(e.target.value);
                  onClearError?.('address');
                }}
                placeholder="Nama jalan, perumahan, blok, RT/RW, dan nomor rumah"
                maxLength={240}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29] transition-colors resize-none"
              />
              {errors.address && (
                <p role="alert" className="mt-1.5 text-xs text-[#B91C1C]">
                  {errors.address}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="receiver-landmark"
                className="block text-xs font-medium text-[#0A1410] mb-1.5"
              >
                Patokan / Warna Pagar / Catatan Kurir{' '}
                <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="receiver-landmark"
                type="text"
                required
                value={landmark}
                onChange={(e) => {
                  setLandmark(e.target.value);
                  onClearError?.('landmark');
                }}
                placeholder="Contoh: Pagar hitam di sebelah masjid, titip satpam"
                maxLength={180}
                className="w-full h-11 px-3.5 rounded-xl bg-[#F5F7F6] border border-[#E5E7EB] text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29] transition-colors"
              />
              {errors.landmark && (
                <p role="alert" className="mt-1.5 text-xs text-[#B91C1C]">
                  {errors.landmark}
                </p>
              )}
            </div>
          </>
        )}
      </section>

      {/* Section 2: Pin Lokasi Interaktif Leaflet */}
      {fulfillmentType === 'delivery' && (
      <section
        aria-labelledby="section-delivery-map"
        className="bg-white border border-[#E5E7EB] rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB]">
          <div>
            <h2
              id="section-delivery-map"
              className="text-base font-semibold tracking-[-0.02em] text-[#0A1410]"
            >
              2. Titik Pin Pengantaran
            </h2>
            <p className="mt-0.5 text-xs text-[#4B5563]">
              Klik atau geser pin hijau tepat di depan rumahmu agar kurir tidak nyasar.
            </p>
          </div>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={isLocating}
            className="h-10 px-4 rounded-xl bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] transition-colors inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {isLocating ? (
              <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
            ) : (
              <LocateFixed className="w-4 h-4" strokeWidth={1.5} />
            )}
            <span>
              {isLocating ? 'Mendeteksi GPS...' : 'Gunakan Lokasi Saya Sekarang'}
            </span>
          </button>
        </div>

        <LocationPickerMap
          position={coords}
          flyTrigger={flyTrigger}
          onCenterChange={handleCoordsChange}
        />

        {geoError && (
          <div
            role="alert"
            className="bg-[#F5F7F6] border border-[#B91C1C]/35 rounded-xl p-3 flex items-start gap-2.5 text-xs text-[#B91C1C]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
            <span>{geoError}</span>
          </div>
        )}

        {/* Distance & Shipping Estimate Summary Card */}
        <div className="bg-[#F5F7F6] border border-[#E5E7EB] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#4B5563]">
              <Route className="w-4 h-4 text-[#003D29] shrink-0" strokeWidth={1.5} />
              <span>Jarak Rute dari Outlet Sukamulya</span>
            </div>
            <span className="font-mono tabular-nums text-xs font-semibold text-[#0A1410]">
              {isCalculating ? (
                <span className="inline-flex items-center gap-1.5 text-[#4B5563] font-sans font-normal">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.5} />
                  Menghitung...
                </span>
              ) : shipping ? (
                formatDistanceKm(shipping.distanceKm)
              ) : (
                '—'
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#E5E7EB]">
            <div className="flex items-center gap-2 text-xs text-[#4B5563]">
              <MapPin className="w-4 h-4 text-[#003D29] shrink-0" strokeWidth={1.5} />
              <span>
                {shipping?.inRange
                  ? shipping.zoneLabel
                  : 'Estimasi Ongkos Kirim'}
              </span>
            </div>
            <span
              className={`font-mono tabular-nums text-sm font-semibold ${
                shipping && !shipping.inRange ? 'text-[#B91C1C]' : 'text-[#003D29]'
              }`}
            >
              {isCalculating
                ? '...'
                : shipping
                  ? shipping.inRange
                    ? formatRupiah(shipping.shippingFee)
                    : 'Di Luar Jangkauan'
                  : '—'}
            </span>
          </div>

          {!isCalculating && shipping && !shipping.inRange && (
            <div
              role="alert"
              className="pt-2.5 border-t border-[#E5E7EB] flex items-start gap-2 text-xs text-[#B91C1C]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.5} />
              <span>{shipping.outOfRangeMessage}</span>
            </div>
          )}

          {!isCalculating && shipping?.inRange && (
            <div className="pt-2 border-t border-[#E5E7EB] flex items-center justify-between text-[11px] text-[#4B5563]">
              <span className="inline-flex items-center gap-1.5 text-[#003D29] font-medium">
                <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>
                  Pin siap ({coords.lat.toFixed(5)}, {coords.lng.toFixed(5)})
                </span>
              </span>
              <span>
                {route?.source === 'mapbox'
                  ? 'Rute jalan Mapbox'
                  : route?.source === 'osrm'
                    ? 'Rute jalan OSRM'
                    : 'Estimasi jalan'}
              </span>
            </div>
          )}
        </div>
      </section>
      )}
    </div>
  );
}
