import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const registerDevice = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user.id;
    const { deviceIdentifier, platform, pushToken } = req.body;

    const device = await prisma.device.upsert({
      where: { deviceIdentifier },
      update: { pushToken, lastSeenAt: new Date(), isActive: true },
      create: {
        userId,
        deviceIdentifier,
        platform,
        pushToken,
        isActive: true
      }
    });

    res.json(device);
  } catch (error) {
    res.status(500).json({ message: 'Internal server error', error });
  }
};

export const removeDevice = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const userId = (req as any).user.id;

    const device = await prisma.device.findUnique({ where: { id } });
    if (!device || device.userId !== userId) {
      return res.status(404).json({ message: 'Device not found' });
    }

    await prisma.device.delete({ where: { id } });
    res.json({ message: 'Device removed successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Internal server error', error });
  }
};
