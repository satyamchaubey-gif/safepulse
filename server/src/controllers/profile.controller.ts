import { Request, Response } from 'express';
import prisma from '../lib/prisma';
import { authUserCache, profileCache, publicProfileCache } from '../lib/cache';

export const getProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const cached = profileCache.get(userId);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    const profile = await prisma.profile.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
            role: true,
            isVerified: true,
          },
        },
      },
    });

    if (!profile) {
      return res.status(404).json({ message: 'Profile not found' });
    }

    profileCache.set(userId, profile);
    res.setHeader('X-Cache', 'MISS');
    res.json(profile);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error', error });
  }
};

export const updateProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const {
      fullName,
      profilePhoto,
      emergencyBloodGroup,
      whatsappNumber,
      homeAddress,
      medicalNotes,
      emergencyPin,
      safetyCheckFrequency,
      phone,
      email,
    } = req.body;

    const cleanEmail = email ? String(email).trim().toLowerCase() : undefined;
    const cleanPhone = phone ? String(phone).trim() : undefined;

    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    if (cleanEmail || cleanPhone) {
      const conflict = await prisma.user.findFirst({
        where: {
          id: { not: userId },
          OR: [
            ...(cleanEmail ? [{ email: { equals: cleanEmail, mode: 'insensitive' as const } }] : []),
            ...(cleanPhone ? [{ phone: cleanPhone }] : []),
          ],
        },
        select: { id: true, email: true, phone: true },
      });
      if (conflict) {
        return res.status(400).json({
          message: 'Email or phone number is already registered to another account.',
        });
      }

      await prisma.user.update({
        where: { id: userId },
        data: {
          phone: cleanPhone || undefined,
          email: cleanEmail || undefined,
        },
      });
    }

    const updatedProfile = await prisma.profile.upsert({
      where: { userId },
      update: {
        fullName,
        profilePhoto: profilePhoto === '' ? null : profilePhoto,
        emergencyBloodGroup,
        whatsappNumber,
        homeAddress,
        medicalNotes,
        emergencyPin,
        safetyCheckFrequency,
      },
      create: {
        userId,
        fullName: fullName || 'User',
        profilePhoto: profilePhoto === '' ? null : profilePhoto,
        emergencyBloodGroup,
        whatsappNumber,
        homeAddress,
        medicalNotes,
        emergencyPin: emergencyPin || '1234',
        safetyCheckFrequency: safetyCheckFrequency || '30m',
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
          },
        },
      },
    });

    profileCache.set(userId, updatedProfile);
    publicProfileCache.invalidate(userId);
    authUserCache.clear();
    res.json(updatedProfile);
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return res.status(400).json({ message: 'Email or phone number is already in use.' });
    }
    console.error('Update profile error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};
