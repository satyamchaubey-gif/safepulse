import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const getProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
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

    // Optionally update user phone/email
    if (phone || email) {
      await prisma.user.update({
        where: { id: userId },
        data: {
          phone: phone || undefined,
          email: email || undefined,
        },
      });
    }

    const updatedProfile = await prisma.profile.upsert({
      where: { userId },
      update: {
        fullName,
        profilePhoto,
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
        profilePhoto,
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

    res.json(updatedProfile);
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ message: 'Internal server error', error });
  }
};
