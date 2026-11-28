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

export const KenyaCountyMap: React.FC<KenyaCountyMapProps> = ({
  countyData,
  selectedCounty,
  theme,
  onSelectCounty
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const tileLayerRef = useRef<any>(null);
  const markersLayerRef = useRef<any>(null);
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

  // Initialize Leaflet map once
  useEffect(() => {
    if (!leafletReady || !containerRef.current || mapRef.current) return;
    const L = window.L;
    const map = L.map(containerRef.current, {
      center: [-0.25, 37.65],
      zoom: 6,
      minZoom: 5,
      maxZoom: 13,
      zoomSnap: 1,
      zoomDelta: 1,
      scrollWheelZoom: true
    });
    mapRef.current = map;
    markersLayerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
  }, [leafletReady]);

  // Esri World Street Map at full native 1x label scale (detectRetina: false keeps city/county labels large & legible)
  useEffect(() => {
    if (!leafletReady || !mapRef.current) return;
    const L = window.L;
    if (tileLayerRef.current) {
      mapRef.current.removeLayer(tileLayerRef.current);
    }

    tileLayerRef.current = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; OpenStreetMap contributors',
        maxZoom: 18,
        maxNativeZoom: 18,
        detectRetina: false
      }
    ).addTo(mapRef.current);

    const tilePane = mapRef.current.getPane?.('tilePane') as HTMLElement | undefined;
    if (tilePane) {
      tilePane.style.filter =
        theme === 'dark' ? 'invert(100%) hue-rotate(180deg) brightness(92%) contrast(95%)' : 'none';
    }
  }, [leafletReady, theme]);

  // Plot numbered county pins whenever countyData or selectedCounty changes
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
      const size = Math.round(28 + ratio * 16);
      const bgColor = isSelected
        ? '#15803d'
        : ratio >= 0.7 && datum.count > 1
          ? '#b91c1c'
          : '#94510d';

      const safeName = datum.county.replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const icon = L.divIcon({
        className: 'acc-kenya-pin-wrapper',
        html: `<div style="
          display:inline-flex;
          align-items:center;
          gap:6px;
          background:${bgColor};
          color:#ffffff;
          padding:3px 9px 3px 4px;
          border-radius:999px;
          border:2px solid #ffffff;
          box-shadow:0 4px 12px rgba(0,0,0,0.36);
          cursor:pointer;
          white-space:nowrap;
          transform:${isSelected ? 'scale(1.08)' : 'scale(1)'};
        ">
          <span style="
            min-width:${Math.max(22, size - 6)}px;
            height:${Math.max(22, size - 6)}px;
            border-radius:999px;
            background:rgba(255,255,255,0.22);
            font-family:'JetBrains Mono',monospace;
            font-weight:800;
            font-size:12px;
            display:inline-flex;
            align-items:center;
            justify-content:center;
            padding:0 5px;
          ">${datum.count}</span>
          <span style="font-family:'Plus Jakarta Sans',sans-serif;font-weight:800;font-size:12px;letter-spacing:0.01em;">${safeName}</span>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [16, 16]
      });

      const marker = L.marker(coords, { icon }).addTo(layer);
      marker.bindTooltip(
        `<strong>${datum.county}</strong>: ${datum.count} complaint${datum.count === 1 ? '' : 's'}`,
        { direction: 'top', offset: [0, -Math.round(size / 2)] }
      );
      marker.bindPopup(`
        <div style="font-family:'Hanken Grotesk',sans-serif;min-width:190px;line-height:1.45;">
          <div style="font-weight:800;font-size:13px;color:#5c3a28;margin-bottom:4px;">${datum.county} County</div>
          <div style="font-size:12px;"><strong>Total Complaints:</strong> ${datum.count} (${datum.activeCount} active, ${datum.resolvedCount} closed)</div>
          <div style="font-size:12px;"><strong>Claimed:</strong> ${formatKes(datum.claimedKes)}</div>
          <div style="font-size:12px;"><strong>Recovered:</strong> ${formatKes(datum.recoveredKes)}</div>
          <div style="font-size:11px;color:#64748b;margin-top:4px;">Top Issue: ${datum.topCategory}</div>
        </div>
      `);
      marker.on('click', () => {
        onSelectCounty(isSelected ? 'ALL' : datum.county);
      });
    });

    if (selectedCounty !== 'ALL') {
      const targetCoords = resolveKenyaCoords(selectedCounty);
      if (targetCoords) {
        mapRef.current.flyTo(targetCoords, 8, { duration: 0.6 });
      }
    }
  }, [leafletReady, countyData, selectedCounty, onSelectCounty]);

  const handleResetView = () => {
    onSelectCounty('ALL');
    if (mapRef.current) {
      mapRef.current.flyTo([0.15, 37.85], 6, { duration: 0.5 });
    }
  };

  const mappedCount = countyData.filter((d) => Boolean(resolveKenyaCoords(d.county))).length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
        <div>
          <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--acc-brand-heading)' }}>
            <i className="fa-solid fa-map-location-dot" style={{ color: 'var(--acc-accent)', marginRight: '7px' }}></i>
            Kenya National Complaints Map ({mappedCount} Active {mappedCount === 1 ? 'County' : 'Counties'})
          </div>
          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
            Click any county pin to inspect complaint numbers and filter the report below
          </div>
        </div>
        <button
          type="button"
          className="action-btn-secondary"
          onClick={handleResetView}
          style={{ padding: '5px 11px', fontSize: '0.73rem' }}
        >
          <i className="fa-solid fa-crosshairs"></i>
          <span>Reset Kenya View</span>
        </button>
      </div>

      <div
        style={{
          position: 'relative',
          width: '100%',
          height: '410px',
          borderRadius: '12px',
          overflow: 'hidden',
          border: '1px solid var(--subtle-border)',
          background: 'var(--subtle-surface)'
        }}
      >
        <div ref={containerRef} style={{ width: '100%', height: '100%', zIndex: 1 }} />
        {!leafletReady && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              fontSize: '0.84rem',
              gap: '8px'
            }}
          >
            <i className="fa-solid fa-spinner fa-spin"></i>
            <span>Loading interactive Kenya map...</span>
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          fontSize: '0.73rem',
          color: 'var(--text-muted)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '999px', background: '#94510d', display: 'inline-block' }} />
            Active County
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '999px', background: '#b91c1c', display: 'inline-block' }} />
            High-Volume Hotspot
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ width: '10px', height: '10px', borderRadius: '999px', background: '#15803d', display: 'inline-block' }} />
            Selected County Filter
          </span>
        </div>
        {selectedCounty !== 'ALL' && (
          <span className="pill-tag green" style={{ fontSize: '0.7rem' }}>
            Filtered: {selectedCounty}
          </span>
        )}
      </div>
    </div>
  );
};
