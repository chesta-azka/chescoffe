'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  Home,
  LocateFixed,
  Loader2,
  MapPin,
  Navigation,
  Route,
  Save,
  Search,
  X,
} from 'lucide-react';
import {
  calculateShippingCost,
  fetchRouteDistanceKm,
  formatDistanceKm,
  isValidCoordinate,
  OUTLET_LAT,
  OUTLET_LNG,
  type Coordinates,
  type RouteDistanceResult,
  type ShippingCalculation,
} from '@/lib/shipping';
import {
  buildGeocodeQueryFromAdminArea,
  EMPTY_ADDRESS_DETAIL,
  formatFullIndonesianAddress,
  mergeAdminAreaPreservingHouseDetails,
  sanitizeRtRw,
  type AddressAdminArea,
  type AddressDetail,
  type GeocodeSearchSuggestion,
} from '@/lib/address';
import { formatRupiah } from '@/lib/cart-utils';
import {
  loadGuestProfileFromStorage,
  saveGuestProfileToStorage,
  type GuestProfile,
} from '@/lib/guest-profile';
import { useUI } from '@/context/UIContext';

const LocationPickerMap = dynamic(
  () => import('@/components/LocationPickerMap'),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[270px] lg:h-[320px] rounded-[20px] border border-black/5 bg-[#EEF2EF] flex flex-col items-center justify-center gap-2 text-xs text-[#4B5563]">
        <Loader2
          className="w-4 h-4 animate-spin text-[#003D29]"
          strokeWidth={1.75}
        />
        <span>Memuat peta interaktif Mapbox...</span>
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
  addressDetail: AddressDetail;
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
  defaultAddressDetail?: AddressDetail;
  defaultCoords?: Coordinates | null;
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
  defaultAddressDetail,
  defaultCoords,
  errors = {},
  onClearError,
  onChange,
}: AddressPickerProps) {
  const { showToast } = useUI();

  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState('');
  const [addressDetail, setAddressDetail] = useState<AddressDetail>({
    ...EMPTY_ADDRESS_DETAIL,
  });
  const [fallbackAddress, setFallbackAddress] = useState('');
  const [coords, setCoords] = useState<Coordinates>(INITIAL_DELIVERY_COORDS);
  const [flyTrigger, setFlyTrigger] = useState(0);

  const [isHydratedFromStorage, setIsHydratedFromStorage] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isReversing, setIsReversing] = useState(false);
  const [isMatchingPin, setIsMatchingPin] = useState(false);
  const [manualAdminEdited, setManualAdminEdited] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  // Mapbox Forward Geocoding autocomplete search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GeocodeSearchSuggestion[]>(
    []
  );
  const [isSearching, setIsSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // Distance & shipping calculation
  const [isCalculating, setIsCalculating] = useState(true);
  const [route, setRoute] = useState<RouteDistanceResult | null>(null);
  const [shipping, setShipping] = useState<ShippingCalculation | null>(null);

  const hasUserEditedNameRef = useRef(false);
  const skipNextReverseRef = useRef(true);
  const requestSeqRef = useRef(0);
  const reverseSeqRef = useRef(0);
  const searchSeqRef = useRef(0);
  const onChangeRef = useRef(onChange);

  const formattedAddress =
    formatFullIndonesianAddress(addressDetail) || fallbackAddress.trim();

  const savedNotice =
    isHydratedFromStorage &&
    Boolean(
      name.trim() ||
        phone.trim() ||
        formattedAddress.trim() ||
        addressDetail.landmark.trim()
    );

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // 1. Hydrate from localStorage (`chescoffe_guest_profile`) after mount
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const saved = loadGuestProfileFromStorage();
      if (saved) {
        if (saved.name) {
          setName(saved.name);
          hasUserEditedNameRef.current = true;
        }
        if (saved.phone) setPhone(saved.phone);
        if (saved.address) setFallbackAddress(saved.address);
        if (saved.addressDetail) {
          setAddressDetail({
            ...saved.addressDetail,
            landmark: saved.addressDetail.landmark || saved.landmark || '',
          });
        } else if (saved.address || saved.landmark) {
          setAddressDetail({
            ...EMPTY_ADDRESS_DETAIL,
            street: saved.address || '',
            landmark: saved.landmark || '',
          });
        }
        if (
          typeof saved.lat === 'number' &&
          typeof saved.lng === 'number' &&
          isValidCoordinate(saved.lat, saved.lng)
        ) {
          skipNextReverseRef.current = true;
          setCoords({ lat: saved.lat, lng: saved.lng });
          setFlyTrigger((c) => c + 1);
        }
      }
      setIsHydratedFromStorage(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Fill logged-in profile details only if field is currently empty
  useEffect(() => {
    if (!isHydratedFromStorage) return;
    const timer = window.setTimeout(() => {
      if (!hasUserEditedNameRef.current && !name.trim() && defaultName.trim()) {
        setName(defaultName.trim());
      }
      if (!phone.trim() && defaultPhone.trim()) {
        setPhone(defaultPhone.trim());
      }
      if (
        !formattedAddress &&
        (defaultAddressDetail || defaultAddress.trim())
      ) {
        if (defaultAddressDetail) {
          setAddressDetail((prev) => ({
            ...defaultAddressDetail,
            rt: prev.rt || defaultAddressDetail.rt,
            rw: prev.rw || defaultAddressDetail.rw,
            blockNumber: prev.blockNumber || defaultAddressDetail.blockNumber,
            landmark:
              prev.landmark ||
              defaultAddressDetail.landmark ||
              defaultLandmark.trim(),
          }));
        } else if (defaultAddress.trim()) {
          setFallbackAddress(defaultAddress.trim());
          setAddressDetail((prev) => ({
            ...prev,
            street: prev.street || defaultAddress.trim(),
            landmark: prev.landmark || defaultLandmark.trim(),
          }));
        }
      } else if (!addressDetail.landmark.trim() && defaultLandmark.trim()) {
        setAddressDetail((prev) => ({
          ...prev,
          landmark: defaultLandmark.trim(),
        }));
      }
      if (
        defaultCoords &&
        isValidCoordinate(defaultCoords.lat, defaultCoords.lng) &&
        coords.lat === INITIAL_DELIVERY_COORDS.lat &&
        coords.lng === INITIAL_DELIVERY_COORDS.lng
      ) {
        skipNextReverseRef.current = true;
        setCoords(defaultCoords);
        setFlyTrigger((c) => c + 1);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    addressDetail.landmark,
    coords.lat,
    coords.lng,
    defaultAddress,
    defaultAddressDetail,
    defaultCoords,
    defaultLandmark,
    defaultName,
    defaultPhone,
    formattedAddress,
    isHydratedFromStorage,
    name,
    phone,
  ]);

  // 2. Auto-save every change to localStorage (`chescoffe_guest_profile`)
  useEffect(() => {
    if (!isHydratedFromStorage) return;
    const profile: GuestProfile = {
      name,
      phone,
      address: formattedAddress,
      landmark: addressDetail.landmark,
      addressDetail,
      lat: coords.lat,
      lng: coords.lng,
    };
    saveGuestProfileToStorage(profile);
  }, [
    addressDetail,
    coords.lat,
    coords.lng,
    formattedAddress,
    isHydratedFromStorage,
    name,
    phone,
  ]);

  // 3. Recompute real road distance & 3-zone shipping fee whenever pin moves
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

  // 4. Reverse Geocoding (400ms debounce) -> updates Bagian A ONLY, NEVER touches Bagian B!
  useEffect(() => {
    if (fulfillmentType !== 'delivery') return;
    if (skipNextReverseRef.current) {
      skipNextReverseRef.current = false;
      return;
    }

    const seq = ++reverseSeqRef.current;
    const timer = window.setTimeout(async () => {
      setIsReversing(true);
      try {
        const res = await fetch(
          `/api/geocode/reverse?lat=${coords.lat.toFixed(6)}&lng=${coords.lng.toFixed(6)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || seq !== reverseSeqRef.current) return;
        const data = (await res.json()) as {
          source?: string;
          adminArea?: Partial<AddressAdminArea>;
        };
        if (seq !== reverseSeqRef.current) return;

        if (
          data.source === 'mapbox' &&
          data.adminArea &&
          Object.values(data.adminArea).some((v) => Boolean(v && v.trim()))
        ) {
          setAddressDetail((prev) =>
            mergeAdminAreaPreservingHouseDetails(prev, data.adminArea!)
          );
          setManualAdminEdited(false);
          onClearError?.('address');
        }
      } catch {
        // Silent graceful fallback
      } finally {
        if (seq === reverseSeqRef.current) {
          setIsReversing(false);
        }
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [coords.lat, coords.lng, fulfillmentType, onClearError]);

  // 5. Autocomplete Search (350ms debounce) via /api/geocode/search
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      return;
    }

    const seq = ++searchSeqRef.current;
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/geocode/search?q=${encodeURIComponent(q)}`,
          { cache: 'no-store' }
        );
        if (!res.ok || seq !== searchSeqRef.current) return;
        const data = (await res.json()) as {
          suggestions?: GeocodeSearchSuggestion[];
        };
        if (seq !== searchSeqRef.current) return;
        setSearchResults(Array.isArray(data.suggestions) ? data.suggestions : []);
        setSearchOpen(true);
      } catch {
        if (seq === searchSeqRef.current) setSearchResults([]);
      } finally {
        if (seq === searchSeqRef.current) setIsSearching(false);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  // 6. Emit combined AddressPicker state upstream
  useEffect(() => {
    onChangeRef.current({
      name,
      phone,
      address: formattedAddress,
      landmark: addressDetail.landmark,
      addressDetail,
      coords,
      route,
      shipping,
      isCalculating,
    });
  }, [
    addressDetail,
    coords,
    formattedAddress,
    isCalculating,
    name,
    phone,
    route,
    shipping,
  ]);

  const handleCoordsChange = useCallback((next: Coordinates) => {
    setGeoError(null);
    skipNextReverseRef.current = false;
    setCoords(next);
  }, []);

  const handleSelectSuggestion = (item: GeocodeSearchSuggestion) => {
    setGeoError(null);
    skipNextReverseRef.current = true;
    setCoords({
      lat: Number(item.lat.toFixed(6)),
      lng: Number(item.lng.toFixed(6)),
    });
    setFlyTrigger((c) => c + 1);
    setAddressDetail((prev) =>
      mergeAdminAreaPreservingHouseDetails(prev, {
        ...item.adminArea,
        street: item.adminArea.street || item.label,
      })
    );
    setManualAdminEdited(false);
    setSearchQuery(item.label);
    setSearchOpen(false);
    onClearError?.('address');
    showToast('Titik peta & wilayah disinkronkan', 'success', 2200);
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const msg =
        'Browser tidak mendukung GPS. Geser pin pada peta secara manual.';
      setGeoError(msg);
      showToast(msg, 'error');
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
        skipNextReverseRef.current = false;
        setCoords(next);
        setFlyTrigger((c) => c + 1);
        setIsLocating(false);
        showToast('Lokasi GPS ditemukan, menyinkronkan wilayah...', 'success', 2400);
      },
      (err) => {
        setIsLocating(false);
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Izin lokasi ditolak. Aktifkan izin GPS browser atau geser pin di peta secara manual.'
            : 'Lokasi GPS belum terdeteksi. Silakan cari alamat atau geser pin pada peta.';
        setGeoError(msg);
        showToast(msg, 'error', 3400);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const handleSnapPinToEditedAddress = async () => {
    const query = buildGeocodeQueryFromAdminArea(addressDetail);
    if (query.length < 3) {
      showToast('Isi nama jalan/cluster atau kecamatan terlebih dahulu.', 'error');
      return;
    }
    setIsMatchingPin(true);
    try {
      const res = await fetch(
        `/api/geocode/search?q=${encodeURIComponent(query)}`,
        { cache: 'no-store' }
      );
      const data = (await res.json()) as {
        suggestions?: GeocodeSearchSuggestion[];
      };
      const best = data.suggestions?.[0];
      if (!best) {
        showToast(
          'Alamat belum ditemukan di peta. Geser pin secara manual agar akurat.',
          'info'
        );
        return;
      }
      skipNextReverseRef.current = true;
      setCoords({
        lat: Number(best.lat.toFixed(6)),
        lng: Number(best.lng.toFixed(6)),
      });
      setFlyTrigger((c) => c + 1);
      setManualAdminEdited(false);
      showToast('Pin peta disesuaikan ke alamat wilayahmu', 'success', 2400);
    } catch {
      showToast('Gagal menyesuaikan pin peta saat ini.', 'error');
    } finally {
      setIsMatchingPin(false);
    }
  };

  const updateAdminField = (field: keyof AddressAdminArea, value: string) => {
    setManualAdminEdited(true);
    setAddressDetail((prev) => ({ ...prev, [field]: value }));
    onClearError?.('address');
  };

  const updateHouseField = (
    field: 'rt' | 'rw' | 'blockNumber' | 'landmark',
    value: string
  ) => {
    const nextVal =
      field === 'rt' || field === 'rw' ? sanitizeRtRw(value) : value;
    setAddressDetail((prev) => ({ ...prev, [field]: nextVal }));
    if (field === 'landmark') {
      onClearError?.('landmark');
    } else {
      onClearError?.('address');
    }
  };

  return (
    <div className="space-y-5">
      {/* Section 1: Data Penerima */}
      <section
        aria-labelledby="section-buyer-info"
        className="glass-card-list p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-black/5">
          <div>
            <h2
              id="section-buyer-info"
              className="text-base font-bold tracking-tight text-[#0A1410]"
            >
              {fulfillmentType === 'pickup'
                ? '1. Data Pemesan Pick-Up'
                : '1. Data Penerima'}
            </h2>
            <p className="mt-0.5 text-xs text-[#4B5563]">
              {fulfillmentType === 'pickup'
                ? 'Untuk konfirmasi saat kopi siap diambil di Gerbang Cluster.'
                : 'Isi sekali saja — otomatis tersimpan di perangkatmu untuk pesanan berikutnya.'}
            </p>
          </div>
          {savedNotice && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#003D29] bg-[#E6F2EE] px-2.5 py-1 rounded-full">
              <Save className="w-3 h-3" strokeWidth={1.75} />
              <span>Tersimpan</span>
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label
              htmlFor="receiver-name"
              className="block text-xs font-semibold text-[#0A1410] mb-1.5"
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
              className="w-full h-11 px-3.5 rounded-2xl bg-[#F5F7F6] border border-black/8 text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29] transition-colors"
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
              className="block text-xs font-semibold text-[#0A1410] mb-1.5"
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
              className="w-full h-11 px-3.5 rounded-2xl bg-[#F5F7F6] border border-black/8 text-sm font-mono tabular-nums text-[#0A1410] placeholder:font-sans placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29] transition-colors"
            />
            {errors.phone && (
              <p role="alert" className="mt-1.5 text-xs text-[#B91C1C]">
                {errors.phone}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Peta Mapbox + Auto-GPS + Search + Bagian A & B Alamat Indonesia */}
      {fulfillmentType === 'delivery' && (
        <section
          aria-labelledby="section-delivery-map"
          className="glass-card-list p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-black/5">
            <div>
              <h2
                id="section-delivery-map"
                className="text-base font-bold tracking-tight text-[#0A1410]"
              >
                2. Pin Lokasi &amp; Alamat Lengkap
              </h2>
              <p className="mt-0.5 text-xs text-[#4B5563]">
                Cari lokasi, pakai GPS, atau geser pin hijau untuk isi wilayah otomatis.
              </p>
            </div>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={isLocating}
              data-testid="auto-gps-button"
              className="h-10 px-4 rounded-full bg-[#003D29] text-white text-xs font-semibold hover:bg-[#002B1D] active:scale-[0.97] transition-all inline-flex items-center justify-center gap-2 shrink-0 disabled:opacity-60 cursor-pointer shadow-[0_6px_18px_rgba(0,61,41,0.22)]"
            >
              {isLocating ? (
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <LocateFixed className="w-4 h-4" strokeWidth={1.75} />
              )}
              <span>{isLocating ? 'Mendeteksi GPS...' : 'Lokasi Saya'}</span>
            </button>
          </div>

          {/* Mapbox Autocomplete Search Input */}
          <div className="relative">
            <div className="relative flex items-center">
              <Search
                className="w-4 h-4 text-[#4B5563] absolute left-3.5 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const nextVal = e.target.value;
                  setSearchQuery(nextVal);
                  setSearchOpen(true);
                  if (nextVal.trim().length < 2) {
                    setSearchResults([]);
                    setIsSearching(false);
                  }
                }}
                onFocus={() => {
                  if (searchResults.length > 0) setSearchOpen(true);
                }}
                placeholder="Cari cluster, nama jalan, atau perumahan..."
                aria-label="Cari cluster atau alamat di peta"
                data-testid="address-search-input"
                className="w-full h-11 pl-10 pr-9 rounded-full glass-light text-xs sm:text-sm text-[#0A1410] placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#003D29]/25"
              />
              {isSearching ? (
                <Loader2
                  className="w-4 h-4 animate-spin text-[#003D29] absolute right-3.5"
                  strokeWidth={1.75}
                />
              ) : searchQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                    setSearchOpen(false);
                  }}
                  aria-label="Bersihkan pencarian lokasi"
                  className="w-6 h-6 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center absolute right-2.5 text-[#4B5563] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              ) : null}
            </div>

            {searchOpen && searchResults.length > 0 && (
              <ul
                role="listbox"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-[20px] bg-white/95 backdrop-blur-xl border border-black/10 shadow-[0_14px_34px_rgba(0,61,41,0.14)] overflow-hidden divide-y divide-black/5"
              >
                {searchResults.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => handleSelectSuggestion(item)}
                      className="w-full px-4 py-3 text-left hover:bg-[#E6F2EE]/70 transition-colors flex items-start gap-2.5 cursor-pointer"
                    >
                      <MapPin
                        className="w-4 h-4 text-[#003D29] shrink-0 mt-0.5"
                        strokeWidth={1.75}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#0A1410] truncate">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-[#4B5563] line-clamp-1">
                          {item.placeName}
                        </p>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Interactive Draggable Pin Mapbox / Leaflet Map */}
          <LocationPickerMap
            position={coords}
            flyTrigger={flyTrigger}
            onCenterChange={handleCoordsChange}
          />

          {geoError && (
            <div
              role="alert"
              className="bg-[#FEF2F2] border border-[#B91C1C]/25 rounded-2xl p-3 flex items-start gap-2.5 text-xs text-[#B91C1C]"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                strokeWidth={1.75}
              />
              <span>{geoError}</span>
            </div>
          )}

          {/* Distance & 3-Zone Shipping Summary */}
          <div className="bg-[#F5F7F6] border border-black/5 rounded-2xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-[#4B5563]">
                <Route
                  className="w-4 h-4 text-[#003D29] shrink-0"
                  strokeWidth={1.75}
                />
                <span>Jarak Rute Jalan Asli</span>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-[#0A1410]">
                {isCalculating ? (
                  <span className="inline-flex items-center gap-1.5 text-[#4B5563] font-sans font-normal">
                    <Loader2
                      className="w-3.5 h-3.5 animate-spin"
                      strokeWidth={1.75}
                    />
                    Menghitung...
                  </span>
                ) : shipping ? (
                  formatDistanceKm(shipping.distanceKm)
                ) : (
                  '—'
                )}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-black/5">
              <div className="flex items-center gap-2 text-xs text-[#4B5563]">
                <MapPin
                  className="w-4 h-4 text-[#003D29] shrink-0"
                  strokeWidth={1.75}
                />
                <span>
                  {shipping?.inRange
                    ? shipping.zoneLabel
                    : 'Estimasi Ongkos Kirim'}
                </span>
              </div>
              <span
                className={`font-mono tabular-nums text-sm font-bold ${
                  shipping && !shipping.inRange
                    ? 'text-[#B91C1C]'
                    : 'text-[#003D29]'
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
                className="pt-2 border-t border-black/5 flex items-start gap-2 text-xs text-[#B91C1C]"
              >
                <AlertCircle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <span>{shipping.outOfRangeMessage}</span>
              </div>
            )}

            {!isCalculating && shipping?.inRange && (
              <div className="pt-2 border-t border-black/5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4B5563]">
                <span className="inline-flex items-center gap-1.5 text-[#003D29] font-medium tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>
                    Pin aktif ({coords.lat.toFixed(5)}, {coords.lng.toFixed(5)})
                  </span>
                </span>
                <span>
                  {route?.source === 'mapbox'
                    ? 'Mapbox Driving Route'
                    : route?.source === 'osrm'
                      ? 'Rute Jalan OSRM'
                      : 'Estimasi Jalan'}
                </span>
              </div>
            )}
          </div>

          {/* BAGIAN A — Wilayah Administratif (Auto-filled from Mapbox, manually editable) */}
          <div className="pt-2 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center">
                  <Compass className="w-3.5 h-3.5" strokeWidth={1.75} />
                </span>
                <p className="text-xs font-bold text-[#0A1410]">
                  Bagian A · Wilayah Administratif
                </p>
                {isReversing && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-[#003D29]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Mengisi otomatis...
                  </span>
                )}
              </div>

              {manualAdminEdited && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-medium text-[#003D29] bg-[#E6F2EE] px-2 py-0.5 rounded-full">
                    Koordinat peta tetap tersinkron
                  </span>
                  <button
                    type="button"
                    onClick={handleSnapPinToEditedAddress}
                    disabled={isMatchingPin}
                    className="h-7 px-2.5 rounded-full bg-white border border-[#003D29]/25 text-[11px] font-semibold text-[#003D29] hover:bg-[#E6F2EE] transition-colors inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    {isMatchingPin ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Navigation className="w-3 h-3" strokeWidth={1.75} />
                    )}
                    <span>Sesuaikan Pin ke Alamat</span>
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="addr-province"
                  className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                >
                  Provinsi
                </label>
                <input
                  id="addr-province"
                  type="text"
                  value={addressDetail.province}
                  onChange={(e) => updateAdminField('province', e.target.value)}
                  placeholder="Contoh: Banten"
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-black/8 text-xs sm:text-sm text-[#0A1410] focus:bg-white focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="addr-city"
                  className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                >
                  Kota / Kabupaten
                </label>
                <input
                  id="addr-city"
                  type="text"
                  value={addressDetail.city}
                  onChange={(e) => updateAdminField('city', e.target.value)}
                  placeholder="Contoh: Kabupaten Tangerang"
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-black/8 text-xs sm:text-sm text-[#0A1410] focus:bg-white focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="addr-district"
                  className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                >
                  Kecamatan
                </label>
                <input
                  id="addr-district"
                  type="text"
                  value={addressDetail.district}
                  onChange={(e) => updateAdminField('district', e.target.value)}
                  placeholder="Contoh: Cisauk"
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-black/8 text-xs sm:text-sm text-[#0A1410] focus:bg-white focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="addr-subdistrict"
                  className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                >
                  Kelurahan / Desa
                </label>
                <input
                  id="addr-subdistrict"
                  type="text"
                  value={addressDetail.subdistrict}
                  onChange={(e) =>
                    updateAdminField('subdistrict', e.target.value)
                  }
                  placeholder="Contoh: Suradita"
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-black/8 text-xs sm:text-sm text-[#0A1410] focus:bg-white focus:outline-none focus:border-[#003D29]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="addr-street"
                className="block text-[11px] font-semibold text-[#0A1410] mb-1"
              >
                Nama Jalan / Nama Cluster / Perumahan{' '}
                <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="addr-street"
                type="text"
                required
                value={addressDetail.street}
                onChange={(e) => updateAdminField('street', e.target.value)}
                placeholder="Contoh: Cluster Serpong Garden 2 / Jl. Cisauk Raya"
                maxLength={140}
                className="w-full h-11 px-3.5 rounded-2xl bg-[#F5F7F6] border border-black/8 text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29]"
              />
              {errors.address && (
                <p role="alert" className="mt-1.5 text-xs text-[#B91C1C]">
                  {errors.address}
                </p>
              )}
            </div>
          </div>

          {/* BAGIAN B — Detail Rumah (Manual input, NEVER overwritten by map pin) */}
          <div className="pt-3 border-t border-black/5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-full bg-[#E6F2EE] text-[#003D29] flex items-center justify-center">
                  <Home className="w-3.5 h-3.5" strokeWidth={1.75} />
                </span>
                <p className="text-xs font-bold text-[#0A1410]">
                  Bagian B · Detail Rumah
                </p>
              </div>
              <span className="text-[10px] text-[#4B5563]">
                Tetap aman saat pin digeser
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="addr-rt"
                  className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                >
                  RT
                </label>
                <input
                  id="addr-rt"
                  type="text"
                  inputMode="numeric"
                  value={addressDetail.rt}
                  onChange={(e) => updateHouseField('rt', e.target.value)}
                  placeholder="002"
                  maxLength={4}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-black/8 text-sm font-mono tabular-nums text-[#0A1410] focus:bg-white focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div>
                <label
                  htmlFor="addr-rw"
                  className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                >
                  RW
                </label>
                <input
                  id="addr-rw"
                  type="text"
                  inputMode="numeric"
                  value={addressDetail.rw}
                  onChange={(e) => updateHouseField('rw', e.target.value)}
                  placeholder="005"
                  maxLength={4}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-black/8 text-sm font-mono tabular-nums text-[#0A1410] focus:bg-white focus:outline-none focus:border-[#003D29]"
                />
              </div>

              <div className="col-span-2">
                <label
                  htmlFor="addr-block"
                  className="block text-[11px] font-semibold text-[#0A1410] mb-1"
                >
                  Blok &amp; Nomor Rumah
                </label>
                <input
                  id="addr-block"
                  type="text"
                  value={addressDetail.blockNumber}
                  onChange={(e) =>
                    updateHouseField('blockNumber', e.target.value)
                  }
                  placeholder="Contoh: Blok B2 No. 14"
                  maxLength={80}
                  className="w-full h-10 px-3 rounded-xl bg-[#F5F7F6] border border-black/8 text-sm text-[#0A1410] focus:bg-white focus:outline-none focus:border-[#003D29]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="receiver-landmark"
                className="block text-[11px] font-semibold text-[#0A1410] mb-1"
              >
                Patokan / Warna Pagar / Catatan Kurir{' '}
                <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="receiver-landmark"
                type="text"
                required
                value={addressDetail.landmark}
                onChange={(e) => updateHouseField('landmark', e.target.value)}
                placeholder="Contoh: Pagar hitam, dekat pos satpam"
                maxLength={180}
                className="w-full h-11 px-3.5 rounded-2xl bg-[#F5F7F6] border border-black/8 text-sm text-[#0A1410] placeholder:text-[#9CA3AF] focus:bg-white focus:outline-none focus:border-[#003D29]"
              />
              {errors.landmark && (
                <p role="alert" className="mt-1.5 text-xs text-[#B91C1C]">
                  {errors.landmark}
                </p>
              )}
            </div>

            {formattedAddress && (
              <div className="rounded-xl bg-[#E6F2EE]/60 border border-[#003D29]/15 px-3.5 py-2.5 text-[11px] text-[#002B1D]">
                <span className="font-semibold text-[#003D29]">
                  Ringkasan Alamat Kurir:{' '}
                </span>
                <span>{formattedAddress}</span>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
