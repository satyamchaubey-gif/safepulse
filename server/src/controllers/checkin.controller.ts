import { Request, Response } from 'express';
import { PrismaClient, CheckInStatus } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';

const prisma = new PrismaClient();

export const createCheckIn = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { title, destinationLatitude, destinationLongitude, expectedArrival } = req.body;

    if (!title || !destinationLatitude || !destinationLongitude || !expectedArrival) {
      return res.status(400).json({ message: 'Missing required fields' });
    }

    const checkIn = await prisma.checkIn.create({
      data: {
        userId: req.user.id,
        title,
        destinationLatitude,
        destinationLongitude,
        expectedArrival: new Date(expectedArrival),
        status: CheckInStatus.ACTIVE,
      },
    });

    res.status(201).json(checkIn);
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

    const checkIns = await prisma.checkIn.findMany({
      where: { userId: req.user.id },
      orderBy: { expectedArrival: 'asc' },
    });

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

    res.json(updatedCheckIn);
  } catch (error) {
    console.error('Complete check-in error:', error);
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

    res.json({ message: 'Check-in deleted successfully' });
  } catch (error) {
    console.error('Delete check-in error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};
