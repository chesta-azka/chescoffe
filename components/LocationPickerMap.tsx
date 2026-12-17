'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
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

export default function LocationPickerMap({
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
        html: '<div style="width:28px;height:28px;border-radius:9999px;background:#111827;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(17,24,39,0.25);"><div style="width:8px;height:8px;border-radius:9999px;background:#FFFFFF;"></div></div>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    []
  );

  const deliveryPinIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-delivery-pin',
        html: '<div style="display:flex;flex-direction:column;align-items:center;"><div style="width:36px;height:36px;border-radius:9999px;background:#006041;border:3px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,96,65,0.35);"><div style="width:10px;height:10px;border-radius:9999px;background:#FFFFFF;"></div></div><div style="width:3px;height:8px;background:#006041;border-radius:0 0 4px 4px;margin-top:-2px;"></div></div>',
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
    <div className="chescoffe-map isolate relative z-0 w-full h-[270px] lg:h-[340px] rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F9FAF8]">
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
            color: '#006041',
            weight: 1.25,
            opacity: 0.35,
            fillColor: '#006041',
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

      {/* Clean legend positioned top-right */}
      <div className="pointer-events-none absolute top-2.5 right-2.5 z-[400] bg-white/95 border border-[#E5E7EB] rounded-xl px-2.5 py-1.5 flex items-center gap-2 text-[11px] text-[#4B5563] shadow-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#111827] inline-block shrink-0" />
          <span>Outlet</span>
        </span>
        <span aria-hidden="true">·</span>
        <span className="inline-flex items-center gap-1.5 text-[#006041] font-medium">
          <span className="w-2 h-2 rounded-full bg-[#006041] inline-block shrink-0" />
          <span>Klik / geser pin</span>
        </span>
      </div>
    </div>
  );
}
