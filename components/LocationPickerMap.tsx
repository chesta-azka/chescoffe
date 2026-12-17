'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'mapbox-gl/dist/mapbox-gl.css';
import {
  Circle,
  MapContainer,
  Marker,
  TileLayer,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import { OUTLET_LAT, OUTLET_LNG, type Coordinates } from '@/lib/shipping';

interface LocationPickerMapProps {
  position: Coordinates;
  flyTrigger: number;
  onCenterChange: (coords: Coordinates) => void;
  onDragStart?: () => void;
}

function createOutletPinElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '28px';
  el.style.height = '28px';
  el.style.borderRadius = '9999px';
  el.style.background = '#0A1410';
  el.style.border = '2px solid #FFFFFF';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.boxShadow = '0 2px 8px rgba(17,24,39,0.25)';
  el.innerHTML =
    '<div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div>';
  return el;
}

function createDeliveryPinElement(): HTMLDivElement {
  const el = document.createElement('div');
  el.style.display = 'flex';
  el.style.flexDirection = 'column';
  el.style.alignItems = 'center';
  el.style.cursor = 'grab';
  el.innerHTML =
    '<div style="width:36px;height:36px;border-radius:9999px;background:#003D29;border:3px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(0,61,41,0.35);"><div style="width:10px;height:10px;border-radius:9999px;background:#FFFFFF;"></div></div><div style="width:3px;height:8px;background:#003D29;border-radius:0 0 4px 4px;margin-top:-2px;"></div>';
  return el;
}

function MapboxLocationPicker({
  token,
  position,
  flyTrigger,
  onCenterChange,
  onDragStart,
  onFallback,
}: LocationPickerMapProps & {
  token: string;
  onFallback: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('mapbox-gl').Map | null>(null);
  const markerRef = useRef<import('mapbox-gl').Marker | null>(null);
  const onCenterChangeRef = useRef(onCenterChange);
  const onDragStartRef = useRef(onDragStart);
  const onFallbackRef = useRef(onFallback);

  useEffect(() => {
    onCenterChangeRef.current = onCenterChange;
    onDragStartRef.current = onDragStart;
    onFallbackRef.current = onFallback;
  }, [onCenterChange, onDragStart, onFallback]);

  useEffect(() => {
    let cancelled = false;

    const initMapbox = async () => {
      try {
        const mapboxglModule = await import('mapbox-gl');
        const mapboxgl = mapboxglModule.default;
        if (cancelled || !containerRef.current) return;

        mapboxgl.accessToken = token;

        const map = new mapboxgl.Map({
          container: containerRef.current,
          style: 'mapbox://styles/mapbox/light-v11',
          center: [position.lng, position.lat],
          zoom: 15,
          attributionControl: false,
        });

        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-left');

        map.on('error', () => {
          if (!cancelled && !mapRef.current) {
            onFallbackRef.current();
          }
        });

        // Outlet marker
        new mapboxgl.Marker({ element: createOutletPinElement(), anchor: 'center' })
          .setLngLat([OUTLET_LNG, OUTLET_LAT])
          .addTo(map);

        // Draggable delivery marker
        const deliveryMarker = new mapboxgl.Marker({
          element: createDeliveryPinElement(),
          draggable: true,
          anchor: 'bottom',
        })
          .setLngLat([position.lng, position.lat])
          .addTo(map);

        deliveryMarker.on('dragstart', () => {
          onDragStartRef.current?.();
        });

        deliveryMarker.on('dragend', () => {
          const next = deliveryMarker.getLngLat();
          onCenterChangeRef.current({
            lat: Math.round(next.lat * 1_000_000) / 1_000_000,
            lng: Math.round(next.lng * 1_000_000) / 1_000_000,
          });
        });

        map.on('click', (e) => {
          const nextLat = Math.round(e.lngLat.lat * 1_000_000) / 1_000_000;
          const nextLng = Math.round(e.lngLat.lng * 1_000_000) / 1_000_000;
          deliveryMarker.setLngLat([nextLng, nextLat]);
          map.easeTo({ center: [nextLng, nextLat], duration: 300 });
          onCenterChangeRef.current({ lat: nextLat, lng: nextLng });
        });

        mapRef.current = map;
        markerRef.current = deliveryMarker;
      } catch {
        if (!cancelled) {
          onFallbackRef.current();
        }
      }
    };

    void initMapbox();

    return () => {
      cancelled = true;
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Mount Mapbox instance once per token
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.setLngLat([position.lng, position.lat]);
    }
  }, [position.lat, position.lng]);

  useEffect(() => {
    if (flyTrigger === 0 || !mapRef.current) return;
    mapRef.current.flyTo({
      center: [position.lng, position.lat],
      zoom: Math.max(mapRef.current.getZoom(), 16),
      duration: 500,
    });
  }, [flyTrigger, position.lat, position.lng]);

  return (
    <div className="chescoffe-map isolate relative z-0 w-full h-[270px] lg:h-[340px] rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F5F7F6]">
      <div ref={containerRef} className="w-full h-full" />

      <div className="pointer-events-none absolute top-2.5 right-2.5 z-10 bg-white/90 backdrop-blur-md border border-[#E5E7EB] rounded-xl px-2.5 py-1.5 flex items-center gap-2 text-[11px] text-[#4B5563] shadow-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#0A1410] inline-block shrink-0" />
          <span>Outlet</span>
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5 text-[#003D29] font-medium">
          <span className="w-2 h-2 rounded-full bg-[#003D29] inline-block shrink-0" />
          <span>Klik / geser pin</span>
        </span>
      </div>
    </div>
  );
}

function MapInteractionController({
  position,
  flyTrigger,
  onCenterChange,
  onDragStart,
}: LocationPickerMapProps) {
  const map = useMap();

  useEffect(() => {
    if (flyTrigger === 0) return;
    map.flyTo([position.lat, position.lng], Math.max(map.getZoom(), 16), {
      duration: 0.45,
    });
  }, [flyTrigger, map, position.lat, position.lng]);

  useMapEvents({
    dragstart: () => {
      onDragStart?.();
    },
    click: (e) => {
      const nextLat = Math.round(e.latlng.lat * 1000000) / 1000000;
      const nextLng = Math.round(e.latlng.lng * 1000000) / 1000000;
      map.panTo([nextLat, nextLng], { animate: true, duration: 0.25 });
      onCenterChange({ lat: nextLat, lng: nextLng });
    },
  });

  return null;
}

function LeafletLocationPicker({
  position,
  flyTrigger,
  onCenterChange,
  onDragStart,
}: LocationPickerMapProps) {
  const markerRef = useRef<L.Marker | null>(null);

  const outletIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-outlet-marker',
        html: '<div style="width:28px;height:28px;border-radius:9999px;background:#0A1410;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(17,24,39,0.25);"><div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    []
  );

  const deliveryPinIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-delivery-pin',
        html: '<div style="display:flex;flex-direction:column;align-items:center;"><div style="width:36px;height:36px;border-radius:9999px;background:#003D29;border:3px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,61,41,0.35);"><div style="width:10px;height:10px;border-radius:9999px;background:#FFFFFF;"></div></div><div style="width:3px;height:8px;background:#003D29;border-radius:0 0 4px 4px;margin-top:-2px;"></div></div>',
        iconSize: [36, 44],
        iconAnchor: [18, 42],
      }),
    []
  );

  const markerEventHandlers = useMemo(
    () => ({
      dragstart: () => {
        onDragStart?.();
      },
      dragend: () => {
        const marker = markerRef.current;
        if (!marker) return;
        const next = marker.getLatLng();
        onCenterChange({
          lat: Math.round(next.lat * 1000000) / 1000000,
          lng: Math.round(next.lng * 1000000) / 1000000,
        });
      },
    }),
    [onCenterChange, onDragStart]
  );

  return (
    <div className="chescoffe-map isolate relative z-0 w-full h-[270px] lg:h-[340px] rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F5F7F6]">
      <MapContainer
        center={[position.lat, position.lng]}
        zoom={15}
        scrollWheelZoom={true}
        zoomControl={true}
        className="w-full h-full z-0"
      >
        <TileLayer
          attribution="&copy; OpenStreetMap"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <Circle
          center={[OUTLET_LAT, OUTLET_LNG]}
          radius={1000}
          pathOptions={{
            color: '#003D29',
            weight: 1.25,
            opacity: 0.35,
            fillColor: '#003D29',
            fillOpacity: 0.06,
            dashArray: '4 4',
          }}
        />

        <Marker
          position={[OUTLET_LAT, OUTLET_LNG]}
          icon={outletIcon}
          interactive={false}
        />

        <Marker
          ref={markerRef}
          position={[position.lat, position.lng]}
          icon={deliveryPinIcon}
          draggable={true}
          eventHandlers={markerEventHandlers}
        />

        <MapInteractionController
          position={position}
          flyTrigger={flyTrigger}
          onCenterChange={onCenterChange}
          onDragStart={onDragStart}
        />
      </MapContainer>

      <div className="pointer-events-none absolute top-2.5 right-2.5 z-[400] bg-white/95 border border-[#E5E7EB] rounded-xl px-2.5 py-1.5 flex items-center gap-2 text-[11px] text-[#4B5563] shadow-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#0A1410] inline-block shrink-0" />
          <span>Outlet</span>
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5 text-[#003D29] font-medium">
          <span className="w-2 h-2 rounded-full bg-[#003D29] inline-block shrink-0" />
          <span>Klik / geser pin</span>
        </span>
      </div>
    </div>
  );
}

export default function LocationPickerMap(props: LocationPickerMapProps) {
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim() ?? '';
  const [useFallback, setUseFallback] = useState(false);

  if (mapboxToken && !useFallback) {
    return (
      <MapboxLocationPicker
        {...props}
        token={mapboxToken}
        onFallback={() => setUseFallback(true)}
      />
    );
  }

  return <LeafletLocationPicker {...props} />;
}
