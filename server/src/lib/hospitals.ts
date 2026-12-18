import crypto from 'crypto';
import prisma from './prisma';

export interface PartnerHospitalInfo {
  id: string;
  name: string;
  providerType: string;
  phone: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  distanceKm: number | null;
  availableBeds: number;
  totalBeds: number;
  icuAvailable: number;
  emergencyBedsAvailable: number;
  ambulancesAvailable: number;
  hasAmbulance: boolean;
  isOnline: boolean;
  doctorsAvailable: number;
  mapsUrl: string | null;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * A short, human-readable SafeID. This is a self-issued identifier — NEVER a raw
 * Aadhaar number — so hospitals can trace a returning patient without us storing
 * government IDs. Example: SP-7F3K9Q2
 */
export function generateSafeId(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no confusing 0/O/1/I
  let out = '';
  for (let i = 0; i < 7; i++) {
    out += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return `SP-${out}`;
}

/**
 * Per-visit case code: SafeID + a letter for the Nth dispatch (A, B, C ... then A1, B1 ...).
 * visitIndex is 1-based (first dispatch => A).
 */
export function buildCaseCode(safeId: string, visitIndex: number): string {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const n = Math.max(1, visitIndex) - 1;
  const letter = letters[n % 26];
  const cycle = Math.floor(n / 26);
  return `${safeId}-${letter}${cycle > 0 ? cycle : ''}`;
}

function toInfo(h: any, lat?: number, lng?: number): PartnerHospitalInfo {
  const distanceKm =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    typeof h.latitude === 'number' &&
    typeof h.longitude === 'number'
      ? Math.round(haversineKm(lat, lng, h.latitude, h.longitude) * 100) / 100
      : null;

  const doctorsAvailable = Array.isArray(h.doctors)
    ? h.doctors.filter((d: any) => d.isAvailable).length
    : typeof h._count?.doctors === 'number'
      ? h._count.doctors
      : 0;

  return {
    id: h.id,
    name: h.name,
    providerType: h.providerType,
    phone: h.phone,
    address: h.address ?? null,
    latitude: h.latitude ?? null,
    longitude: h.longitude ?? null,
    distanceKm,
    availableBeds: h.availableBeds ?? 0,
    totalBeds: h.totalBeds ?? 0,
    icuAvailable: h.icuAvailable ?? 0,
    emergencyBedsAvailable: h.emergencyBedsAvailable ?? 0,
    ambulancesAvailable: h.ambulancesAvailable ?? 0,
    hasAmbulance: Boolean(h.hasAmbulance),
    isOnline: Boolean(h.isOnline),
    doctorsAvailable,
    mapsUrl:
      typeof h.latitude === 'number' && typeof h.longitude === 'number'
        ? `https://maps.google.com/?q=${h.latitude},${h.longitude}`
        : null,
  };
}

/**
 * Approved partner hospitals, optionally sorted by distance from a point.
 * This is the user-facing availability list — closed network only.
 */
export async function listApprovedPartners(opts?: {
  lat?: number;
  lng?: number;
  onlineOnly?: boolean;
  providerType?: string;
}): Promise<PartnerHospitalInfo[]> {
  const where: any = { status: 'APPROVED' };
  if (opts?.onlineOnly) where.isOnline = true;
  if (opts?.providerType) where.providerType = opts.providerType;

  const hospitals = await prisma.hospital.findMany({
    where,
    include: { doctors: { select: { isAvailable: true } } },
  });

  const list = hospitals.map((h) => toInfo(h, opts?.lat, opts?.lng));

  if (typeof opts?.lat === 'number' && typeof opts?.lng === 'number') {
    list.sort((a, b) => {
      if (a.distanceKm == null) return 1;
      if (b.distanceKm == null) return -1;
      return a.distanceKm - b.distanceKm;
    });
  } else {
    list.sort((a, b) => a.name.localeCompare(b.name));
  }
  return list;
}

/**
 * The single best partner to dispatch a medical emergency to: nearest APPROVED +
 * ONLINE partner that still has at least one bed or ambulance free. Falls back to
 * the nearest online partner if none have free capacity, and returns null if the
 * closed network has no reachable partner.
 */
export async function findBestPartnerForDispatch(
  lat: number,
  lng: number,
  maxDistanceKm = 50
): Promise<{ best: PartnerHospitalInfo | null; candidates: PartnerHospitalInfo[] }> {
  const partners = await listApprovedPartners({ lat, lng, onlineOnly: true });
  const reachable = partners.filter((p) => p.distanceKm == null || p.distanceKm <= maxDistanceKm);

  const withCapacity = reachable.filter(
    (p) => p.availableBeds > 0 || p.emergencyBedsAvailable > 0 || p.ambulancesAvailable > 0
  );

  const best = withCapacity[0] || reachable[0] || null;
  return { best, candidates: reachable.slice(0, 5) };
}
