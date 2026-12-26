import { Request, Response } from 'express';
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { authUserCache, contactsCache, profileCache } from '../lib/cache';
import { sendVerificationOtpEmail } from '../lib/mailer';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const OTP_MAX_WRONG_TRIES = 5;

// Wrong guesses per code, keyed by user id. Reset whenever a new code is issued.
const otpWrongTries = new Map<string, number>();

// Anyone can call sign-up, so it must never hand out ADMIN.
function signUpRole(role: unknown): 'USER' | 'GUARDIAN' {
  return role === 'GUARDIAN' ? 'GUARDIAN' : 'USER';
}

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

function hashOtp(email: string, otp: string): string {
  const secret = process.env.JWT_SECRET || 'default_secret';
  return crypto
    .createHmac('sha256', secret)
    .update(`${email.toLowerCase()}:${otp}`)
    .digest('hex');
}

function verifyOtpHash(email: string, otp: string, expectedHash: string): boolean {
  const actualHex = hashOtp(email, otp);
  const actualBuf = Buffer.from(actualHex, 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function invalidateAuthCache(email?: string | null, phone?: string | null): void {
  if (email) authUserCache.invalidate(email.toLowerCase());
  if (phone) authUserCache.invalidate(phone);
}

function buildAuthResponse(user: any) {
  const profilePayload = user.profile
    ? {
        ...user.profile,
        user: {
          id: user.id,
          email: user.email,
          phone: user.phone,
          role: user.role,
          isVerified: user.isVerified,
        },
      }
    : null;

  if (profilePayload) profileCache.set(user.id, profilePayload);
  if (user.contacts) contactsCache.set(user.id, user.contacts);
  authUserCache.set(user.email.toLowerCase(), user);
  if (user.phone) authUserCache.set(user.phone, user);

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

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      email: user.email,
      phone: user.phone,
      role: user.role,
      isVerified: user.isVerified,
    },
    profile: profilePayload,
    contacts: user.contacts || [],
  };
}

async function issueAndDispatchOtp(userId: string, email: string, fullName: string) {
  otpWrongTries.delete(userId);
  const otp = generateOtpCode();
  const emailOtpHash = hashOtp(email, otp);
  const emailOtpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
  const emailOtpSentAt = new Date();

  const updatedUser = await prisma.user.update({
    where: { id: userId },
    data: { emailOtpHash, emailOtpExpiresAt, emailOtpSentAt },
    include: { profile: true, contacts: { orderBy: { priority: 'asc' } } },
  });

  invalidateAuthCache(updatedUser.email, updatedUser.phone);
  const delivery = await sendVerificationOtpEmail(email, fullName, otp);

  if (delivery.error) {
    // Nothing reached the inbox, so forget this code. Otherwise the next try hits the
    // resend cooldown, and sign-in claims a code was sent.
    await prisma.user.update({
      where: { id: userId },
      data: { emailOtpHash: null, emailOtpExpiresAt: null, emailOtpSentAt: null },
    });
    invalidateAuthCache(updatedUser.email, updatedUser.phone);
  }
  return { updatedUser, delivery };
}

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
    const cleanFullName = String(fullName).trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }

    const [existingByEmail, existingByPhone] = await Promise.all([
      prisma.user.findFirst({ where: { email: { equals: cleanEmail, mode: 'insensitive' } } }),
      prisma.user.findUnique({ where: { phone: cleanPhone } }),
    ]);

    if (existingByEmail && existingByEmail.isVerified) {
      return res.status(400).json({ message: 'User with this email already exists' });
    }
    if (existingByPhone && existingByPhone.id !== existingByEmail?.id) {
      return res.status(400).json({ message: 'User with this phone number already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const profileData = {
      fullName: cleanFullName,
      whatsappNumber: whatsappNumber || cleanPhone,
      homeAddress: homeAddress || 'Campus Residence',
      emergencyBloodGroup: emergencyBloodGroup || 'B+',
      emergencyPin: emergencyPin || '4321',
      medicalNotes: medicalNotes || 'None',
      profilePhoto: profilePhoto || null,
      safetyCheckFrequency: '15m',
    };

    const user = existingByEmail
      ? await prisma.user.update({
          where: { id: existingByEmail.id },
          data: {
            phone: cleanPhone,
            passwordHash,
            role: signUpRole(role),
            isVerified: false,
            profile: {
              upsert: {
                create: profileData,
                update: profileData,
              },
            },
          },
          include: { profile: true, contacts: true },
        })
      : await prisma.user.create({
          data: {
            email: cleanEmail,
            phone: cleanPhone,
            passwordHash,
            role: signUpRole(role),
            isVerified: false,
            profile: { create: profileData },
          },
          include: { profile: true, contacts: true },
        });

    const { delivery } = await issueAndDispatchOtp(user.id, cleanEmail, cleanFullName);
    if (delivery.error) {
      return res.status(502).json({
        requiresVerification: true,
        email: cleanEmail,
        message: delivery.error,
      });
    }

    return res.status(201).json({
      requiresVerification: true,
      email: cleanEmail,
      message: delivery.sent
        ? `6-digit verification code sent to ${cleanEmail}`
        : `Account pending verification (dev OTP logged on server)`,
      ...(delivery.devOtp ? { devOtp: delivery.devOtp } : {}),
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isVerified: false,
      },
    });
  } catch (error) {
    console.error('Registration error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const verifyEmailOtp = async (req: Request, res: Response) => {
  try {
    const rawEmail = req.body.email || req.body.identifier;
    const rawOtp = req.body.otp;

    if (!rawEmail || !rawOtp) {
      return res.status(400).json({ message: 'Email and 6-digit verification code are required.' });
    }

    const cleanEmail = String(rawEmail).trim().toLowerCase();
    const cleanOtp = String(rawOtp).trim();

    if (!/^\d{6}$/.test(cleanOtp)) {
      return res.status(400).json({ message: 'Please enter a valid 6-digit verification code.' });
    }

    const user = await prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      include: { profile: true, contacts: { orderBy: { priority: 'asc' } } },
    });

    if (!user) {
      return res.status(404).json({ message: 'Account not found for this email.' });
    }
    if (user.isVerified) {
      return res.status(400).json({ message: 'Email is already verified. Please sign in.' });
    }
    if (!user.emailOtpHash || !user.emailOtpExpiresAt || user.emailOtpExpiresAt.getTime() < Date.now()) {
      return res.status(400).json({ message: 'Verification code expired. Please resend a new code.' });
    }
    if (!verifyOtpHash(user.email, cleanOtp, user.emailOtpHash)) {
      const tries = (otpWrongTries.get(user.id) || 0) + 1;
      otpWrongTries.set(user.id, tries);
      if (tries >= OTP_MAX_WRONG_TRIES) {
        // Stops someone guessing their way through all 6-digit codes.
        await prisma.user.update({
          where: { id: user.id },
          data: { emailOtpHash: null, emailOtpExpiresAt: null },
        });
        otpWrongTries.delete(user.id);
        invalidateAuthCache(user.email, user.phone);
        return res.status(429).json({ message: 'Too many wrong codes. Please resend a new code.' });
      }
      return res.status(400).json({ message: 'Invalid verification code. Please check and try again.' });
    }

    const verifiedUser = await prisma.user.update({
      where: { id: user.id },
      data: {
        isVerified: true,
        emailOtpHash: null,
        emailOtpExpiresAt: null,
        emailOtpSentAt: null,
        lastLoginAt: new Date(),
      },
      include: { profile: true, contacts: { orderBy: { priority: 'asc' } } },
    });

    otpWrongTries.delete(user.id);
    invalidateAuthCache(verifiedUser.email, verifiedUser.phone);
    return res.json(buildAuthResponse(verifiedUser));
  } catch (error) {
    console.error('Verify OTP error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const resendEmailOtp = async (req: Request, res: Response) => {
  try {
    const rawEmail = req.body.email || req.body.identifier;
    if (!rawEmail) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const cleanEmail = String(rawEmail).trim().toLowerCase();
    const user = await prisma.user.findFirst({
      where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      include: { profile: true },
    });

    if (!user) {
      return res.status(404).json({ message: 'Account not found for this email.' });
    }
    if (user.isVerified) {
      return res.status(400).json({ message: 'Email is already verified. Please sign in.' });
    }

    if (user.emailOtpSentAt) {
      const elapsed = Date.now() - user.emailOtpSentAt.getTime();
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        const retryAfterSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
        return res.status(429).json({
          retryAfterSeconds,
          message: `Please wait ${retryAfterSeconds}s before requesting another code.`,
        });
      }
    }

    const { delivery } = await issueAndDispatchOtp(
      user.id,
      user.email,
      user.profile?.fullName || 'SafePulse Member'
    );
    if (delivery.error) {
      return res.status(502).json({ message: delivery.error });
    }

    return res.json({
      email: user.email,
      message: delivery.sent
        ? `New verification code sent to ${user.email}`
        : `New verification code generated (dev OTP logged on server)`,
      ...(delivery.devOtp ? { devOtp: delivery.devOtp } : {}),
    });
  } catch (error) {
    console.error('Resend OTP error:', error);
    return res.status(500).json({ message: 'Internal server error' });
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

    if (!user.isVerified) {
      const cooldownPassed =
        !user.emailOtpSentAt || Date.now() - new Date(user.emailOtpSentAt).getTime() >= OTP_RESEND_COOLDOWN_MS;
      const otpExpired =
        !user.emailOtpExpiresAt || new Date(user.emailOtpExpiresAt).getTime() < Date.now();

      let devOtp: string | undefined;
      if (cooldownPassed || otpExpired) {
        const { delivery } = await issueAndDispatchOtp(
          user.id,
          user.email,
          user.profile?.fullName || 'SafePulse Member'
        );
        if (delivery.error) {
          return res.status(502).json({
            requiresVerification: true,
            email: user.email,
            message: delivery.error,
          });
        }
        devOtp = delivery.devOtp;
      }

      return res.status(403).json({
        requiresVerification: true,
        email: user.email,
        message: `Please verify ${user.email} using the 6-digit code sent to your inbox.`,
        ...(devOtp ? { devOtp } : {}),
      });
    }

    return res.json(buildAuthResponse(user));
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ message: 'Internal server error' });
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

    if (!user || !user.isVerified) {
      return res.status(401).json({ message: 'User not found or unverified' });
    }

    const accessToken = jwt.sign(
      { id: user.id, email: user.email },
      process.env.JWT_SECRET || 'default_secret',
      { expiresIn: '24h' }
    );

    return res.json({ accessToken });
  } catch (error) {
    return res.status(401).json({ message: 'Invalid refresh token' });
  }
};
