import { Request, Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import prisma from '../lib/prisma';
import { authUserCache, contactsCache } from '../lib/cache';

export const getContacts = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const cached = contactsCache.get(req.user.id);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return res.json(cached);
    }

    const contacts = await prisma.emergencyContact.findMany({
      where: { userId: req.user.id },
      orderBy: { priority: 'asc' },
    });

    contactsCache.set(req.user.id, contacts);
    res.setHeader('X-Cache', 'MISS');
    res.json(contacts);
  } catch (error) {
    console.error('Get contacts error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const addContact = async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user?.id || req.body.userId;
    const { name, phone, whatsappNumber, relationship, email, priority, notificationPreference } = req.body;

    if (!userId || !name || !phone) {
      return res.status(400).json({ message: 'User ID, name, and phone are required' });
    }

    const contact = await prisma.emergencyContact.create({
      data: {
        userId,
        name,
        phone,
        whatsappNumber: whatsappNumber || phone,
        relationship: relationship || 'Emergency Contact',
        email,
        priority: priority ? Number(priority) : 1,
        notificationPreference: notificationPreference || 'SMS',
      },
    });

    contactsCache.invalidate(userId);
    authUserCache.clear();
    res.status(201).json(contact);
  } catch (error) {
    console.error('Add contact error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateContact = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    const { name, phone, whatsappNumber, relationship, email, priority, notificationPreference } = req.body;

    const contact = await prisma.emergencyContact.update({
      where: { id },
      data: {
        name,
        phone,
        whatsappNumber,
        relationship,
        email,
        priority: priority ? Number(priority) : undefined,
        notificationPreference,
      },
    });

    contactsCache.clear();
    authUserCache.clear();
    res.json(contact);
  } catch (error) {
    console.error('Update contact error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteContact = async (req: Request, res: Response) => {
  try {
    const id = req.params.id as string;
    await prisma.emergencyContact.delete({ where: { id } });
    contactsCache.clear();
    authUserCache.clear();
    res.json({ message: 'Contact deleted successfully' });
  } catch (error) {
    console.error('Delete contact error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};
