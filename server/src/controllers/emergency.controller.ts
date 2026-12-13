import { Request, Response } from 'express';
import { SessionStatus, NotificationChannel, NotificationStatus } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import crypto from 'crypto';
import prisma from '../lib/prisma';
import {
  activeEmergencyCache,
  contactsCache,
  historyCache,
  profileCache,
  publicProfileCache,
} from '../lib/cache';
import {
  findNearestPoliceStations,
  getCachedPoliceSync,
  PoliceLookupResult,
} from '../lib/police';

const SERVER_PORT = process.env.PORT || 3000;

interface RadarTrailPoint {
  latitude: number;
  longitude: number;
  accuracy?: number;
  speed?: number;
  heading?: number;
  batteryLevel?: number;
  timestamp: string;
}

interface LiveRadarState {
  userId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number | null;
  heading: number | null;
  batteryLevel: number;
  updatedAt: string;
  trail: RadarTrailPoint[];
}

// Real-time in-memory radar telemetry cache (enables live location tracing even before SOS is triggered)
const liveRadarStore = new Map<string, LiveRadarState>();
let latestActiveRadarUserId: string | null = null;

function hasMovedEnough(lat1: number, lng1: number, lat2: number, lng2: number): boolean {
  return Math.abs(lat1 - lat2) > 0.000015 || Math.abs(lng1 - lng2) > 0.000015;
}

function getPublicBaseUrl(req?: Request): string {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const host = req?.get('host');
  if (host) return `${req?.protocol || 'https'}://${host}`;
  return `http://localhost:${SERVER_PORT}`;
}

async function resolvePoliceWithTimeout(lat?: number, lng?: number, timeoutMs = 2200): Promise<PoliceLookupResult | null> {
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  const cached = getCachedPoliceSync(lat, lng);
  if (cached) return cached;
  try {
    return await Promise.race([
      findNearestPoliceStations(lat, lng),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
  } catch (e) {
    return null;
  }
}

export const getNearestPolice = async (req: Request, res: Response) => {
  try {
    const lat = parseFloat(String(req.query.lat || ''));
    const lng = parseFloat(String(req.query.lng || ''));
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ message: 'Valid lat and lng query parameters are required' });
    }
    const result = await findNearestPoliceStations(lat, lng);
    res.json(result);
  } catch (error) {
    console.error('Nearest police lookup error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

function buildGuardianWhatsAppMessage(params: {
  victimName: string;
  contactName: string;
  relationship: string;
  lat?: number;
  lng?: number;
  battery: number;
  trackingLink: string;
  bloodGroup?: string | null;
  medicalNotes?: string | null;
  policeInfo?: PoliceLookupResult | null;
}): string {
  const rel = (params.relationship || '').toLowerCase();
  const isParent = /(mother|mom|father|dad|parent|maa|mummy|papa)/.test(rel);
  const relationPhrase = isParent ? 'aapki beti / beta' : 'aapke relative / close contact';
  const greeting = params.contactName ? `${params.contactName}, ` : '';
  const mapsLink =
    params.lat && params.lng ? `https://maps.google.com/?q=${params.lat},${params.lng}` : 'Location pending';

  const lines = [
    `🚨 *URGENT EMERGENCY SOS — SafePulse*`,
    `${greeting}${relationPhrase} *${params.victimName}* ne abhi *SOS* dabaya hai aur unhe turant madad ki zaroorat hai!`,
    ``,
    `📍 *Google Maps Location:* ${mapsLink}`,
    `🛰️ *Live Tracking Map:* ${params.trackingLink}`,
    `🔋 *Battery:* ${params.battery}%`,
    `🩸 *Blood Group:* ${params.bloodGroup || 'Not specified'}`,
    `🩺 *Medical Notes:* ${params.medicalNotes || 'None'}`,
  ];

  const primaryPolice = params.policeInfo?.nearest;
  const phonePolice = params.policeInfo?.nearestWithPhone;
  if (primaryPolice) {
    lines.push(``);
    lines.push(`🚓 *Nearest Police Station:* ${primaryPolice.name} (${primaryPolice.distanceKm} km away)`);
    if (primaryPolice.phone) {
      lines.push(`📞 *Station Phone:* ${primaryPolice.phone}`);
    } else if (phonePolice?.phone) {
      lines.push(`📞 *Regional Police Phone:* ${phonePolice.phone} (${phonePolice.name}, ${phonePolice.distanceKm} km)`);
    } else {
      lines.push(`📞 *Police Helpline:* 112 / 1091`);
    }
    lines.push(`🗺️ *Police Station Map:* ${primaryPolice.mapsUrl}`);
  }

  lines.push(``);
  lines.push(`⚠️ Please turant call karein ya nearest police / 112 ko alert karein.`);
  return lines.join('\n');
}

// Helper to notify all emergency contacts and guardians using cached contacts + single batch insert
async function notifyEmergencyContacts(
  session: any,
  user: any,
  locationData?: {
    lat?: number;
    lng?: number;
    battery?: number;
    baseUrl?: string;
    contactsOverride?: any[];
    policeInfo?: PoliceLookupResult | null;
  }
) {
  try {
    let contacts = locationData?.contactsOverride || contactsCache.get(session.userId);
    if (!contacts) {
      contacts = await prisma.emergencyContact.findMany({
        where: { userId: session.userId },
        orderBy: { priority: 'asc' },
      });
      contactsCache.set(session.userId, contacts);
    }

    const userName = user?.profile?.fullName || user?.fullName || user?.email || 'A SafePulse User';
    const bloodGroup = user?.profile?.emergencyBloodGroup || user?.emergencyBloodGroup;
    const medicalNotes = user?.profile?.medicalNotes || user?.medicalNotes;
    const lat = locationData?.lat || session.lastLatitude;
    const lng = locationData?.lng || session.lastLongitude;
    const battery = locationData?.battery ?? session.batteryLevel ?? 85;
    const baseUrl = locationData?.baseUrl || `http://localhost:${SERVER_PORT}`;
    const trackingLink = `${baseUrl}/track/${session.id}`;
    const policeInfo =
      locationData?.policeInfo !== undefined ? locationData.policeInfo : await resolvePoliceWithTimeout(lat, lng, 1800);

    const now = new Date();
    const batchRows: any[] = [];
    const notifications: any[] = [];

    for (const contact of contacts) {
      const channel = (contact.notificationPreference || NotificationChannel.SMS) as NotificationChannel;
      const recipientWhatsapp = contact.whatsappNumber || contact.phone;
      const message = buildGuardianWhatsAppMessage({
        victimName: userName,
        contactName: contact.name,
        relationship: contact.relationship,
        lat,
        lng,
        battery,
        trackingLink,
        bloodGroup,
        medicalNotes,
        policeInfo,
      });

      batchRows.push({
        userId: session.userId,
        emergencySessionId: session.id,
        recipientContactId: contact.id,
        channel,
        status: NotificationStatus.SENT,
        message,
        sentAt: now,
      });

      notifications.push({
        recipientContactId: contact.id,
        channel,
        status: NotificationStatus.SENT,
        message,
        sentAt: now,
        recipientName: contact.name,
        recipientPhone: contact.phone,
        recipientWhatsapp,
        relationship: contact.relationship,
        whatsappMessage: message,
      });
    }

    if (batchRows.length > 0) {
      await prisma.notification.createMany({ data: batchRows });
    }

    return notifications;
  } catch (error) {
    console.error('Error notifying emergency contacts:', error);
    return [];
  }
}

export const instantSos = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const userId = req.user.id;
    const { emergencyType, latitude, longitude, accuracy, batteryLevel } = req.body;
    const lat = latitude ? parseFloat(latitude) : undefined;
    const lng = longitude ? parseFloat(longitude) : undefined;
    const acc = accuracy ? parseFloat(accuracy) : 10;
    const bat = batteryLevel !== undefined && batteryLevel !== null ? parseInt(batteryLevel, 10) : 85;
    const now = new Date();

    const cachedProfile = profileCache.get(userId);
    const cachedContacts = contactsCache.get(userId);

    const [session, dbProfile, dbContacts] = await Promise.all([
      prisma.emergencySession.create({
        data: {
          userId,
          status: SessionStatus.ACTIVE,
          emergencyType: emergencyType || 'RAPID_PANIC_SOS',
          activatedAt: now,
          lastLatitude: lat,
          lastLongitude: lng,
          lastLocationAccuracy: acc,
          lastLocationAt: now,
          batteryLevel: Number.isFinite(bat) ? bat : 85,
          ...(lat && lng
            ? {
                locationUpdates: {
                  create: {
                    latitude: lat,
                    longitude: lng,
                    accuracy: acc,
                    batteryLevel: Number.isFinite(bat) ? bat : 85,
                  },
                },
              }
            : {}),
        },
      }),
      cachedProfile
        ? Promise.resolve(null)
        : prisma.profile.findUnique({ where: { userId }, include: { user: true } }),
      cachedContacts
        ? Promise.resolve(null)
        : prisma.emergencyContact.findMany({ where: { userId }, orderBy: { priority: 'asc' } }),
    ]);

    const profileObj = cachedProfile || dbProfile;
    const contacts = cachedContacts || dbContacts || [];
    if (!cachedProfile && dbProfile) profileCache.set(userId, dbProfile);
    if (!cachedContacts && dbContacts) contactsCache.set(userId, dbContacts);

    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const baseUrl = getPublicBaseUrl(req);
    const policeInfo = await resolvePoliceWithTimeout(lat, lng, 2200);

    const [, notifications] = await Promise.all([
      prisma.emergencyAccessToken.create({
        data: {
          emergencySessionId: session.id,
          tokenHash,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      }),
      notifyEmergencyContacts(
        session,
        { email: req.user.email, profile: profileObj },
        { lat, lng, battery: session.batteryLevel ?? 85, baseUrl, contactsOverride: contacts, policeInfo }
      ),
    ]);

    const trackingUrl = `${baseUrl}/track/${session.id}`;
    activeEmergencyCache.set(userId, {
      active: {
        ...session,
        notifications,
        trackingUrl,
        policeInfo,
      },
    });
    historyCache.invalidate(userId);

    res.status(201).json({
      sessionId: session.id,
      accessToken: token,
      session,
      trackingUrl,
      policeInfo,
      notificationsDispatched: notifications.length,
      notifications,
    });
  } catch (error) {
    console.error('Instant SOS error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const triggerEmergency = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { emergencyType, latitude, longitude, accuracy, batteryLevel } = req.body;

    // Start the emergency session
    const session = await prisma.emergencySession.create({
      data: {
        userId: req.user.id,
        status: SessionStatus.ACTIVATING,
        emergencyType: emergencyType || 'PANIC_SOS',
        lastLatitude: latitude ? parseFloat(latitude) : undefined,
        lastLongitude: longitude ? parseFloat(longitude) : undefined,
        lastLocationAccuracy: accuracy ? parseFloat(accuracy) : undefined,
        lastLocationAt: new Date(),
        batteryLevel: batteryLevel ? parseInt(batteryLevel, 10) : undefined,
      },
    });

    // Generate a secure temporary access token for guardians
    const token = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

    await prisma.emergencyAccessToken.create({
      data: {
        emergencySessionId: session.id,
        tokenHash,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24 hours
      },
    });

    activeEmergencyCache.invalidate(req.user.id);
    historyCache.invalidate(req.user.id);

    res.status(201).json({
      sessionId: session.id,
      accessToken: token,
      session,
    });
  } catch (error) {
    console.error('Trigger emergency error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const activateEmergency = async (req: Request, res: Response) => {
  try {
    const { sessionId, latitude, longitude, accuracy, batteryLevel } = req.body;

    if (!sessionId) {
      return res.status(400).json({ message: 'Session ID is required' });
    }

    const currentSession = await prisma.emergencySession.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          include: { profile: true },
        },
      },
    });

    if (!currentSession) {
      return res.status(404).json({ message: 'Session not found' });
    }

    const session = await prisma.emergencySession.update({
      where: { id: sessionId },
      data: {
        status: SessionStatus.ACTIVE,
        activatedAt: new Date(),
        lastLatitude: latitude ? parseFloat(latitude) : currentSession.lastLatitude,
        lastLongitude: longitude ? parseFloat(longitude) : currentSession.lastLongitude,
        lastLocationAccuracy: accuracy ? parseFloat(accuracy) : currentSession.lastLocationAccuracy,
        lastLocationAt: new Date(),
        batteryLevel: batteryLevel ? parseInt(batteryLevel, 10) : currentSession.batteryLevel,
      },
      include: {
        user: {
          include: { profile: true },
        },
      },
    });

    // Record initial location update if provided
    if (session.lastLatitude && session.lastLongitude) {
      await prisma.locationUpdate.create({
        data: {
          emergencySessionId: session.id,
          latitude: session.lastLatitude,
          longitude: session.lastLongitude,
          accuracy: session.lastLocationAccuracy || 10,
          batteryLevel: session.batteryLevel || 85,
        },
      });
    }

    const baseUrl = getPublicBaseUrl(req);
    const policeInfo = await resolvePoliceWithTimeout(
      session.lastLatitude || undefined,
      session.lastLongitude || undefined,
      2200
    );
    // Automatically notify parents & emergency contacts!
    const notifications = await notifyEmergencyContacts(session, session.user, {
      lat: session.lastLatitude || undefined,
      lng: session.lastLongitude || undefined,
      battery: session.batteryLevel || undefined,
      baseUrl,
      policeInfo,
    });

    const payload = {
      session,
      trackingUrl: `${baseUrl}/track/${session.id}`,
      policeInfo,
      notificationsDispatched: notifications.length,
      notifications,
    };

    activeEmergencyCache.set(session.userId, {
      active: { ...session, notifications, trackingUrl: payload.trackingUrl },
    });
    historyCache.invalidate(session.userId);

    res.json(payload);
  } catch (error) {
    console.error('Activate emergency error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateLocation = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { sessionId, latitude, longitude, accuracy, speed, heading, batteryLevel } = req.body;

    let session = null;
    if (sessionId && sessionId !== 'demo') {
      session = await prisma.emergencySession.findUnique({
        where: { id: sessionId },
      });
    } else {
      session = await prisma.emergencySession.findFirst({
        where: { userId: req.user.id },
        orderBy: { startedAt: 'desc' },
      });
    }

    if (!session || (session.userId !== req.user.id && req.user.role !== 'ADMIN')) {
      return res.status(404).json({ message: 'Emergency session not found' });
    }

    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ message: 'Valid latitude and longitude are required' });
    }

    // Update session's last known location
    const updatedSession = await prisma.emergencySession.update({
      where: { id: session.id },
      data: {
        lastLatitude: lat,
        lastLongitude: lng,
        lastLocationAccuracy: accuracy ? parseFloat(accuracy) : null,
        lastLocationAt: new Date(),
        batteryLevel: batteryLevel ? parseInt(batteryLevel, 10) : session.batteryLevel,
      },
    });

    // Only append a new breadcrumb row if user moved or last point is > 15s old
    const lastBreadcrumb = await prisma.locationUpdate.findFirst({
      where: { emergencySessionId: session.id },
      orderBy: { timestamp: 'desc' },
    });
    const shouldInsertBreadcrumb =
      !lastBreadcrumb ||
      hasMovedEnough(lastBreadcrumb.latitude, lastBreadcrumb.longitude, lat, lng) ||
      Date.now() - new Date(lastBreadcrumb.timestamp).getTime() > 15000;

    let update = lastBreadcrumb;
    if (shouldInsertBreadcrumb) {
      update = await prisma.locationUpdate.create({
        data: {
          emergencySessionId: session.id,
          latitude: lat,
          longitude: lng,
          accuracy: accuracy ? parseFloat(accuracy) : null,
          speed: speed ? parseFloat(speed) : null,
          heading: heading ? parseFloat(heading) : null,
          batteryLevel: batteryLevel ? parseInt(batteryLevel, 10) : null,
        },
      });
    }

    res.json({ update, session: updatedSession });
  } catch (error) {
    console.error('Update location error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Continuous live radar telemetry ping (updates live map before AND during emergency)
export const radarPing = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { latitude, longitude, accuracy, speed, heading, batteryLevel, sessionId, resetTrail } = req.body;
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ message: 'Valid latitude and longitude are required' });
    }

    const acc = Number.isFinite(parseFloat(accuracy)) ? parseFloat(accuracy) : 5;
    const bat = Number.isFinite(parseInt(batteryLevel, 10)) ? parseInt(batteryLevel, 10) : 85;
    const spd = Number.isFinite(parseFloat(speed)) ? parseFloat(speed) : null;
    const hdg = Number.isFinite(parseFloat(heading)) ? parseFloat(heading) : null;
    const nowIso = new Date().toISOString();

    let existing = liveRadarStore.get(req.user.id);
    if (!existing || resetTrail) {
      existing = {
        userId: req.user.id,
        latitude: lat,
        longitude: lng,
        accuracy: acc,
        speed: spd,
        heading: hdg,
        batteryLevel: bat,
        updatedAt: nowIso,
        trail: [{ latitude: lat, longitude: lng, accuracy: acc, speed: spd ?? undefined, heading: hdg ?? undefined, batteryLevel: bat, timestamp: nowIso }],
      };
    } else {
      const prevPt = existing.trail[existing.trail.length - 1];
      if (!prevPt || hasMovedEnough(prevPt.latitude, prevPt.longitude, lat, lng)) {
        existing.trail.push({
          latitude: lat,
          longitude: lng,
          accuracy: acc,
          speed: spd ?? undefined,
          heading: hdg ?? undefined,
          batteryLevel: bat,
          timestamp: nowIso,
        });
        if (existing.trail.length > 250) {
          existing.trail = existing.trail.slice(-250);
        }
      }
      existing.latitude = lat;
      existing.longitude = lng;
      existing.accuracy = acc;
      existing.speed = spd;
      existing.heading = hdg;
      existing.batteryLevel = bat;
      existing.updatedAt = nowIso;
    }

    liveRadarStore.set(req.user.id, existing);
    latestActiveRadarUserId = req.user.id;

    // Also persist to any active session (or user's latest demo session when streaming)
    let targetSession = null;
    if (sessionId && sessionId !== 'demo' && !String(sessionId).startsWith('live-')) {
      targetSession = await prisma.emergencySession.findUnique({ where: { id: sessionId } });
    } else {
      targetSession = await prisma.emergencySession.findFirst({
        where: { userId: req.user.id, status: { in: [SessionStatus.ACTIVE, SessionStatus.ACTIVATING] } },
        orderBy: { startedAt: 'desc' },
      });
    }

    if (targetSession && targetSession.userId === req.user.id) {
      await prisma.emergencySession.update({
        where: { id: targetSession.id },
        data: {
          lastLatitude: lat,
          lastLongitude: lng,
          lastLocationAccuracy: acc,
          lastLocationAt: new Date(),
          batteryLevel: bat,
        },
      });
      const lastDbPt = await prisma.locationUpdate.findFirst({
        where: { emergencySessionId: targetSession.id },
        orderBy: { timestamp: 'desc' },
      });
      if (!lastDbPt || hasMovedEnough(lastDbPt.latitude, lastDbPt.longitude, lat, lng)) {
        await prisma.locationUpdate.create({
          data: {
            emergencySessionId: targetSession.id,
            latitude: lat,
            longitude: lng,
            accuracy: acc,
            speed: spd,
            heading: hdg,
            batteryLevel: bat,
          },
        });
      }
    }

    res.json({ ok: true, radar: existing, syncedSessionId: targetSession?.id || null });
  } catch (error) {
    console.error('Radar ping error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const getActiveEmergency = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const cached = activeEmergencyCache.get(req.user.id);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached.active);
    }

    const activeSession = await prisma.emergencySession.findFirst({
      where: {
        userId: req.user.id,
        status: { in: [SessionStatus.ACTIVE, SessionStatus.ACTIVATING] },
      },
      orderBy: { startedAt: 'desc' },
      include: {
        locationUpdates: {
          orderBy: { timestamp: 'desc' },
          take: 10,
        },
      },
    });

    if (!activeSession) {
      activeEmergencyCache.set(req.user.id, { active: null });
      res.setHeader('X-Cache', 'MISS');
      return res.json(null);
    }

    const notifications = await prisma.notification.findMany({
      where: { emergencySessionId: activeSession.id },
      orderBy: { createdAt: 'desc' },
    });

    const activePayload = {
      ...activeSession,
      notifications,
      trackingUrl: `${getPublicBaseUrl(req)}/track/${activeSession.id}`,
    };
    activeEmergencyCache.set(req.user.id, { active: activePayload });
    res.setHeader('X-Cache', 'MISS');
    res.json(activePayload);
  } catch (error) {
    console.error('Get active emergency error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const resolveEmergency = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { sessionId } = req.body;

    const session = await prisma.emergencySession.findUnique({
      where: { id: sessionId },
      include: { user: { include: { profile: true } } },
    });

    if (!session) {
      return res.status(404).json({ message: 'Session not found' });
    }

    // Only user or authorized guardian can resolve
    const isGuardian = await prisma.guardianChildRelationship.findFirst({
      where: {
        guardianId: req.user.id,
        childId: session.userId,
        status: 'ACTIVE',
      },
    });

    if (session.userId !== req.user.id && !isGuardian) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const updatedSession = await prisma.emergencySession.update({
      where: { id: sessionId },
      data: {
        status: SessionStatus.RESOLVED,
        endedAt: new Date(),
      },
    });

    activeEmergencyCache.set(session.userId, { active: null });
    historyCache.invalidate(session.userId);

    // Notify contacts that the user is now SAFE in one batch write!
    let contacts = contactsCache.get(session.userId);
    if (!contacts) {
      contacts = await prisma.emergencyContact.findMany({
        where: { userId: session.userId },
      });
      contactsCache.set(session.userId, contacts);
    }
    const userName = session.user.profile?.fullName || 'User';
    if (contacts.length > 0) {
      await prisma.notification.createMany({
        data: contacts.map((c: any) => ({
          userId: session.userId,
          emergencySessionId: session.id,
          recipientContactId: c.id,
          channel: (c.notificationPreference || NotificationChannel.SMS) as NotificationChannel,
          status: NotificationStatus.SENT,
          message: `✅ SAFE ALERT: ${userName} has marked themselves as SAFE. The emergency situation is now resolved.`,
          sentAt: new Date(),
        })),
      });
    }

    res.json(updatedSession);
  } catch (error) {
    console.error('Resolve emergency error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const cancelEmergency = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { sessionId } = req.body;

    const session = await prisma.emergencySession.findUnique({
      where: { id: sessionId },
    });

    if (!session || session.userId !== req.user.id) {
      return res.status(403).json({ message: 'Forbidden' });
    }

    const updatedSession = await prisma.emergencySession.update({
      where: { id: sessionId },
      data: { status: SessionStatus.CANCELLED, endedAt: new Date() },
    });

    activeEmergencyCache.set(session.userId, { active: null });
    historyCache.invalidate(session.userId);

    res.json(updatedSession);
  } catch (error) {
    console.error('Cancel emergency error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const getEmergencyHistory = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const cached = historyCache.get(req.user.id);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    const sessions = await prisma.emergencySession.findMany({
      where: { userId: req.user.id },
      orderBy: { startedAt: 'desc' },
      take: 30,
      select: {
        id: true,
        status: true,
        emergencyType: true,
        startedAt: true,
        endedAt: true,
        lastLatitude: true,
        lastLongitude: true,
        batteryLevel: true,
      },
    });

    historyCache.set(req.user.id, sessions);
    res.setHeader('X-Cache', 'MISS');
    res.json(sessions);
  } catch (error) {
    console.error('Get history error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Public endpoint for Guardians to view live emergency status without auth login
export const getPublicEmergencyStatus = async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.sessionId as string;

    // 1. Live Radar mode for any user (even before triggering SOS): /track/live-<userId>
    if (sessionId.startsWith('live-')) {
      const targetUserId = sessionId.slice(5);
      let user = publicProfileCache.get(targetUserId);
      if (!user) {
        user = await prisma.user.findUnique({
          where: { id: targetUserId },
          select: { id: true, email: true, phone: true, profile: true },
        });
        if (user) publicProfileCache.set(targetUserId, user);
      }
      if (!user) {
        return res.status(404).json({ message: 'User not found for live tracking' });
      }

      const cachedActive = activeEmergencyCache.get(targetUserId);
      let activeSess = cachedActive ? cachedActive.active : undefined;
      if (activeSess === undefined) {
        activeSess = await prisma.emergencySession.findFirst({
          where: { userId: targetUserId, status: { in: [SessionStatus.ACTIVE, SessionStatus.ACTIVATING] } },
          orderBy: { startedAt: 'desc' },
          include: { locationUpdates: { orderBy: { timestamp: 'asc' } } },
        });
      }

      const radar = liveRadarStore.get(targetUserId);

      if (activeSess) {
        const activeLat = radar ? radar.latitude : activeSess.lastLatitude;
        const activeLng = radar ? radar.longitude : activeSess.lastLongitude;
        const [notifications, policeInfo] = await Promise.all([
          prisma.notification.findMany({
            where: { emergencySessionId: activeSess.id },
            orderBy: { createdAt: 'desc' },
          }),
          resolvePoliceWithTimeout(activeLat || undefined, activeLng || undefined, 2500),
        ]);
        return res.json({
          session: {
            ...activeSess,
            lastLatitude: activeLat,
            lastLongitude: activeLng,
            lastLocationAccuracy: radar ? radar.accuracy : activeSess.lastLocationAccuracy,
            lastLocationAt: radar ? radar.updatedAt : activeSess.lastLocationAt,
            batteryLevel: radar ? radar.batteryLevel : activeSess.batteryLevel,
          },
          user,
          profile: user.profile,
          locationUpdates: activeSess.locationUpdates.length > 0 ? activeSess.locationUpdates : (radar?.trail || []),
          notifications,
          policeInfo,
        });
      }

      const fallbackLat = radar?.latitude ?? 28.5450;
      const fallbackLng = radar?.longitude ?? 77.1926;
      const [notifications, policeInfo] = await Promise.all([
        prisma.notification.findMany({
          where: { userId: targetUserId },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        resolvePoliceWithTimeout(fallbackLat, fallbackLng, 2500),
      ]);

      return res.json({
        session: {
          id: sessionId,
          userId: targetUserId,
          status: 'LIVE_RADAR',
          emergencyType: 'STANDBY_LIVE_WATCH',
          startedAt: radar?.updatedAt || new Date().toISOString(),
          lastLatitude: fallbackLat,
          lastLongitude: fallbackLng,
          lastLocationAccuracy: radar?.accuracy || 5,
          lastLocationAt: radar?.updatedAt || new Date().toISOString(),
          batteryLevel: radar?.batteryLevel || 85,
        },
        user,
        profile: user.profile,
        locationUpdates: radar?.trail || [{ latitude: fallbackLat, longitude: fallbackLng, timestamp: new Date().toISOString() }],
        notifications,
        policeInfo,
      });
    }

    let session = null;
    if (sessionId === 'demo') {
      session = await prisma.emergencySession.findFirst({
        orderBy: { startedAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              phone: true,
              profile: true,
            },
          },
          locationUpdates: {
            orderBy: { timestamp: 'asc' },
          },
        },
      });
    } else {
      session = await prisma.emergencySession.findUnique({
        where: { id: sessionId },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              phone: true,
              profile: true,
            },
          },
          locationUpdates: {
            orderBy: { timestamp: 'asc' },
          },
        },
      });
    }

    if (!session) {
      return res.status(404).json({ message: 'Emergency session not found' });
    }

    // For 'demo' or active sessions, merge any fresher live radar pings so Guardians see live walks immediately
    const radarForUser =
      liveRadarStore.get(session.userId) ||
      (sessionId === 'demo' && latestActiveRadarUserId ? liveRadarStore.get(latestActiveRadarUserId) : undefined);

    let mergedSession = session as any;
    let mergedUpdates = session.locationUpdates as any[];

    if (radarForUser) {
      const dbTime = session.lastLocationAt ? new Date(session.lastLocationAt).getTime() : 0;
      const radarTime = new Date(radarForUser.updatedAt).getTime();
      if (radarTime >= dbTime) {
        mergedSession = {
          ...session,
          lastLatitude: radarForUser.latitude,
          lastLongitude: radarForUser.longitude,
          lastLocationAccuracy: radarForUser.accuracy,
          lastLocationAt: radarForUser.updatedAt,
          batteryLevel: radarForUser.batteryLevel,
        };
        if (radarForUser.trail.length > 0 && (sessionId === 'demo' || mergedUpdates.length === 0)) {
          mergedUpdates = radarForUser.trail;
        }
      }
    }

    const [notifications, policeInfo] = await Promise.all([
      prisma.notification.findMany({
        where: { emergencySessionId: session.id },
        orderBy: { createdAt: 'desc' },
      }),
      resolvePoliceWithTimeout(
        mergedSession.lastLatitude ? Number(mergedSession.lastLatitude) : undefined,
        mergedSession.lastLongitude ? Number(mergedSession.lastLongitude) : undefined,
        2500
      ),
    ]);

    res.json({
      session: mergedSession,
      user: session.user,
      profile: session.user.profile,
      locationUpdates: mergedUpdates,
      notifications,
      policeInfo,
    });
  } catch (error) {
    console.error('Get public emergency status error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

// Test alert endpoint so user can showcase immediate notification dispatch during the presentation
export const testAlert = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { profile: true, contacts: true },
    });

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const userName = user.profile?.fullName || 'SafePulse User';
    const notifications = [];

    for (const contact of user.contacts) {
      const message = `🔔 TEST EMERGENCY ALERT: SafePulse system test for ${userName}. If this were a real emergency, you would receive real-time GPS coordinates and live audio/location tracking link. System is active & working!`;
      const notif = await prisma.notification.create({
        data: {
          userId: user.id,
          recipientContactId: contact.id,
          channel: contact.notificationPreference || NotificationChannel.SMS,
          status: NotificationStatus.SENT,
          message,
          sentAt: new Date(),
        },
      });
      notifications.push({
        ...notif,
        contactName: contact.name,
        contactPhone: contact.phone,
      });
      console.log(`🧪 [TEST ALERT] Dispatched to ${contact.name} (${contact.phone})`);
    }

    res.json({
      message: `Test alert dispatched to ${user.contacts.length} emergency contacts`,
      contactsCount: user.contacts.length,
      notifications,
    });
  } catch (error) {
    console.error('Test alert error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};
