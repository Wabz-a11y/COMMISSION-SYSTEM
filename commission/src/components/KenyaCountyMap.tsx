import React, { useEffect, useRef, useState } from 'react';
import { formatKes } from '../api/client';

export interface CountyMapDatum {
  county: string;
  count: number;
  activeCount: number;
  resolvedCount: number;
  claimedKes: number;
  recoveredKes: number;
  topCategory: string;
}

interface KenyaCountyMapProps {
  countyData: CountyMapDatum[];
  selectedCounty: string;
  theme: 'light' | 'dark';
  onSelectCounty: (county: string) => void;
}

type MapBasemapStyle = 'standard' | 'satellite' | 'terrain';

// Accurate GPS coordinates (lat, lng) for all 47 Kenyan Counties
export const KENYA_COUNTY_COORDS: Record<string, [number, number]> = {
  nairobi: [-1.2921, 36.8219],
  mombasa: [-4.0435, 39.6682],
  kisumu: [-0.0917, 34.768],
  nakuru: [-0.3031, 36.08],
  kiambu: [-1.1714, 36.8356],
  'uasin gishu': [0.5143, 35.2698],
  eldoret: [0.5143, 35.2698],
  machakos: [-1.5177, 37.2634],
  kajiado: [-1.8524, 36.7768],
  kilifi: [-3.6305, 39.8499],
  kwale: [-4.1737, 39.4521],
  nyeri: [-0.4197, 36.9553],
  meru: [0.0463, 37.6559],
  "murang'a": [-0.7167, 37.15],
  muranga: [-0.7167, 37.15],
  kakamega: [0.2827, 34.7519],
  bungoma: [0.5635, 34.5606],
  busia: [0.4608, 34.1115],
  siaya: [-0.0607, 34.2881],
  kisii: [-0.6817, 34.7667],
  nyamira: [-0.5633, 34.9358],
  kericho: [-0.3677, 35.2831],
  bomet: [-0.7813, 35.3416],
  narok: [-1.0808, 35.8711],
  laikipia: [0.3606, 36.7819],
  nyandarua: [-0.1804, 36.523],
  kirinyaga: [-0.4989, 37.2803],
  embu: [-0.5388, 37.4596],
  'tharaka-nithi': [-0.2965, 37.7238],
  'tharaka nithi': [-0.2965, 37.7238],
  kitui: [-1.367, 38.0106],
  makueni: [-1.8041, 37.6203],
  garissa: [-0.4536, 39.6401],
  wajir: [1.7471, 40.0573],
  mandera: [3.9366, 41.867],
  marsabit: [2.3284, 37.9899],
  isiolo: [0.3556, 37.5833],
  samburu: [1.2155, 36.9541],
  turkana: [3.1167, 35.6],
  'west pokot': [1.2389, 35.1119],
  'trans-nzoia': [1.0187, 35.0023],
  'trans nzoia': [1.0187, 35.0023],
  'elgeyo-marakwet': [0.8061, 35.5082],
  'elgeyo marakwet': [0.8061, 35.5082],
  nandi: [0.1836, 35.1269],
  baringo: [0.4667, 35.9667],
  vihiga: [0.0768, 34.7222],
  'homa bay': [-0.5273, 34.4571],
  homabay: [-0.5273, 34.4571],
  migori: [-1.0634, 34.4731],
  lamu: [-2.2696, 40.9006],
  'tana river': [-1.5, 40.0],
  'taita-taveta': [-3.3161, 38.485],
  'taita taveta': [-3.3161, 38.485]
};

// Simplified accurate Kenya national border polygon (lat, lng)
const KENYA_BORDER_POLYGON: [number, number][] = [
  [4.62, 35.93],
  [4.45, 36.3],
  [4.35, 37.25],
  [3.92, 38.1],
  [3.52, 39.05],
  [3.96, 40.75],
  [4.2, 41.88],
  [3.93, 41.89],
  [2.82, 41.0],
  [0.98, 41.0],
  [-1.66, 41.56],
  [-2.27, 40.95],
  [-2.62, 40.25],
  [-3.22, 40.13],
  [-3.65, 39.88],
  [-4.06, 39.68],
  [-4.68, 39.21],
  [-4.45, 38.75],
  [-3.68, 37.68],
  [-3.08, 37.6],
  [-2.85, 37.3],
  [-2.5, 36.8],
  [-2.05, 36.02],
  [-1.6, 35.15],
  [-1.0, 34.08],
  [-0.25, 34.05],
  [0.12, 33.92],
  [0.48, 34.08],
  [1.12, 34.55],
  [1.82, 35.02],
  [2.6, 34.9],
  [3.55, 34.62],
  [4.22, 34.02],
  [4.62, 35.0],
  [4.62, 35.93]
];

const KENYA_BOUNDS: [[number, number], [number, number]] = [
  [-4.85, 33.75],
  [4.85, 42.05]
];

const EAST_AFRICA_MAX_BOUNDS: [[number, number], [number, number]] = [
  [-6.8, 31.2],
  [6.8, 44.5]
];

export const resolveKenyaCoords = (countyName: string): [number, number] | null => {
  const cleaned = (countyName || '')
    .trim()
    .toLowerCase()
    .replace(/\bcounty\b/g, '')
    .replace(/\bcity\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  if (KENYA_COUNTY_COORDS[cleaned]) return KENYA_COUNTY_COORDS[cleaned];
  for (const [key, coords] of Object.entries(KENYA_COUNTY_COORDS)) {
    if (cleaned.includes(key) || key.includes(cleaned)) {
      return coords;
    }
  }
  return null;
};

declare global {
  interface Window {
    L?: any;
  }
}

const escapeHtml = (val: string): string =>
  (val || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export const KenyaCountyMap: React.FC<KenyaCountyMapProps> = ({
  countyData,
  selectedCounty,
  theme,
  onSelectCounty
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const baseLayerGroupRef = useRef<any>(null);
  const borderLayerRef = useRef<any>(null);
  const markersLayerRef = useRef<any>(null);
  const [basemapStyle, setBasemapStyle] = useState<MapBasemapStyle>('standard');
  const [leafletReady, setLeafletReady] = useState<boolean>(() => Boolean(typeof window !== 'undefined' && window.L));

  // Wait briefly for deferred Leaflet script to attach to window.L
  useEffect(() => {
    if (leafletReady) return;
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (window.L) {
        setLeafletReady(true);
        clearInterval(timer);
      } else if (attempts > 40) {
        clearInterval(timer);
      }
    }, 150);
    return () => clearInterval(timer);
  }, [leafletReady]);

  // Initialize Leaflet map once with crisp viewport bounds & ResizeObserver
  useEffect(() => {
    if (!leafletReady || !containerRef.current || mapRef.current) return;
    const L = window.L;
    const map = L.map(containerRef.current, {
      center: [0.1, 37.9],
      zoom: 6,
      minZoom: 5.5,
      maxZoom: 15,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      scrollWheelZoom: true,
      maxBounds: EAST_AFRICA_MAX_BOUNDS,
      maxBoundsViscosity: 0.75,
      preferCanvas: true
    });

    map.fitBounds(KENYA_BOUNDS, { padding: [18, 18] });

    mapRef.current = map;
    baseLayerGroupRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      ro.observe(containerRef.current);
    }

    return () => {
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      baseLayerGroupRef.current = null;
      borderLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, [leafletReady]);

  // Crisp @2x HiDPI Basemap switcher (CARTO Voyager / Dark Matter / Esri Satellite + Labels / Esri Topo)
  useEffect(() => {
    if (!leafletReady || !mapRef.current || !baseLayerGroupRef.current) return;
    const L = window.L;
    const baseGroup = baseLayerGroupRef.current;
    baseGroup.clearLayers();

    const tilePane = mapRef.current.getPane?.('tilePane') as HTMLElement | undefined;
    if (tilePane) {
      tilePane.style.filter = 'none';
    }

    if (basemapStyle === 'standard') {
      const url =
        theme === 'dark'
          ? 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png'
          : 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
      L.tileLayer(url, {
        attribution: '&copy; OpenStreetMap &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 19,
        detectRetina: true
      }).addTo(baseGroup);
    } else if (basemapStyle === 'satellite') {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Imagery &copy; Esri &mdash; Labels &copy; CARTO',
          maxZoom: 18,
          detectRetina: true
        }
      ).addTo(baseGroup);
      L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_only_labels/{z}/{x}/{y}{r}.png', {
        subdomains: 'abcd',
        maxZoom: 19,
        detectRetina: true,
        pane: 'overlayPane'
      }).addTo(baseGroup);
    } else {
      L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: 'Tiles &copy; Esri &mdash; World Topographic',
          maxZoom: 18,
          detectRetina: true
        }
      ).addTo(baseGroup);
    }

    // Crisp Kenya National Boundary highlight
    if (borderLayerRef.current) {
      mapRef.current.removeLayer(borderLayerRef.current);
    }
    const borderColor =
      basemapStyle === 'satellite'
        ? '#f3b562'
        : theme === 'dark' && basemapStyle === 'standard'
          ? '#e59238'
          : '#94510d';

    borderLayerRef.current = L.polygon(KENYA_BORDER_POLYGON, {
      color: borderColor,
      weight: 2,
      opacity: 0.72,
      dashArray: '5 4',
      fillColor: borderColor,
      fillOpacity: basemapStyle === 'satellite' ? 0.04 : 0.045,
      interactive: false
    }).addTo(mapRef.current);
  }, [leafletReady, theme, basemapStyle]);

  // Plot proportional heat-footprint circles & precision-anchored county markers
  useEffect(() => {
    if (!leafletReady || !mapRef.current || !markersLayerRef.current) return;
    const L = window.L;
    const layer = markersLayerRef.current;
    layer.clearLayers();

    const maxCount = Math.max(1, ...countyData.map((d) => d.count));

    countyData.forEach((datum) => {
      const coords = resolveKenyaCoords(datum.county);
      if (!coords) return;

      const isSelected = selectedCounty !== 'ALL' && selectedCounty.toLowerCase() === datum.county.toLowerCase();
      const ratio = datum.count / maxCount;
      const isHotspot = !isSelected && ratio >= 0.7 && datum.count > 1;
      const accentColor = isSelected ? '#15803d' : isHotspot ? '#b91c1c' : '#94510d';

      // Soft radial volume footprint on the map surface
      const radiusMeters = Math.round(16000 + ratio * 34000);
      L.circle(coords, {
        radius: radiusMeters,
        color: accentColor,
        weight: isSelected ? 2 : 1.25,
        opacity: isSelected ? 0.8 : 0.45,
        fillColor: accentColor,
        fillOpacity: isSelected ? 0.24 : 0.14,
        interactive: false
      }).addTo(layer);

      // Anchor dot at exact county coordinates
      L.circleMarker(coords, {
        radius: isSelected ? 5 : 3.5,
        color: '#ffffff',
        weight: 2,
        fillColor: accentColor,
        fillOpacity: 1,
        interactive: false
      }).addTo(layer);

      const safeName = escapeHtml(datum.county);
      const safeCategory = escapeHtml(datum.topCategory);
      const pulseClass = isSelected || isHotspot ? 'acc-map-pin-pulse' : '';

      const icon = L.divIcon({
        className: 'acc-kenya-pin-wrapper',
        html: `
          <div class="acc-map-pin ${isSelected ? 'selected' : ''} ${pulseClass}" style="--pin-color:${accentColor};">
            <span class="acc-map-pin-count">${datum.count}</span>
            <span class="acc-map-pin-name">${safeName}</span>
            <span class="acc-map-pin-tip"></span>
          </div>
        `,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });

      const marker = L.marker(coords, {
        icon,
        zIndexOffset: isSelected ? 900 : isHotspot ? 500 : 100
      }).addTo(layer);

      marker.bindTooltip(
        `<strong>${safeName} County</strong> &bull; ${datum.count} complaint${datum.count === 1 ? '' : 's'} (${datum.activeCount} active)`,
        { direction: 'top', offset: [0, -34], className: 'acc-map-tooltip' }
      );

      marker.bindPopup(
        `
        <div class="acc-map-popup">
          <div class="acc-map-popup-header">
            <span class="acc-map-popup-title">${safeName} County</span>
            <span class="acc-map-popup-badge" style="background:${accentColor};">${datum.count}</span>
          </div>
          <div class="acc-map-popup-stats">
            <div><span>Active</span><strong>${datum.activeCount}</strong></div>
            <div><span>Closed</span><strong>${datum.resolvedCount}</strong></div>
          </div>
          <div class="acc-map-popup-row"><span>Claimed:</span><strong>${formatKes(datum.claimedKes)}</strong></div>
          <div class="acc-map-popup-row"><span>Recovered:</span><strong>${formatKes(datum.recoveredKes)}</strong></div>
          <div class="acc-map-popup-cat">Top Issue: ${safeCategory}</div>
        </div>
        `,
        { offset: [0, -28], className: 'acc-map-popup-shell', maxWidth: 250 }
      );

      marker.on('click', () => {
        onSelectCounty(isSelected ? 'ALL' : datum.county);
      });
    });

    if (selectedCounty !== 'ALL') {
      const targetCoords = resolveKenyaCoords(selectedCounty);
      if (targetCoords) {
        mapRef.current.flyTo(targetCoords, 8.5, { duration: 0.65 });
      }
    }
  }, [leafletReady, countyData, selectedCounty, onSelectCounty]);

  const handleResetView = () => {
    onSelectCounty('ALL');
    if (mapRef.current) {
      mapRef.current.flyToBounds(KENYA_BOUNDS, { padding: [18, 18], duration: 0.6 });
    }
  };

  const handleFitActive = () => {
    if (!mapRef.current || !window.L) return;
    const pts = countyData
      .map((d) => resolveKenyaCoords(d.county))
      .filter((c): c is [number, number] => Boolean(c));
    if (pts.length === 0) {
      handleResetView();
      return;
    }
    if (pts.length === 1) {
      mapRef.current.flyTo(pts[0], 8.5, { duration: 0.6 });
      return;
    }
    const bounds = window.L.latLngBounds(pts);
    mapRef.current.flyToBounds(bounds, { padding: [48, 48], maxZoom: 9, duration: 0.6 });
  };

  const mappedCount = countyData.filter((d) => Boolean(resolveKenyaCoords(d.county))).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
            <i className="fa-solid fa-map-location-dot" style={{ color: 'var(--acc-accent)', marginRight: '7px' }}></i>
            Kenya National Complaints Map ({mappedCount} Active {mappedCount === 1 ? 'County' : 'Counties'})
          </div>
          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            High-resolution interactive map — click any county pin to inspect metrics &amp; filter the report
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {mappedCount > 0 && (
            <button
              type="button"
              className="action-btn-secondary"
              onClick={handleFitActive}
              style={{ padding: '5px 10px', fontSize: '0.72rem' }}
              title="Zoom to fit all active county pins"
            >
              <i className="fa-solid fa-expand"></i>
              <span>Focus Active</span>
            </button>
          )}
          <button
            type="button"
            className="action-btn-secondary"
            onClick={handleResetView}
            style={{ padding: '5px 10px', fontSize: '0.72rem' }}
            title="Reset view to all of Kenya"
          >
            <i className="fa-solid fa-crosshairs"></i>
            <span>Reset Kenya</span>
          </button>
        </div>
      </div>

      <div
        className="acc-kenya-map-frame"
        style={{
          position: 'relative',
          width: '100%',
          height: '470px',
          borderRadius: '14px',
          overflow: 'hidden',
          border: '1px solid var(--acc-accent-border)',
          background: theme === 'dark' ? '#141210' : '#eaf2f8',
          boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.06)'
        }}
      >
        <div ref={containerRef} style={{ width: '100%', height: '100%', zIndex: 1 }} />

        {/* Floating Basemap Style Switcher */}
        <div className="acc-map-style-switcher" role="group" aria-label="Map style">
          {(
            [
              { id: 'standard', label: 'Map', icon: 'fa-solid fa-map' },
              { id: 'satellite', label: 'Satellite', icon: 'fa-solid fa-satellite' },
              { id: 'terrain', label: 'Terrain', icon: 'fa-solid fa-mountain' }
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setBasemapStyle(s.id)}
              className={`acc-map-style-btn ${basemapStyle === s.id ? 'active' : ''}`}
            >
              <i className={s.icon}></i>
              <span>{s.label}</span>
            </button>
          ))}
        </div>

        {/* Floating Glass Legend */}
        <div className="acc-map-floating-legend">
          <span className="acc-map-legend-item">
            <span className="acc-map-legend-dot" style={{ background: '#94510d' }} />
            Active County
          </span>
          <span className="acc-map-legend-item">
            <span className="acc-map-legend-dot" style={{ background: '#b91c1c' }} />
            Hotspot
          </span>
          <span className="acc-map-legend-item">
            <span className="acc-map-legend-dot" style={{ background: '#15803d' }} />
            Selected
          </span>
          {selectedCounty !== 'ALL' && (
            <span className="pill-tag green" style={{ fontSize: '0.66rem', padding: '2px 7px' }}>
              {selectedCounty}
            </span>
          )}
        </div>

        {!leafletReady && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              fontSize: '0.84rem',
              gap: '8px',
              background: 'var(--subtle-surface)'
            }}
          >
            <i className="fa-solid fa-spinner fa-spin"></i>
            <span>Loading high-resolution Kenya map...</span>
          </div>
        )}
      </div>
    </div>
  );
};
