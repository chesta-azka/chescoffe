'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'mapbox-gl/dist/mapbox-gl.css';
import * as THREE from 'three';
import { AnimatePresence, motion } from 'framer-motion';
import { useSafeReducedMotion } from '@/hooks/useSafeReducedMotion';
import { Crosshair } from 'lucide-react';
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  useMap,
} from 'react-leaflet';
import {
  calculateHaversineDistanceKm,
  fetchMapboxDirectionsRoute,
  OUTLET_LAT,
  OUTLET_LNG,
  type Coordinates,
} from '@/lib/shipping';
import {
  calculateBearingDegrees,
  getMapboxStyleUrl,
  hasSignificantMovement,
  lerpAngleDegrees,
  lerpCoordinates,
  resolveMapboxStyleMode,
  shouldRefreshDynamicRoute,
} from '@/lib/map-animation';
import {
  buildProceduralChescoffeMotor,
  tryLoadCustomMotorGlb,
  type ChescoffeMotorRig,
} from '@/lib/three-motorbike';
import { RESPONSIVE_SPRING } from '@/lib/motion';
import type { LiveActivityPhase } from '@/lib/tracking-phases';

export const COURIER_LERP_DURATION_MS = 1200;
const MOTOR_VISUAL_SCALE_MULTIPLIER = 6.5;

interface LiveTrackingMapCanvasProps {
  customerCoords: Coordinates;
  courierCoords: Coordinates | null;
  courierHeading?: number | null;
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
  const wrapper = document.createElement('div');
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.alignItems = 'center';
  wrapper.style.gap = '3px';

  const label = document.createElement('span');
  label.textContent = 'HOME';
  label.style.padding = '2px 7px';
  label.style.borderRadius = '9999px';
  label.style.background = '#0A1410';
  label.style.color = '#FFFFFF';
  label.style.fontSize = '9px';
  label.style.fontWeight = '800';
  label.style.letterSpacing = '0.08em';
  label.style.boxShadow = '0 2px 8px rgba(10,20,16,0.25)';

  const el = document.createElement('div');
  el.style.width = '36px';
  el.style.height = '36px';
  el.style.borderRadius = '9999px';
  el.style.background = '#003D29';
  el.style.border = '2.5px solid #FFFFFF';
  el.style.display = 'flex';
  el.style.alignItems = 'center';
  el.style.justifyContent = 'center';
  el.style.boxShadow = '0 4px 12px rgba(0,61,41,0.36)';
  el.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;

  wrapper.appendChild(label);
  wrapper.appendChild(el);
  return wrapper;
}

function createCourierPulseGroundEl(): HTMLDivElement {
  const root = document.createElement('div');
  root.style.position = 'relative';
  root.style.width = '54px';
  root.style.height = '54px';
  root.style.display = 'flex';
  root.style.alignItems = 'center';
  root.style.justifyContent = 'center';
  root.style.pointerEvents = 'none';

  const ring1 = document.createElement('span');
  ring1.className = 'chescoffe-radar-ring';
  ring1.style.position = 'absolute';
  ring1.style.inset = '4px';
  ring1.style.borderRadius = '9999px';
  ring1.style.background = 'rgba(16, 185, 129, 0.22)';
  ring1.style.border = '1.5px solid rgba(0, 61, 41, 0.45)';

  const ring2 = document.createElement('span');
  ring2.className = 'chescoffe-radar-ring-delayed';
  ring2.style.position = 'absolute';
  ring2.style.inset = '4px';
  ring2.style.borderRadius = '9999px';
  ring2.style.background = 'rgba(0, 61, 41, 0.14)';
  ring2.style.border = '1.5px solid rgba(16, 185, 129, 0.35)';

  root.appendChild(ring1);
  root.appendChild(ring2);
  return root;
}

function createCourier2DFallbackMarkerEl(): {
  root: HTMLDivElement;
  rotator: HTMLDivElement;
} {
  const root = document.createElement('div');
  root.style.position = 'relative';
  root.style.width = '56px';
  root.style.height = '56px';
  root.style.display = 'flex';
  root.style.alignItems = 'center';
  root.style.justifyContent = 'center';
  root.style.pointerEvents = 'none';

  const pulse = document.createElement('span');
  pulse.className = 'chescoffe-radar-ring';
  pulse.style.position = 'absolute';
  pulse.style.inset = '4px';
  pulse.style.borderRadius = '9999px';
  pulse.style.background = 'rgba(16, 185, 129, 0.24)';
  pulse.style.border = '1.5px solid rgba(0, 61, 41, 0.5)';

  const rotator = document.createElement('div');
  rotator.style.position = 'relative';
  rotator.style.zIndex = '2';
  rotator.style.width = '44px';
  rotator.style.height = '44px';
  rotator.style.borderRadius = '9999px';
  rotator.style.background = '#003D29';
  rotator.style.border = '2.5px solid #FFFFFF';
  rotator.style.display = 'flex';
  rotator.style.alignItems = 'center';
  rotator.style.justifyContent = 'center';
  rotator.style.boxShadow = '0 6px 18px rgba(0, 61, 41, 0.44)';
  rotator.style.willChange = 'transform';

  // Directional nose pointer on top edge indicating live compass bearing
  const pointer = document.createElement('span');
  pointer.style.position = 'absolute';
  pointer.style.top = '-7px';
  pointer.style.left = '50%';
  pointer.style.transform = 'translateX(-50%)';
  pointer.style.width = '0';
  pointer.style.height = '0';
  pointer.style.borderLeft = '5px solid transparent';
  pointer.style.borderRight = '5px solid transparent';
  pointer.style.borderBottom = '8px solid #003D29';

  rotator.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/></svg>`;
  rotator.appendChild(pointer);

  root.appendChild(pulse);
  root.appendChild(rotator);
  return { root, rotator };
}

function MapboxLiveTrackingCanvas({
  token,
  customerCoords,
  courierCoords,
  courierHeading = null,
  showCourierMarker = true,
  phase = 0,
  heightClassName = 'h-[360px] lg:h-[480px]',
  onFallback,
}: LiveTrackingMapCanvasProps & {
  token: string;
  onFallback: () => void;
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<import('mapbox-gl').Map | null>(null);
  const mapboxglRef = useRef<typeof import('mapbox-gl').default | null>(null);
  const courierPulseMarkerRef = useRef<import('mapbox-gl').Marker | null>(null);
  const courier2DMarkerRef = useRef<import('mapbox-gl').Marker | null>(null);
  const courier2DRotatorRef = useRef<HTMLDivElement | null>(null);
  const customerMarkerRef = useRef<import('mapbox-gl').Marker | null>(null);
  const onFallbackRef = useRef(onFallback);

  const styleMode = useMemo(() => resolveMapboxStyleMode(), []);
  const isNightMode = styleMode === 'night';

  const activeCourier: Coordinates = useMemo(
    () =>
      courierCoords ?? {
        lat: OUTLET_LAT,
        lng: OUTLET_LNG,
      },
    [courierCoords]
  );

  const currentAnimatedCoordsRef = useRef<Coordinates>(activeCourier);
  const currentAnimatedBearingRef = useRef<number>(
    typeof courierHeading === 'number' && Number.isFinite(courierHeading)
      ? courierHeading
      : calculateBearingDegrees(activeCourier, customerCoords)
  );
  const isMovingRef = useRef<boolean>(false);
  const lerpFrameRef = useRef<number | null>(null);
  const lastRouteOriginRef = useRef<Coordinates | null>(null);
  const lastRouteFetchMsRef = useRef<number | null>(null);
  const threeFailedRef = useRef<boolean>(false);

  const [autoFollow, setAutoFollow] = useState(true);
  const autoFollowRef = useRef(autoFollow);
  const [renderMode3D, setRenderMode3D] = useState(showCourierMarker);

  useEffect(() => {
    autoFollowRef.current = autoFollow;
  }, [autoFollow]);

  useEffect(() => {
    onFallbackRef.current = onFallback;
  }, [onFallback]);

  const updateRouteGeoJson = (
    map: import('mapbox-gl').Map,
    coords: Array<[number, number]>
  ) => {
    const src = map.getSource('chescoffe-route') as
      | import('mapbox-gl').GeoJSONSource
      | undefined;
    if (src) {
      src.setData({
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'LineString',
          coordinates: coords,
        },
      });
    }
  };

  useEffect(() => {
    let cancelled = false;
    let threeRenderer: THREE.WebGLRenderer | null = null;
    let motorRig: ChescoffeMotorRig | null = null;

    const activate2DMarkerFallback = (
      map: import('mapbox-gl').Map,
      mapboxgl: typeof import('mapbox-gl').default
    ) => {
      threeFailedRef.current = true;
      setRenderMode3D(false);
      courierPulseMarkerRef.current?.remove();
      courierPulseMarkerRef.current = null;
      if (courier2DMarkerRef.current || !showCourierMarker) return;
      const { root, rotator } = createCourier2DFallbackMarkerEl();
      rotator.style.transform = `rotate(${Math.round(currentAnimatedBearingRef.current)}deg)`;
      courier2DRotatorRef.current = rotator;
      courier2DMarkerRef.current = new mapboxgl.Marker({
        element: root,
        anchor: 'center',
      })
        .setLngLat([
          currentAnimatedCoordsRef.current.lng,
          currentAnimatedCoordsRef.current.lat,
        ])
        .addTo(map);
    };

    const init = async () => {
      try {
        const mapboxglModule = await import('mapbox-gl');
        const mapboxgl = mapboxglModule.default;
        mapboxglRef.current = mapboxgl;
        if (cancelled || !containerRef.current) return;

        mapboxgl.accessToken = token;

        const map = new mapboxgl.Map({
          container: containerRef.current,
          style: getMapboxStyleUrl(styleMode),
          center: [activeCourier.lng, activeCourier.lat],
          zoom: showCourierMarker ? 16.2 : 14.5,
          pitch: showCourierMarker ? 58 : 30,
          bearing: showCourierMarker
            ? currentAnimatedBearingRef.current * 0.35
            : 0,
          antialias: true,
          attributionControl: false,
        });

        map.addControl(
          new mapboxgl.NavigationControl({ showCompass: false }),
          'top-left'
        );

        map.on('dragstart', () => {
          setAutoFollow(false);
        });
        map.on('zoomstart', (e) => {
          if (e.originalEvent) {
            setAutoFollow(false);
          }
        });

        map.on('error', () => {
          if (!cancelled && !mapRef.current) {
            onFallbackRef.current();
          }
        });

        map.on('style.load', () => {
          if (cancelled) return;
          try {
            const layers = map.getStyle()?.layers ?? [];
            const firstLabelLayer = layers.find(
              (l) => l.type === 'symbol' && l.layout?.['text-field']
            )?.id;

            if (map.getSource('composite') && !map.getLayer('3d-buildings')) {
              map.addLayer(
                {
                  id: '3d-buildings',
                  source: 'composite',
                  'source-layer': 'building',
                  filter: ['==', 'extrude', 'true'],
                  type: 'fill-extrusion',
                  minzoom: 14.5,
                  paint: {
                    'fill-extrusion-color': isNightMode ? '#1e293b' : '#dfe7e3',
                    'fill-extrusion-height': ['get', 'height'],
                    'fill-extrusion-base': ['get', 'min_height'],
                    'fill-extrusion-opacity': isNightMode ? 0.62 : 0.48,
                  },
                },
                firstLabelLayer
              );
            }
          } catch {
            // Optional 3D building extrusion layer unsupported in custom style
          }
        });

        map.on('load', async () => {
          if (cancelled) return;

          const routeOrigin = courierCoords ?? {
            lat: OUTLET_LAT,
            lng: OUTLET_LNG,
          };
          const fallbackCoords: Array<[number, number]> = [
            [routeOrigin.lng, routeOrigin.lat],
            [customerCoords.lng, customerCoords.lat],
          ];

          if (!map.getSource('chescoffe-route')) {
            map.addSource('chescoffe-route', {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: fallbackCoords,
                },
              },
            });
            map.addLayer({
              id: 'chescoffe-route-casing',
              type: 'line',
              source: 'chescoffe-route',
              layout: {
                'line-join': 'round',
                'line-cap': 'round',
              },
              paint: {
                'line-color': isNightMode ? '#064e3b' : '#ffffff',
                'line-width': 9,
                'line-opacity': isNightMode ? 0.6 : 0.9,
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
                'line-color': isNightMode ? '#10B981' : '#003D29',
                'line-width': 5.5,
                'line-opacity': 0.96,
              },
            });
          }

          // Fetch real driving polyline immediately from real GPS/outlet -> customer pin
          const routeRes = await fetchMapboxDirectionsRoute(
            routeOrigin,
            customerCoords,
            3500
          );
          if (cancelled) return;
          lastRouteOriginRef.current = routeOrigin;
          lastRouteFetchMsRef.current = Date.now();

          if (routeRes?.routeCoordinates && routeRes.routeCoordinates.length >= 2) {
            updateRouteGeoJson(map, routeRes.routeCoordinates);
          }

          // Attach subtle radar pulse beneath courier + Three.js Custom 3D Layer when courier is on delivery
          if (showCourierMarker) {
            courierPulseMarkerRef.current = new mapboxgl.Marker({
              element: createCourierPulseGroundEl(),
              anchor: 'center',
            })
              .setLngLat([
                currentAnimatedCoordsRef.current.lng,
                currentAnimatedCoordsRef.current.lat,
              ])
              .addTo(map);

            try {
              const scene = new THREE.Scene();
              const camera = new THREE.Camera();

              const ambientLight = new THREE.AmbientLight(
                0xffffff,
                isNightMode ? 0.9 : 1.15
              );
              scene.add(ambientLight);

              const dirLight = new THREE.DirectionalLight(
                isNightMode ? 0xe0f2fe : 0xffffff,
                isNightMode ? 1.1 : 1.35
              );
              dirLight.position.set(45, -60, 120).normalize();
              scene.add(dirLight);

              const hemiLight = new THREE.HemisphereLight(
                isNightMode ? 0x60a5fa : 0xe6f2ee,
                0x111827,
                0.75
              );
              scene.add(hemiLight);

              motorRig = buildProceduralChescoffeMotor(isNightMode);
              scene.add(motorRig.root);
              void tryLoadCustomMotorGlb(motorRig, isNightMode, () => cancelled);

              const projectionMat = new THREE.Matrix4();
              const translationMat = new THREE.Matrix4();
              const rotationZMat = new THREE.Matrix4();
              const scaleMat = new THREE.Matrix4();
              const combinedLocalMat = new THREE.Matrix4();
              let lastWheelFrameMs = performance.now();

              const customThreeLayer: import('mapbox-gl').CustomLayerInterface = {
                id: 'chescoffe-3d-motorbike',
                type: 'custom',
                renderingMode: '3d',
                onAdd(_mapboxMap, gl) {
                  try {
                    threeRenderer = new THREE.WebGLRenderer({
                      canvas: map.getCanvas(),
                      context: gl,
                      antialias: true,
                    });
                    threeRenderer.autoClear = false;
                  } catch {
                    activate2DMarkerFallback(map, mapboxgl);
                  }
                },
                render(_gl, matrix) {
                  if (!threeRenderer || !motorRig || threeFailedRef.current) {
                    return;
                  }
                  try {
                    const pos = currentAnimatedCoordsRef.current;
                    const mercator = mapboxgl.MercatorCoordinate.fromLngLat(
                      [pos.lng, pos.lat],
                      0
                    );
                    const meterScale =
                      mercator.meterInMercatorCoordinateUnits() *
                      MOTOR_VISUAL_SCALE_MULTIPLIER;

                    const bearingRad =
                      (currentAnimatedBearingRef.current * Math.PI) / 180;
                    const rotZ = Math.PI + bearingRad;

                    const nowFrame = performance.now();
                    const dtSec = Math.min(0.1, (nowFrame - lastWheelFrameMs) / 1000);
                    lastWheelFrameMs = nowFrame;
                    if (isMovingRef.current) {
                      const spinDelta = dtSec * 14;
                      if (motorRig.frontWheel) {
                        motorRig.frontWheel.rotation.x += spinDelta;
                      }
                      if (motorRig.rearWheel) {
                        motorRig.rearWheel.rotation.x += spinDelta;
                      }
                    }

                    translationMat.makeTranslation(
                      mercator.x,
                      mercator.y,
                      mercator.z ?? 0
                    );
                    rotationZMat.makeRotationZ(rotZ);
                    scaleMat.makeScale(meterScale, meterScale, meterScale);

                    combinedLocalMat
                      .copy(translationMat)
                      .multiply(rotationZMat)
                      .multiply(scaleMat);
                    projectionMat.fromArray(matrix).multiply(combinedLocalMat);

                    camera.projectionMatrix.copy(projectionMat);
                    threeRenderer.resetState();
                    threeRenderer.render(scene, camera);
                  } catch {
                    activate2DMarkerFallback(map, mapboxgl);
                  }
                },
                onRemove() {
                  if (motorRig) {
                    motorRig.dispose();
                    motorRig = null;
                  }
                  threeRenderer?.dispose();
                  threeRenderer = null;
                },
              };

              map.addLayer(customThreeLayer);
              setRenderMode3D(true);
            } catch {
              activate2DMarkerFallback(map, mapboxgl);
            }
          }

          if (!showCourierMarker) {
            const bounds = new mapboxgl.LngLatBounds();
            bounds.extend([OUTLET_LNG, OUTLET_LAT]);
            bounds.extend([customerCoords.lng, customerCoords.lat]);
            map.fitBounds(bounds, { padding: 56, maxZoom: 16, duration: 500 });
          } else {
            map.easeTo({
              center: [activeCourier.lng, activeCourier.lat],
              zoom: 16.2,
              pitch: 58,
              duration: 500,
            });
          }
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
        currentAnimatedCoordsRef.current = activeCourier;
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
      if (lerpFrameRef.current !== null) {
        window.cancelAnimationFrame(lerpFrameRef.current);
        lerpFrameRef.current = null;
      }
      if (motorRig) {
        motorRig.dispose();
        motorRig = null;
      }
      threeRenderer?.dispose();
      threeRenderer = null;
      courierPulseMarkerRef.current?.remove();
      courierPulseMarkerRef.current = null;
      courier2DMarkerRef.current?.remove();
      courier2DMarkerRef.current = null;
      courier2DRotatorRef.current = null;
      customerMarkerRef.current?.remove();
      customerMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Mount Mapbox instance per token, courier mode, day/night style, and visual phase
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, showCourierMarker, phase, styleMode]);

  useEffect(() => {
    if (customerMarkerRef.current) {
      customerMarkerRef.current.setLngLat([
        customerCoords.lng,
        customerCoords.lat,
      ]);
    }
  }, [customerCoords.lat, customerCoords.lng]);

  // Smooth 60 FPS Lerp (1200ms) + shortest-arc bearing rotation + smart auto-follow + 20s/50m route refresh
  useEffect(() => {
    if (!showCourierMarker || !mapRef.current) return;

    const from = currentAnimatedCoordsRef.current;
    const to = activeCourier;
    const fromBearing = currentAnimatedBearingRef.current;
    const computedBearing =
      typeof courierHeading === 'number' && Number.isFinite(courierHeading)
        ? courierHeading
        : hasSignificantMovement(from, to)
          ? calculateBearingDegrees(from, to)
          : fromBearing;

    const nowMs = Date.now();
    if (
      courierCoords &&
      shouldRefreshDynamicRoute({
        lastOrigin: lastRouteOriginRef.current,
        currentOrigin: courierCoords,
        lastFetchAtMs: lastRouteFetchMsRef.current,
        nowMs,
      })
    ) {
      lastRouteOriginRef.current = courierCoords;
      lastRouteFetchMsRef.current = nowMs;
      void fetchMapboxDirectionsRoute(courierCoords, customerCoords, 3500).then(
        (routeRes) => {
          if (
            mapRef.current &&
            routeRes?.routeCoordinates &&
            routeRes.routeCoordinates.length >= 2
          ) {
            updateRouteGeoJson(mapRef.current, routeRes.routeCoordinates);
          }
        }
      );
    }

    if (prefersReducedMotion || !hasSignificantMovement(from, to, 0.000005)) {
      currentAnimatedCoordsRef.current = to;
      currentAnimatedBearingRef.current = computedBearing;
      isMovingRef.current = false;
      courierPulseMarkerRef.current?.setLngLat([to.lng, to.lat]);
      courier2DMarkerRef.current?.setLngLat([to.lng, to.lat]);
      if (courier2DRotatorRef.current) {
        courier2DRotatorRef.current.style.transform = `rotate(${Math.round(computedBearing)}deg)`;
      }
      mapRef.current.triggerRepaint();
      return;
    }

    if (lerpFrameRef.current !== null) {
      window.cancelAnimationFrame(lerpFrameRef.current);
      lerpFrameRef.current = null;
    }

    isMovingRef.current = true;
    const startTime = performance.now();

    const tick = (now: number) => {
      const progress = (now - startTime) / COURIER_LERP_DURATION_MS;
      const interpolated = lerpCoordinates(from, to, progress);
      const interpolatedBearing = lerpAngleDegrees(
        fromBearing,
        computedBearing,
        progress
      );

      currentAnimatedCoordsRef.current = interpolated;
      currentAnimatedBearingRef.current = interpolatedBearing;
      courierPulseMarkerRef.current?.setLngLat([
        interpolated.lng,
        interpolated.lat,
      ]);
      courier2DMarkerRef.current?.setLngLat([
        interpolated.lng,
        interpolated.lat,
      ]);
      if (courier2DRotatorRef.current) {
        courier2DRotatorRef.current.style.transform = `rotate(${Math.round(interpolatedBearing)}deg)`;
      }
      mapRef.current?.triggerRepaint();

      if (progress < 1) {
        lerpFrameRef.current = window.requestAnimationFrame(tick);
      } else {
        lerpFrameRef.current = null;
        isMovingRef.current = false;
        currentAnimatedCoordsRef.current = to;
        currentAnimatedBearingRef.current = computedBearing;
        mapRef.current?.triggerRepaint();
      }
    };

    lerpFrameRef.current = window.requestAnimationFrame(tick);

    if (phase === 2 && autoFollowRef.current) {
      const movedMeters = calculateHaversineDistanceKm(from, to) * 1000;
      mapRef.current.easeTo({
        center: [to.lng, to.lat],
        ...(movedMeters > 10 ? { bearing: computedBearing * 0.35 } : {}),
        pitch: 58,
        duration: 1100,
      });
    }

    return () => {
      if (lerpFrameRef.current !== null) {
        window.cancelAnimationFrame(lerpFrameRef.current);
        lerpFrameRef.current = null;
      }
      isMovingRef.current = false;
    };
  }, [
    activeCourier,
    courierCoords,
    courierHeading,
    customerCoords,
    showCourierMarker,
    phase,
    prefersReducedMotion,
  ]);

  const handleRecenterCourier = () => {
    setAutoFollow(true);
    if (mapRef.current) {
      mapRef.current.easeTo({
        center: [activeCourier.lng, activeCourier.lat],
        zoom: 16.2,
        pitch: 58,
        duration: 650,
      });
    }
  };

  return (
    <div
      className={`chescoffe-map isolate relative z-0 w-full ${heightClassName} overflow-hidden ${
        isNightMode ? 'bg-[#0F172A]' : 'bg-[#F5F7F6]'
      }`}
    >
      <div ref={containerRef} className="w-full h-full" />

      <div
        className={`pointer-events-none absolute bottom-3 right-3 z-10 backdrop-blur-md border rounded-full px-3 py-1.5 flex items-center gap-2.5 text-[11px] font-medium ${
          isNightMode
            ? 'bg-slate-900/85 border-white/15 text-slate-200'
            : 'bg-white/90 border-black/8 text-[#4B5563]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-sm border border-[#0A1410] bg-white inline-block" />
          Outlet
        </span>
        {showCourierMarker && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#10B981] inline-block" />
            {renderMode3D ? 'Kurir 3D' : 'Kurir'}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#003D29] inline-block" />
          Home
        </span>
      </div>

      <AnimatePresence>
        {showCourierMarker && !autoFollow && (
          <motion.button
            key="recenter-mapbox-btn"
            type="button"
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            transition={RESPONSIVE_SPRING}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            onClick={handleRecenterCourier}
            data-testid="btn-recenter-courier"
            className="absolute bottom-4 left-4 z-20 glass-light rounded-full h-10 px-4 text-xs font-bold text-[#003D29] hover:bg-white transition-colors shadow-[0_8px_22px_rgba(0,61,41,0.18)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Crosshair className="w-4 h-4" strokeWidth={2} />
            <span>Ikuti Kurir</span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Smooth 60 FPS RAF-interpolated Leaflet courier marker (1200ms lerp + shortest-arc bearing rotation + radar pulse)
 * Eliminates coordinate teleporting when RTDB updates arrive on Leaflet fallback.
 */
function SmoothLeafletCourierMarker({
  targetCoords,
  targetHeading,
  customerCoords,
  onFrameCoords,
}: {
  targetCoords: Coordinates;
  targetHeading: number | null;
  customerCoords: Coordinates;
  onFrameCoords?: (coords: Coordinates) => void;
}) {
  const prefersReducedMotion = useSafeReducedMotion();
  const markerRef = useRef<L.Marker | null>(null);
  const currentCoordsRef = useRef<Coordinates>(targetCoords);
  const currentBearingRef = useRef<number>(
    typeof targetHeading === 'number' && Number.isFinite(targetHeading)
      ? targetHeading
      : calculateBearingDegrees(targetCoords, customerCoords)
  );
  const rafRef = useRef<number | null>(null);
  const [initialPosition] = useState<[number, number]>(() => [
    targetCoords.lat,
    targetCoords.lng,
  ]);

  const courierIcon = useMemo(
    () =>
      L.divIcon({
        className: 'chescoffe-courier-raf-marker',
        html: `<div style="position:relative;width:56px;height:56px;display:flex;align-items:center;justify-content:center;pointer-events:none;">
          <span class="chescoffe-radar-ring" style="position:absolute;inset:4px;border-radius:9999px;background:rgba(16,185,129,0.24);border:1.5px solid rgba(0,61,41,0.5);"></span>
          <span class="chescoffe-radar-ring-delayed" style="position:absolute;inset:4px;border-radius:9999px;background:rgba(0,61,41,0.12);border:1.5px solid rgba(16,185,129,0.35);"></span>
          <div data-courier-rotator="true" style="position:relative;z-index:2;width:42px;height:42px;border-radius:9999px;background:#003D29;border:2.5px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 5px 16px rgba(0,43,29,0.42);transform:rotate(0deg);will-change:transform;">
            <span style="position:absolute;top:-7px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid #003D29;"></span>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="18.5" cy="17.5" r="3.5"/><circle cx="5.5" cy="17.5" r="3.5"/><circle cx="15" cy="5" r="1"/><path d="M12 17.5V14l-3-3 4-3 2 3h2"/>
            </svg>
          </div>
        </div>`,
        iconSize: [56, 56],
        iconAnchor: [28, 28],
      }),
    []
  );

  useEffect(() => {
    const marker = markerRef.current;
    if (!marker) return;

    const applyVisualState = (coords: Coordinates, bearingDeg: number) => {
      marker.setLatLng([coords.lat, coords.lng]);
      const el = marker.getElement();
      const rotator = el?.querySelector(
        '[data-courier-rotator="true"]'
      ) as HTMLDivElement | null;
      if (rotator) {
        rotator.style.transform = `rotate(${Math.round(bearingDeg)}deg)`;
      }
      onFrameCoords?.(coords);
    };

    const from = currentCoordsRef.current;
    const to = targetCoords;
    const fromBearing = currentBearingRef.current;
    const toBearing =
      typeof targetHeading === 'number' && Number.isFinite(targetHeading)
        ? targetHeading
        : hasSignificantMovement(from, to)
          ? calculateBearingDegrees(from, to)
          : fromBearing;

    if (prefersReducedMotion || !hasSignificantMovement(from, to, 0.000005)) {
      currentCoordsRef.current = to;
      currentBearingRef.current = toBearing;
      applyVisualState(to, toBearing);
      return;
    }

    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const startMs = performance.now();
    const step = (now: number) => {
      const progress = (now - startMs) / COURIER_LERP_DURATION_MS;
      const nextCoords = lerpCoordinates(from, to, progress);
      const nextBearing = lerpAngleDegrees(fromBearing, toBearing, progress);
      currentCoordsRef.current = nextCoords;
      currentBearingRef.current = nextBearing;
      applyVisualState(nextCoords, nextBearing);

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        currentCoordsRef.current = to;
        currentBearingRef.current = toBearing;
        applyVisualState(to, toBearing);
      }
    };

    rafRef.current = window.requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [targetCoords, targetHeading, prefersReducedMotion, onFrameCoords]);

  return (
    <Marker
      ref={markerRef}
      position={initialPosition}
      icon={courierIcon}
      zIndexOffset={650}
      interactive={false}
    />
  );
}

function AutoFitBounds({
  customerCoords,
  courierCoords,
  autoFollow,
}: {
  customerCoords: Coordinates;
  courierCoords: Coordinates | null;
  autoFollow: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    if (!autoFollow) return;
    const points: [number, number][] = [
      [OUTLET_LAT, OUTLET_LNG],
      [customerCoords.lat, customerCoords.lng],
    ];
    if (courierCoords) {
      points.push([courierCoords.lat, courierCoords.lng]);
    }
    const bounds = L.latLngBounds(points);
    map.fitBounds(bounds, {
      padding: [52, 52],
      maxZoom: 16,
      animate: true,
    });
  }, [
    map,
    autoFollow,
    customerCoords.lat,
    customerCoords.lng,
    courierCoords?.lat,
    courierCoords?.lng,
    courierCoords,
  ]);

  return null;
}

function LeafletDragListener({
  onManualDrag,
}: {
  onManualDrag: () => void;
}) {
  const map = useMap();
  useEffect(() => {
    map.on('dragstart', onManualDrag);
    return () => {
      map.off('dragstart', onManualDrag);
    };
  }, [map, onManualDrag]);
  return null;
}

function LeafletLiveTrackingCanvas({
  customerCoords,
  courierCoords,
  courierHeading = null,
  showCourierMarker = true,
  phase = 0,
  heightClassName = 'h-[360px] lg:h-[480px]',
}: LiveTrackingMapCanvasProps) {
  const prefersReducedMotion = useSafeReducedMotion();
  const [autoFollow, setAutoFollow] = useState(true);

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
        html: `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;">
          <span style="padding:2px 7px;border-radius:9999px;background:#0A1410;color:#FFFFFF;font-size:9px;font-weight:800;letter-spacing:0.08em;box-shadow:0 2px 8px rgba(10,20,16,0.24);">HOME</span>
          <div style="width:36px;height:36px;border-radius:9999px;background:#003D29;border:2.5px solid #FFFFFF;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,61,41,0.36);">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
            </svg>
          </div>
        </div>`,
        iconSize: [44, 54],
        iconAnchor: [22, 50],
      }),
    []
  );

  const targetCourierCoords: Coordinates = useMemo(
    () =>
      courierCoords ?? {
        lat: OUTLET_LAT,
        lng: OUTLET_LNG,
      },
    [courierCoords]
  );

  const routeLine: [number, number][] = showCourierMarker
    ? [
        [targetCourierCoords.lat, targetCourierCoords.lng],
        [customerCoords.lat, customerCoords.lng],
      ]
    : [
        [OUTLET_LAT, OUTLET_LNG],
        [customerCoords.lat, customerCoords.lng],
      ];

  return (
    <div
      className={`chescoffe-map isolate relative z-0 w-full ${heightClassName} overflow-hidden bg-[#F5F7F6]`}
    >
      <MapContainer
        center={[targetCourierCoords.lat, targetCourierCoords.lng]}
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

        {/* Crisp white casing + bold Forest Green route line toward HOME pin */}
        <Polyline
          positions={routeLine}
          pathOptions={{
            color: '#FFFFFF',
            weight: 8.5,
            opacity: 0.9,
          }}
        />
        <Polyline
          positions={routeLine}
          pathOptions={{
            color: '#003D29',
            weight: 5,
            opacity: 0.94,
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
          <SmoothLeafletCourierMarker
            targetCoords={targetCourierCoords}
            targetHeading={courierHeading}
            customerCoords={customerCoords}
          />
        )}

        <LeafletDragListener onManualDrag={() => setAutoFollow(false)} />

        <AutoFitBounds
          customerCoords={customerCoords}
          courierCoords={showCourierMarker ? courierCoords : null}
          autoFollow={autoFollow}
        />
      </MapContainer>

      <div className="pointer-events-none absolute bottom-3 right-3 z-[400] bg-white/95 border border-black/8 rounded-full px-3 py-1.5 flex items-center gap-2.5 text-[11px] font-medium text-[#4B5563] shadow-xs">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-sm border border-[#0A1410] bg-white inline-block" />
          Outlet
        </span>
        {showCourierMarker && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#10B981] inline-block" />
            Kurir
          </span>
        )}
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#003D29] inline-block" />
          Home
        </span>
      </div>

      <AnimatePresence>
        {showCourierMarker && !autoFollow && (
          <motion.button
            key="recenter-leaflet-btn"
            type="button"
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            transition={RESPONSIVE_SPRING}
            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
            onClick={() => setAutoFollow(true)}
            data-testid="btn-recenter-courier"
            className="absolute bottom-4 left-4 z-[450] glass-light rounded-full h-10 px-4 text-xs font-bold text-[#003D29] hover:bg-white transition-colors shadow-[0_8px_22px_rgba(0,61,41,0.18)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Crosshair className="w-4 h-4" strokeWidth={2} />
            <span>Ikuti Kurir</span>
          </motion.button>
        )}
      </AnimatePresence>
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
