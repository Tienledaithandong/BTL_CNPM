import { useEffect, useMemo, useRef, useState } from 'react';
import type { HubView } from './client';
import { conditionForHub } from './hub-condition';

type GoogleMapProps = {
  hubs: HubView[];
  selected: string;
  onSelect: (id: string) => void;
};

type MapState = 'loading' | 'ready' | 'fallback' | 'error';

type MarkerRecord = {
  marker: google.maps.marker.AdvancedMarkerElement;
  listener: google.maps.MapsEventListener;
  onKeyDown: (event: KeyboardEvent) => void;
};

const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ?? '';
const mapId = import.meta.env.VITE_GOOGLE_MAPS_MAP_ID?.trim() || 'DEMO_MAP_ID';
const defaultCenter = { lat: 10.8764, lng: 106.8044 };
const conditionColors = {
  normal: '#16a34a',
  risk: '#d97706',
  overloaded: '#dc2626',
  offline: '#64748b',
} as const;

function mapLink(hub: HubView) {
  const query = encodeURIComponent(`${hub.location.lat},${hub.location.lng}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

function mapEmbed(hub: HubView | undefined) {
  const location = hub?.location ?? defaultCenter;
  const query = encodeURIComponent(`${location.lat},${location.lng}`);
  return `https://www.google.com/maps?q=${query}&z=${hub ? 17 : 15}&output=embed&hl=vi`;
}

function statusText(hub: HubView) {
  if (hub.stale) return 'Mất cập nhật';
  return `${hub.availableVehicles} xe khả dụng · ${hub.availableSlots} chỗ đỗ trống`;
}

function markerLabel(hub: HubView) {
  return hub.stale ? '–' : String(hub.availableVehicles);
}

function infoContent(hub: HubView) {
  const wrapper = document.createElement('div');
  wrapper.className = 'google-map-info';

  const title = document.createElement('strong');
  title.textContent = hub.name;
  const status = document.createElement('span');
  status.textContent = statusText(hub);
  const link = document.createElement('a');
  link.href = mapLink(hub);
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = 'Mở trong Google Maps';
  wrapper.append(title, status, link);
  return wrapper;
}

function HubMapFallback({ hubs, selected }: Pick<GoogleMapProps, 'hubs' | 'selected'>) {
  const current = hubs.find((hub) => hub.id === selected) ?? hubs[0];
  if (!current) return <div className="map-empty muted">Chưa có vị trí Hub để hiển thị.</div>;
  return <div className="google-map-fallback">
    <div className="google-map-frame">
      <iframe
        key={current.id}
        title={`Google Maps - ${current.name}`}
        src={mapEmbed(current)}
        loading="lazy"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
    <div className="google-map-fallback-bar">
      <div><strong>{current.name}</strong><span>{statusText(current)}</span></div>
      <a href={mapLink(current)} target="_blank" rel="noreferrer">Mở trong Google Maps</a>
    </div>
  </div>;
}

function GoogleHubMap({ hubs, selected, onSelect }: GoogleMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const infoRef = useRef<google.maps.InfoWindow | null>(null);
  const markersRef = useRef<Map<string, MarkerRecord>>(new Map());
  const fittedHubIdsRef = useRef('');
  const selectRef = useRef(onSelect);
  const hubsRef = useRef(hubs);
  const [state, setState] = useState<MapState>(apiKey ? 'loading' : 'fallback');
  const validHubs = useMemo(() => hubs.filter((hub) => Number.isFinite(hub.location?.lat) && Number.isFinite(hub.location?.lng)), [hubs]);

  selectRef.current = onSelect;
  hubsRef.current = hubs;

  useEffect(() => {
    if (!apiKey || !containerRef.current) return;
    let cancelled = false;
    const element = containerRef.current;

    async function load() {
      try {
        const { setOptions, importLibrary } = await import('@googlemaps/js-api-loader');
        setOptions({ key: apiKey, v: 'weekly', language: 'vi', region: 'VN' });
        const [{ Map, InfoWindow }, { LatLngBounds }, { AdvancedMarkerElement, PinElement }] = await Promise.all([
          importLibrary('maps'), importLibrary('core'), importLibrary('marker'),
        ]);
        if (cancelled) return;
        const map = new Map(element, {
          center: defaultCenter,
          zoom: 15,
          mapId,
          disableDefaultUI: true,
          zoomControl: true,
          fullscreenControl: true,
          gestureHandling: 'cooperative',
          clickableIcons: false,
          keyboardShortcuts: true,
          backgroundColor: '#e8eef7',
        });
        mapRef.current = map;
        infoRef.current = new InfoWindow({ maxWidth: 280 });
        setState('ready');
      } catch {
        if (!cancelled) setState('error');
      }
    }

    void load();
    return () => {
      cancelled = true;
      infoRef.current?.close();
      for (const { marker, listener, onKeyDown } of markersRef.current.values()) {
        listener.remove();
        marker.removeEventListener('keydown', onKeyDown);
        marker.map = null;
      }
      markersRef.current.clear();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (state !== 'ready' || !map) return;
    const bounds = new google.maps.LatLngBounds();
    const seen = new Set<string>();
    for (const hub of validHubs) {
      seen.add(hub.id);
      const condition = conditionForHub(hub);
      const position = hub.location;
      let record = markersRef.current.get(hub.id);
      if (!record) {
        const pin = new google.maps.marker.PinElement({
          background: conditionColors[condition],
          borderColor: '#ffffff',
          glyphColor: '#ffffff',
          glyphText: markerLabel(hub),
          scale: 1.05,
        });
        const marker = new google.maps.marker.AdvancedMarkerElement({
          map,
          position,
          title: `${hub.name}, ${statusText(hub)}`,
          content: pin.element,
          gmpClickable: true,
          zIndex: 1,
        });
        const open = () => {
          const currentHub = hubsRef.current.find(candidate => candidate.id === hub.id) ?? hub;
          selectRef.current(currentHub.id);
          const info = infoRef.current;
          if (!info) return;
          info.setContent(infoContent(currentHub));
          info.open({ map, anchor: marker, shouldFocus: false });
        };
        const listener = marker.addListener('gmp-click', open);
        const onKeyDown = (event: KeyboardEvent) => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); }
        };
        marker.addEventListener('keydown', onKeyDown);
        record = { marker, listener, onKeyDown };
        markersRef.current.set(hub.id, record);
      }
      record.marker.position = position;
      record.marker.title = `${hub.name}, ${statusText(hub)}`;
      record.marker.zIndex = hub.id === selected ? 3 : 1;
      record.marker.content = new google.maps.marker.PinElement({
        background: conditionColors[condition],
        borderColor: hub.id === selected ? '#1e3a8a' : '#ffffff',
        glyphColor: '#ffffff',
        glyphText: markerLabel(hub),
        scale: hub.id === selected ? 1.25 : 1.05,
      }).element;
      bounds.extend(position);
    }
    for (const [id, record] of markersRef.current) {
      if (seen.has(id)) continue;
      record.listener.remove();
      record.marker.removeEventListener('keydown', record.onKeyDown);
      record.marker.map = null;
      markersRef.current.delete(id);
    }
    const hubIds = validHubs.map((hub) => hub.id).join('|');
    if (hubIds !== fittedHubIdsRef.current) {
      fittedHubIdsRef.current = hubIds;
      if (validHubs.length === 1) {
        map.setCenter(validHubs[0].location);
        map.setZoom(16);
      } else if (validHubs.length > 1) {
        map.fitBounds(bounds, 64);
      }
    }
    const current = validHubs.find((hub) => hub.id === selected);
    if (current) {
      map.panTo(current.location);
      if ((map.getZoom() ?? 0) < 15) map.setZoom(16);
    }
  }, [state, selected, validHubs]);

  if (state === 'fallback' || state === 'error') {
    return <HubMapFallback hubs={hubs} selected={selected} />;
  }
  return <div className="google-map-frame">
    <div ref={containerRef} className="google-map-canvas" role="region" aria-label="Google Maps vị trí các Hub" />
    {state === 'loading' && <div className="google-map-loading" role="status">Đang tải Google Maps…</div>}
  </div>;
}

export function HubLocationsMap({ hubs, selected, onSelect }: GoogleMapProps) {
  return <div className="hub-locations-map">
    <GoogleHubMap hubs={hubs} selected={selected} onSelect={onSelect} />
  </div>;
}
