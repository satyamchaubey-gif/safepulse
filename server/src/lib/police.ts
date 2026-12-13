import { policeCache } from './cache';

export interface PoliceStationInfo {
  name: string;
  address: string;
  phone: string | null;
  dialPhone: string | null;
  latitude: number;
  longitude: number;
  distanceKm: number;
  mapsUrl: string;
}

export interface PoliceLookupResult {
  nearest: PoliceStationInfo | null;
  nearestWithPhone: PoliceStationInfo | null;
  stations: PoliceStationInfo[];
  emergencyNumber: string;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function extractPhoneFields(rawPhone?: string | null): { phone: string | null; dialPhone: string | null } {
  if (!rawPhone || typeof rawPhone !== 'string') return { phone: null, dialPhone: null };
  const parts = rawPhone
    .split(/[;,\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (!parts.length) return { phone: null, dialPhone: null };
  const primary = parts[0].replace(/[^+\d]/g, '');
  return {
    phone: parts.slice(0, 2).join(', '),
    dialPhone: primary.length >= 3 ? primary : null,
  };
}

function getCacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}

export function getCachedPoliceSync(lat?: number | null, lng?: number | null): PoliceLookupResult | null {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return policeCache.get(getCacheKey(lat, lng));
}

async function queryNominatimPolice(lat: number, lng: number, radiusDeg: number, limit = 25): Promise<PoliceStationInfo[]> {
  const left = (lng - radiusDeg).toFixed(5);
  const right = (lng + radiusDeg).toFixed(5);
  const top = (lat + radiusDeg).toFixed(5);
  const bottom = (lat - radiusDeg).toFixed(5);
  const url =
    `https://nominatim.openstreetmap.org/search?format=json&q=police&limit=${limit}` +
    `&bounded=1&viewbox=${left},${top},${right},${bottom}&extratags=1&addressdetails=1`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'SafePulseGuardian/1.1 (women-safety-tracker)',
      Accept: 'application/json',
    },
    signal: AbortSignal.timeout(4500),
  });
  if (!res.ok) return [];
  const items: any[] = await res.json();
  if (!Array.isArray(items)) return [];

  return items
    .map((x) => {
      const sLat = parseFloat(x.lat);
      const sLng = parseFloat(x.lon);
      if (!Number.isFinite(sLat) || !Number.isFinite(sLng)) return null;
      const rawPhone =
        x.extratags?.phone ||
        x.extratags?.['contact:phone'] ||
        x.extratags?.['contact:mobile'] ||
        x.extratags?.mobile ||
        null;
      const { phone, dialPhone } = extractPhoneFields(rawPhone);
      const rawName = (x.name || '').trim();
      const firstSeg = String(x.display_name || '').split(',')[0].trim();
      const name =
        rawName && rawName.toLowerCase() !== 'police'
          ? rawName
          : firstSeg && firstSeg.toLowerCase() !== 'police'
            ? firstSeg
            : 'Nearest Police Station';
      const dist = Math.round(haversineKm(lat, lng, sLat, sLng) * 100) / 100;
      return {
        name,
        address: String(x.display_name || '').split(',').slice(0, 4).join(', ').trim(),
        phone,
        dialPhone,
        latitude: sLat,
        longitude: sLng,
        distanceKm: dist,
        mapsUrl: `https://maps.google.com/?q=${sLat},${sLng}`,
      } as PoliceStationInfo;
    })
    .filter((x): x is PoliceStationInfo => Boolean(x));
}

async function queryPhotonPolice(lat: number, lng: number): Promise<PoliceStationInfo[]> {
  const url = `https://photon.komoot.io/api/?q=police&lat=${lat}&lon=${lng}&limit=6&osm_tag=amenity:police`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!res.ok) return [];
  const data: any = await res.json();
  const features: any[] = Array.isArray(data?.features) ? data.features : [];
  return features
    .map((f) => {
      const coords = f?.geometry?.coordinates;
      const sLng = Number(coords?.[0]);
      const sLat = Number(coords?.[1]);
      if (!Number.isFinite(sLat) || !Number.isFinite(sLng)) return null;
      const props = f.properties || {};
      const name = props.name || 'Police Station';
      const addrParts = [props.street, props.district, props.city || props.county, props.state].filter(Boolean);
      const dist = Math.round(haversineKm(lat, lng, sLat, sLng) * 100) / 100;
      return {
        name,
        address: addrParts.join(', ') || 'Nearby Police Post',
        phone: null,
        dialPhone: null,
        latitude: sLat,
        longitude: sLng,
        distanceKm: dist,
        mapsUrl: `https://maps.google.com/?q=${sLat},${sLng}`,
      } as PoliceStationInfo;
    })
    .filter((x): x is PoliceStationInfo => Boolean(x));
}

export async function findNearestPoliceStations(lat: number, lng: number): Promise<PoliceLookupResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { nearest: null, nearestWithPhone: null, stations: [], emergencyNumber: '112' };
  }

  const key = getCacheKey(lat, lng);
  const cached = policeCache.get(key);
  if (cached) return cached;

  let stations: PoliceStationInfo[] = [];
  try {
    stations = await queryNominatimPolice(lat, lng, 0.06, 25);
    if (!stations.some((s) => s.phone)) {
      const wider = await queryNominatimPolice(lat, lng, 0.14, 25);
      if (wider.length > 0) stations = [...stations, ...wider];
    }
  } catch (e) {}

  if (!stations.length) {
    try {
      stations = await queryPhotonPolice(lat, lng);
    } catch (e) {}
  }

  const deduped = new Map<string, PoliceStationInfo>();
  for (const s of stations) {
    const k = `${s.name.toLowerCase()}:${s.latitude.toFixed(3)},${s.longitude.toFixed(3)}`;
    if (!deduped.has(k)) deduped.set(k, s);
  }

  const sorted = Array.from(deduped.values()).sort((a, b) => a.distanceKm - b.distanceKm);
  const nearest = sorted[0] || null;
  const nearestWithPhone = sorted.find((s) => Boolean(s.phone)) || null;

  const result: PoliceLookupResult = {
    nearest,
    nearestWithPhone,
    stations: sorted.slice(0, 4),
    emergencyNumber: '112',
  };

  if (sorted.length > 0) {
    policeCache.set(key, result);
  }
  return result;
}
