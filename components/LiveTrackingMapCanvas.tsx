'use client';

import React, { useEffect, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
} from 'react-leaflet';
import { OUTLET_LAT, OUTLET_LNG, type Coordinates } from '@/lib/shipping';

interface LiveTrackingMapCanvasProps {
  customerCoords: Coordinates;
  courierCoords: Coordinates | null;
  showCourierMarker?: boolean;
  heightClassName?: string;
}

function AutoFitBounds({
  customerCoords,
  courierCoords,
}: {
  customerCoords: Coordinates;
  courierCoords: Coordinates | null;
}) {
  const map = useMap();

  useEffect(() => {
    const points: [number, number][] = [
      [OUTLET_LAT, OUTLET_LNG],
      [customerCoords.lat, customerCoords.lng],
    ];
    if (courierCoords) {
      points.push([courierCoords.lat, courierCoords.lng]);
    }
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, {
      padding: [48, 48],
      maxZoom: 16,
      animate: true,
    });
  }, [
    map,
    customerCoords.lat,
    customerCoords.lng,
    courierCoords?.lat,
    courierCoords?.lng,
    courierCoords,
  ]);

  return null;
}

export default function LiveTrackingMapCanvas({
  customerCoords,
  courierCoords,
  showCourierMarker = true,
  heightClassName = 'h-[280px] lg:h-[460px]',
}: LiveTrackingMapCanvasProps) {
  const outletIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-outlet-track-marker',
        html: `<div style="width:34px;height:34px;border-radius:10px;background:#FFFFFF;border:2px solid #111827;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(17,24,39,0.14);">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#111827" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/>
          </svg>
        </div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 17],
      }),
    []
  );

  const customerIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-customer-track-marker',
        html: `<div style="width:34px;height:34px;border-radius:9999px;background:#006041;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,96,65,0.32);">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>
          </svg>
        </div>`,
        iconSize: [34, 34],
        iconAnchor: [17, 32],
      }),
    []
  );

  const courierIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-courier-marker',
        html: `<div style="width:40px;height:40px;border-radius:9999px;background:#004B32;border:2.5px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,75,50,0.35);">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>
          </svg>
        </div>`,
        iconSize: [40, 40],
        iconAnchor: [20, 20],
      }),
    []
  );

  const activeCourierPosition: [number, number] = courierCoords
    ? [courierCoords.lat, courierCoords.lng]
    : [OUTLET_LAT, OUTLET_LNG];

  const routeLine: [number, number][] = showCourierMarker
    ? [
        [OUTLET_LAT, OUTLET_LNG],
        activeCourierPosition,
        [customerCoords.lat, customerCoords.lng],
      ]
    : [
        [OUTLET_LAT, OUTLET_LNG],
        [customerCoords.lat, customerCoords.lng],
      ];

  return (
    <div
      className={`chescoffe-map isolate relative z-0 w-full ${heightClassName} rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F9FAF8]`}
    >
      <MapContainer
        center={activeCourierPosition}
        zoom={15}
        scrollWheelZoom={false}
        zoomControl={true}
        className="w-full h-full z-0"
      >
        <TileLayer
          attribution="&copy; OpenStreetMap"
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
        />

        <Polyline
          positions={routeLine}
          pathOptions={{
            color: '#006041',
            weight: 2.5,
            opacity: 0.55,
            dashArray: '6 6',
          }}
        />

        {/* Marker 1: Outlet Chescoffe (-6.378635, 106.633501) */}
        <Marker
          position={[OUTLET_LAT, OUTLET_LNG]}
          icon={outletIcon}
          interactive={false}
        />

        {/* Marker 2: Titik Tujuan Pembeli */}
        <Marker
          position={[customerCoords.lat, customerCoords.lng]}
          icon={customerIcon}
          interactive={false}
        />

        {/* Marker 3: Motor Kurir (smooth CSS transition on coordinate change) */}
        {showCourierMarker && (
          <Marker
            position={activeCourierPosition}
            icon={courierIcon}
            zIndexOffset={600}
            interactive={false}
          />
        )}

        <AutoFitBounds
          customerCoords={customerCoords}
          courierCoords={showCourierMarker ? courierCoords : null}
        />
      </MapContainer>

      {/* Top-right compact legend */}
      <div className="pointer-events-none absolute top-3 right-3 z-[400] bg-white/95 border border-[#E5E7EB] rounded-lg px-2.5 py-1.5 flex items-center gap-2.5 text-[11px] text-[#4B5563]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-[#111827] bg-white inline-block" />
          Outlet
        </span>
        {showCourierMarker && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#004B32] inline-block" />
            Kurir
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#006041] inline-block" />
          Tujuan
        </span>
      </div>
    </div>
  );
}
