'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'mapbox-gl/dist/mapbox-gl.css';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
} from 'react-leaflet';
import {
  fetchMapboxDirectionsRoute,
  OUTLET_LAT,
  OUTLET_LNG,
  type Coordinates,
} from '@/lib/shipping';

import type { LiveActivityPhase } from '@/lib/tracking-phases';

interface LiveTrackingMapCanvasProps {
  customerCoords: Coordinates;
  courierCoords: Coordinates | null;
  showCourierMarker?: boolean;
  phase?: LiveActivityPhase;
  heightClassName?: string;
}

function createOutletMarkerEl(phase?: LiveActivityPhase): HTMLDivElement {
  const wrapper = document.createElement('div');
  wrapper.style.position = 'relative';
  wrapper.style.width = '36px';
  wrapper.style.height = '36px';
  wrapper.style.display = 'flex';
  wrapper.style.alignItems = 'center';
  wrapper.style.justifyContent = 'center';

  if (phase === 0) {
    const ring1 = document.createElement('span');
    ring1.className = 'chescoffe-radar-ring';
    ring1.style.position = 'absolute';
    ring1.style.inset = '-14px';
    ring1.style.borderRadius = '9999px';
    ring1.style.background = 'rgba(0, 61, 41, 0.24)';
    ring1.style.border = '1.5px solid rgba(0, 61, 41, 0.45)';
    wrapper.appendChild(ring1);

    const ring2 = document.createElement('span');
    ring2.className = 'chescoffe-radar-ring-delayed';
    ring2.style.position = 'absolute';
    ring2.style.inset = '-14px';
    ring2.style.borderRadius = '9999px';
    ring2.style.background = 'rgba(16, 185, 129, 0.16)';
    ring2.style.border = '1.5px solid rgba(5, 150, 105, 0.35)';
    wrapper.appendChild(ring2);
  } else if (phase === 1) {
    const readyRing = document.createElement('span');
    readyRing.style.position = 'absolute';
    readyRing.style.inset = '-7px';
    readyRing.style.borderRadius = '14px';
    readyRing.style.border = '2px dashed #003D29';
    readyRing.style.background = 'rgba(230, 242, 238, 0.45)';
    wrapper.appendChild(readyRing);
  }

  const el = document.createElement('div');
  el.style.position = 'relative';
  el.style.zIndex = '2';
  el.style.width = '34px';
  el.style.height = '34px';
  el.style.borderRadius = '10px';
  el.style.background = phase === 1 ? '#003D29' : '#FFFFFF';
  el.style.border = phase === 1 ? '2px solid #FFFFFF' : '2px solid #0A1410';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.boxShadow = '0 3px 10px rgba(0,61,41,0.22)';
  el.innerHTML =
    phase === 1
      ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`
      : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0A1410" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/></svg>`;
  wrapper.appendChild(el);
  return wrapper;
}

function createCustomerMarkerEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '34px';
  el.style.height = '34px';
  el.style.borderRadius = '9999px';
  el.style.background = '#003D29';
  el.style.border = '2px solid #FFFFFF';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.boxShadow = '0 2px 8px rgba(0,61,41,0.32)';
  el.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>`;
  return el;
}

function createCourierMarkerEl(): HTMLDivElement {
  const el = document.createElement('div');
  el.style.width = '40px';
  el.style.height = '40px';
  el.style.borderRadius = '9999px';
  el.style.background = '#002B1D';
  el.style.border = '2.5px solid #FFFFFF';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.boxShadow = '0 3px 10px rgba(0,43,29,0.35)';
  el.innerHTML = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`;
  return el;
}

function MapboxLiveTrackingCanvas({
  token,
  customerCoords,
  courierCoords,
  showCourierMarker = true,
  phase = 0,
  heightClassName = 'h-[280px] lg:h-[460px]',
  onFallback,
}: LiveTrackingMapCanvasProps & {
  token: string;
  onFallback: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('mapbox-gl').Map | null>(null);
  const courierMarkerRef = useRef<import('mapbox-gl').Marker | null>(null);
  const customerMarkerRef = useRef<import('mapbox-gl').Marker | null>(null);
  const onFallbackRef = useRef(onFallback);

  useEffect(() => {
    onFallbackRef.current = onFallback;
  }, [onFallback]);

  const activeCourier: Coordinates = courierCoords ?? {
    lat: OUTLET_LAT,
    lng: OUTLET_LNG,
  };

  useEffect(() => {
    let cancelled = false;

    const init = async () => {
      try {
        const mapboxglModule = await import('mapbox-gl');
        const mapboxgl = mapboxglModule.default;
        if (cancelled || !containerRef.current) return;

        mapboxgl.accessToken = token;

        const map = new mapboxgl.Map({
          container: containerRef.current,
          style: 'mapbox://styles/mapbox/light-v11',
          center: [activeCourier.lng, activeCourier.lat],
          zoom: 14.5,
          attributionControl: false,
        });

        map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-left');

        map.on('error', () => {
          if (!cancelled && !mapRef.current) {
            onFallbackRef.current();
          }
        });

        map.on('load', async () => {
          if (cancelled) return;

          const fallbackCoords: Array<[number, number]> = [
            [OUTLET_LNG, OUTLET_LAT],
            [customerCoords.lng, customerCoords.lat],
          ];

          const routeRes = await fetchMapboxDirectionsRoute(
            { lat: OUTLET_LAT, lng: OUTLET_LNG },
            customerCoords,
            3500
          );
          if (cancelled) return;

          const lineCoords =
            routeRes?.routeCoordinates && routeRes.routeCoordinates.length >= 2
              ? routeRes.routeCoordinates
              : fallbackCoords;

          if (!map.getSource('chescoffe-route')) {
            map.addSource('chescoffe-route', {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: lineCoords,
                },
              },
            });
            map.addLayer({
              id: 'chescoffe-route-line',
              type: 'line',
              source: 'chescoffe-route',
              layout: {
                'line-join': 'round',
                'line-cap': 'round',
              },
              paint: {
                'line-color': '#003D29',
                'line-width': 4,
                'line-opacity': 0.8,
              },
            });
          }

          const bounds = new mapboxgl.LngLatBounds();
          bounds.extend([OUTLET_LNG, OUTLET_LAT]);
          bounds.extend([customerCoords.lng, customerCoords.lat]);
          if (showCourierMarker && courierCoords) {
            bounds.extend([courierCoords.lng, courierCoords.lat]);
          }
          map.fitBounds(bounds, { padding: 56, maxZoom: 16, duration: 500 });
        });

        new mapboxgl.Marker({
          element: createOutletMarkerEl(phase),
          anchor: 'center',
        })
          .setLngLat([OUTLET_LNG, OUTLET_LAT])
          .addTo(map);

        const custMarker = new mapboxgl.Marker({
          element: createCustomerMarkerEl(),
          anchor: 'bottom',
        })
          .setLngLat([customerCoords.lng, customerCoords.lat])
          .addTo(map);

        customerMarkerRef.current = custMarker;

        if (showCourierMarker) {
          const courMarker = new mapboxgl.Marker({
            element: createCourierMarkerEl(),
            anchor: 'center',
          })
            .setLngLat([activeCourier.lng, activeCourier.lat])
            .addTo(map);
          courierMarkerRef.current = courMarker;
        }

        mapRef.current = map;
      } catch {
        if (!cancelled) {
          onFallbackRef.current();
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      courierMarkerRef.current?.remove();
      courierMarkerRef.current = null;
      customerMarkerRef.current?.remove();
      customerMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Mount Mapbox instance per token, courier mode, and visual phase
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, showCourierMarker, phase]);

  useEffect(() => {
    if (customerMarkerRef.current) {
      customerMarkerRef.current.setLngLat([customerCoords.lng, customerCoords.lat]);
    }
  }, [customerCoords.lat, customerCoords.lng]);

  useEffect(() => {
    if (courierMarkerRef.current && showCourierMarker) {
      courierMarkerRef.current.setLngLat([activeCourier.lng, activeCourier.lat]);
    }
    if (mapRef.current && showCourierMarker && phase === 2) {
      mapRef.current.easeTo({
        center: [
          (activeCourier.lng + customerCoords.lng) / 2,
          (activeCourier.lat + customerCoords.lat) / 2,
        ],
        duration: 750,
      });
    }
  }, [
    activeCourier.lat,
    activeCourier.lng,
    customerCoords.lat,
    customerCoords.lng,
    showCourierMarker,
    phase,
  ]);

  return (
    <div
      className={`chescoffe-map isolate relative z-0 w-full ${heightClassName} rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F5F7F6]`}
    >
      <div ref={containerRef} className="w-full h-full" />

      <div className="pointer-events-none absolute top-3 right-3 z-10 bg-white/90 backdrop-blur-md border border-[#E5E7EB] rounded-lg px-2.5 py-1.5 flex items-center gap-2.5 text-[11px] text-[#4B5563]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-[#0A1410] bg-white inline-block" />
          Outlet
        </span>
        {showCourierMarker && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#002B1D] inline-block" />
            Kurir
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#003D29] inline-block" />
          Tujuan
        </span>
      </div>
    </div>
  );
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

function LeafletLiveTrackingCanvas({
  customerCoords,
  courierCoords,
  showCourierMarker = true,
  phase = 0,
  heightClassName = 'h-[280px] lg:h-[460px]',
}: LiveTrackingMapCanvasProps) {
  const outletIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-outlet-track-marker',
        html: `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
          ${
            phase === 0
              ? `<span class="chescoffe-radar-ring" style="position:absolute;inset:-14px;border-radius:9999px;background:rgba(0,61,41,0.22);border:1.5px solid rgba(0,61,41,0.45);"></span>
                 <span class="chescoffe-radar-ring-delayed" style="position:absolute;inset:-14px;border-radius:9999px;background:rgba(16,185,129,0.16);border:1.5px solid rgba(5,150,105,0.35);"></span>`
              : phase === 1
                ? `<span style="position:absolute;inset:-7px;border-radius:14px;border:2px dashed #003D29;background:rgba(230,242,238,0.45);"></span>`
                : ''
          }
          <div style="position:relative;z-index:2;width:34px;height:34px;border-radius:10px;background:${phase === 1 ? '#003D29' : '#FFFFFF'};border:2px solid ${phase === 1 ? '#FFFFFF' : '#0A1410'};display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,61,41,0.2);">
            ${
              phase === 1
                ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`
                : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0A1410" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/></svg>`
            }
          </div>
        </div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      }),
    [phase]
  );

  const customerIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-customer-track-marker',
        html: `<div style="width:34px;height:34px;border-radius:9999px;background:#003D29;border:2px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,61,41,0.32);">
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
        html: `<div style="width:40px;height:40px;border-radius:9999px;background:#002B1D;border:2.5px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,43,29,0.35);">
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
      className={`chescoffe-map isolate relative z-0 w-full ${heightClassName} rounded-xl overflow-hidden border border-[#E5E7EB] bg-[#F5F7F6]`}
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
            color: '#003D29',
            weight: 2.5,
            opacity: 0.55,
            dashArray: '6 6',
          }}
        />

        <Marker
          position={[OUTLET_LAT, OUTLET_LNG]}
          icon={outletIcon}
          interactive={false}
        />

        <Marker
          position={[customerCoords.lat, customerCoords.lng]}
          icon={customerIcon}
          interactive={false}
        />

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

      <div className="pointer-events-none absolute top-3 right-3 z-[400] bg-white/95 border border-[#E5E7EB] rounded-lg px-2.5 py-1.5 flex items-center gap-2.5 text-[11px] text-[#4B5563]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm border border-[#0A1410] bg-white inline-block" />
          Outlet
        </span>
        {showCourierMarker && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#002B1D] inline-block" />
            Kurir
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#003D29] inline-block" />
          Tujuan
        </span>
      </div>
    </div>
  );
}

export default function LiveTrackingMapCanvas(props: LiveTrackingMapCanvasProps) {
  const mapboxToken = process.env.NEXT_PUBLIC_MAPBOX_ACCESS_TOKEN?.trim() ?? '';
  const [useFallback, setUseFallback] = useState(false);

  if (mapboxToken && !useFallback) {
    return (
      <MapboxLiveTrackingCanvas
        {...props}
        token={mapboxToken}
        onFallback={() => setUseFallback(true)}
      />
    );
  }

  return <LeafletLiveTrackingCanvas {...props} />;
}
