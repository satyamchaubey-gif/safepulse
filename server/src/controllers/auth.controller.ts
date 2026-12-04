import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { authUserCache, contactsCache, profileCache } from '../lib/cache';

export const register = async (req: Request, res: Response) => {
  try {
    const {
      email,
      phone,
      password,
      fullName,
      role,
      whatsappNumber,
      homeAddress,
      emergencyBloodGroup,
      emergencyPin,
      medicalNotes,
      profilePhoto,
    } = req.body;

    if (!email || !phone || !password || !fullName) {
      return res.status(400).json({ message: 'Missing required fields: email, phone, password, fullName' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPhone = String(phone).trim();

    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [{ email: { equals: cleanEmail, mode: 'insensitive' } }, { phone: cleanPhone }],
      },
    });

    if (existingUser) {
      return res.status(400).json({ message: 'User with this email or phone already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        email: cleanEmail,
        phone: cleanPhone,
        passwordHash,
        role: role || 'USER',
        isVerified: true,
        profile: {
          create: {
            fullName,
            whatsappNumber: whatsappNumber || cleanPhone,
            homeAddress: homeAddress || 'Campus Residence',
            emergencyBloodGroup: emergencyBloodGroup || 'B+',
            emergencyPin: emergencyPin || '4321',
            medicalNotes: medicalNotes || 'None',
            profilePhoto: profilePhoto || null,
            safetyCheckFrequency: '15m',
          },
        },
      },
      include: {
        profile: true,
        contacts: true,
      },
    });

    const profilePayload = {
      ...user.profile,
      user: { id: user.id, email: user.email, phone: user.phone, role: user.role, isVerified: user.isVerified },
    };
    profileCache.set(user.id, profilePayload);
    contactsCache.set(user.id, user.contacts || []);
    authUserCache.set(cleanEmail, user);
    authUserCache.set(cleanPhone, user);

    const accessToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET || 'default_secret',
      { expiresIn: '24h' }
    );

    const refreshToken = jwt.sign(
      { id: user.id },
      process.env.REFRESH_TOKEN_SECRET || 'default_refresh_secret',
      { expiresIn: '7d' }
    );

    res.status(201).json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      profile: profilePayload,
      contacts: user.contacts || [],
    });
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const login = async (req: Request, res: Response) => {
  try {
    const { identifier, password } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({ message: 'Identifier and password are required' });
    }

    const cleanId = String(identifier).trim();
    const cacheKey = cleanId.toLowerCase();

    let user = authUserCache.get(cacheKey);
    if (!user) {
      user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: { equals: cleanId, mode: 'insensitive' } },
            { phone: cleanId },
          ],
        },
        include: {
          profile: true,
          contacts: { orderBy: { priority: 'asc' } },
        },
      });
      if (user) {
        authUserCache.set(cacheKey, user);
        authUserCache.set(user.email.toLowerCase(), user);
        if (user.phone) authUserCache.set(user.phone, user);
      }
    }

    if (!user) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    const profilePayload = user.profile
      ? {
          ...user.profile,
          user: { id: user.id, email: user.email, phone: user.phone, role: user.role, isVerified: user.isVerified },
        }
      : null;
    if (profilePayload) profileCache.set(user.id, profilePayload);
    if (user.contacts) contactsCache.set(user.id, user.contacts);

    const accessToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET || 'default_secret',
      { expiresIn: '24h' }
    );

    const refreshToken = jwt.sign(
      { id: user.id },
      process.env.REFRESH_TOKEN_SECRET || 'default_refresh_secret',
      { expiresIn: '7d' }
    );

    res.json({
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        role: user.role,
      },
      profile: profilePayload,
      contacts: user.contacts || [],
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const refresh = async (req: Request, res: Response) => {
  try {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({ message: 'Refresh token is required' });
    }

    const decoded = jwt.verify(refreshToken, process.env.REFRESH_TOKEN_SECRET || 'default_refresh_secret') as {
      id: string;
    };

    const user = await prisma.user.findUnique({
      where: { id: decoded.id },
    });

    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }

    const accessToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET || 'default_secret',
      { expiresIn: '24h' }
    );

    res.json({ accessToken });
  } catch (error) {
    res.status(401).json({ message: 'Invalid refresh token' });
  }
};
