import { Request, Response } from 'express';
import { CheckInStatus, NotificationChannel, NotificationStatus } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import { checkinsCache, contactsCache, profileCache } from '../lib/cache';

function getPublicBaseUrl(req?: Request): string {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const host = req?.get('host');
  if (host) return `${req?.protocol || 'https'}://${host}`;
  return `http://localhost:${process.env.PORT || 3000}`;
}

function buildCommuteWhatsAppMessage(params: {
  eventType: 'STARTED' | 'COMPLETED' | 'CANCELLED';
  userName: string;
  contactName: string;
  relationship: string;
  title: string;
  expectedArrival: Date;
  trackingUrl: string;
}): string {
  const rel = (params.relationship || '').toLowerCase();
  const isParent = /(mother|mom|father|dad|parent|maa|mummy|papa)/.test(rel);
  const relationPhrase = isParent ? 'aapki beti / beta' : 'aapke relative / close contact';
  const greeting = params.contactName ? `${params.contactName}, ` : '';
  const etaText = params.expectedArrival.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });

  if (params.eventType === 'STARTED') {
    return [
      `🚶 *Safe Arrival Watch Started — SafePulse*`,
      `${greeting}${relationPhrase} *${params.userName}* ne ek naya commute start kiya hai:`,
      ``,
      `📍 *Journey:* ${params.title}`,
      `⏱️ *Expected Safe Arrival:* ${etaText} IST`,
      `🛰️ *Live Tracking Map:* ${params.trackingUrl}`,
      ``,
      `Timer complete hone par safe confirmation mil jayega.`,
    ].join('\n');
  }

  if (params.eventType === 'COMPLETED') {
    return [
      `✅ *Safe Arrival Confirmed — SafePulse*`,
      `${greeting}${relationPhrase} *${params.userName}* safely pahunch gaye hain aur commute close kar diya hai!`,
      ``,
      `📍 *Journey:* ${params.title}`,
      `🛡️ Status: Safe & Check-In Completed`,
    ].join('\n');
  }

  return [
    `ℹ️ *Commute Watch Closed — SafePulse*`,
    `${greeting}${relationPhrase} *${params.userName}* ne apna commute watch (*${params.title}*) close kar diya hai.`,
  ].join('\n');
}

async function notifyCircleForCommute(
  req: Request,
  userId: string,
  checkIn: { id: string; title: string; expectedArrival: Date },
  eventType: 'STARTED' | 'COMPLETED' | 'CANCELLED'
) {
  try {
    let cachedProf = profileCache.get(userId);
    let cachedContacts = contactsCache.get(userId);

    const [userFromDb, contactsFromDb] = await Promise.all([
      cachedProf ? Promise.resolve(null) : prisma.user.findUnique({ where: { id: userId }, include: { profile: true } }),
      cachedContacts ? Promise.resolve(null) : prisma.emergencyContact.findMany({ where: { userId }, orderBy: { priority: 'asc' } }),
    ]);

    const userName = cachedProf?.fullName || userFromDb?.profile?.fullName || userFromDb?.email || 'SafePulse Member';
    const contacts = cachedContacts || contactsFromDb || [];
    if (!cachedContacts && contactsFromDb) contactsCache.set(userId, contactsFromDb);

    const trackingUrl = `${getPublicBaseUrl(req)}/track/live-${userId}`;
    const now = new Date();
    const batchRows: any[] = [];
    const notifications: any[] = [];

    for (const contact of contacts) {
      const channel = (contact.notificationPreference || NotificationChannel.SMS) as NotificationChannel;
      const recipientWhatsapp = contact.whatsappNumber || contact.phone;
      const message = buildCommuteWhatsAppMessage({
        eventType,
        userName,
        contactName: contact.name,
        relationship: contact.relationship,
        title: checkIn.title,
        expectedArrival: checkIn.expectedArrival,
        trackingUrl,
      });

      batchRows.push({
        userId,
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

    return { notifications, trackingUrl };
  } catch (error) {
    console.error('Error notifying contacts for commute:', error);
    return { notifications: [], trackingUrl: `${getPublicBaseUrl(req)}/track/live-${userId}` };
  }
}

export const createCheckIn = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { title, destinationLatitude, destinationLongitude, expectedArrival, durationMinutes } = req.body;

    if (!title || destinationLatitude === undefined || destinationLongitude === undefined) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    const parsedMins = Number(durationMinutes);
    const arrivalDate = Number.isFinite(parsedMins) && parsedMins > 0
      ? new Date(Date.now() + Math.min(parsedMins, 24 * 60) * 60 * 1000)
      : expectedArrival
        ? new Date(expectedArrival)
        : new Date(Date.now() + 30 * 60 * 1000);

    const checkIn = await prisma.checkIn.create({
      data: {
        userId: req.user.id,
        title: String(title).trim(),
        destinationLatitude: Number(destinationLatitude),
        destinationLongitude: Number(destinationLongitude),
        expectedArrival: arrivalDate,
        status: CheckInStatus.ACTIVE,
      },
    });

    checkinsCache.invalidate(req.user.id);
    const { notifications, trackingUrl } = await notifyCircleForCommute(req, req.user.id, checkIn, 'STARTED');

    res.status(201).json({
      checkIn,
      notificationsDispatched: notifications.length,
      notifications,
      trackingUrl,
    });
  } catch (error) {
    console.error('Create check-in error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const getCheckIns = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const cached = checkinsCache.get(req.user.id);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    const checkIns = await prisma.checkIn.findMany({
      where: { userId: req.user.id },
      orderBy: [{ status: 'asc' }, { expectedArrival: 'asc' }],
    });

    checkinsCache.set(req.user.id, checkIns);
    res.setHeader('X-Cache', 'MISS');
    res.json(checkIns);
  } catch (error) {
    console.error('Get check-ins error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const completeCheckIn = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const id = req.params.id as string;
    const checkIn = await prisma.checkIn.findUnique({ where: { id } });

    if (!checkIn || checkIn.userId !== req.user.id) {
      return res.status(404).json({ message: 'Check-in not found' });
    }

    const updatedCheckIn = await prisma.checkIn.update({
      where: { id },
      data: {
        status: CheckInStatus.COMPLETED,
        completedAt: new Date(),
      },
    });

    checkinsCache.invalidate(req.user.id);
    const { notifications, trackingUrl } = await notifyCircleForCommute(req, req.user.id, updatedCheckIn, 'COMPLETED');

    res.json({
      checkIn: updatedCheckIn,
      notificationsDispatched: notifications.length,
      notifications,
      trackingUrl,
    });
  } catch (error) {
    console.error('Complete check-in error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const cancelCheckIn = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const id = req.params.id as string;
    const checkIn = await prisma.checkIn.findUnique({ where: { id } });

    if (!checkIn || checkIn.userId !== req.user.id) {
      return res.status(404).json({ message: 'Check-in not found' });
    }

    const updatedCheckIn = await prisma.checkIn.update({
      where: { id },
      data: {
        status: CheckInStatus.CANCELLED,
        completedAt: new Date(),
      },
    });

    checkinsCache.invalidate(req.user.id);
    const { notifications, trackingUrl } = await notifyCircleForCommute(req, req.user.id, updatedCheckIn, 'CANCELLED');

    res.json({
      checkIn: updatedCheckIn,
      notificationsDispatched: notifications.length,
      notifications,
      trackingUrl,
    });
  } catch (error) {
    console.error('Cancel check-in error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteCheckIn = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const id = req.params.id as string;

    const checkIn = await prisma.checkIn.findUnique({ where: { id } });

    if (!checkIn || checkIn.userId !== req.user.id) {
      return res.status(404).json({ message: 'Check-in not found' });
    }

    await prisma.checkIn.delete({ where: { id } });
    checkinsCache.invalidate(req.user.id);

    res.json({ message: 'Check-in deleted successfully' });
  } catch (error) {
    console.error('Delete check-in error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};
