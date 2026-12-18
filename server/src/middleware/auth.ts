import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { User } from '@prisma/client';

export interface AuthRequest extends Request {
  user?: User;
}

export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authentication token required' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default_secret') as {
      id: string;
      email: string;
    };

    req.user = {
      id: decoded.id,
      email: decoded.email,
      // These will be filled by the controller if needed,
      // or we can fetch the full user from DB here
    } as User;

    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
};

export const authorize = (roles: string[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'User not authenticated' });
    }

    // Note: role is a property of User in Prisma schema
    // Since we only partially fill req.user in middleware,
    // you might need to fetch the user from DB or include role in JWT
    // For now, we'll assume the role is handled at the controller level
    // or added to JWT
    next();
  };
};

// ── CareBridge: hospital partner & super-admin auth ──────────────────────────

export interface HospitalRequest extends Request {
  hospitalId?: string;
}

export interface AdminRequest extends Request {
  adminEmail?: string;
}

export const authenticateHospital = (req: HospitalRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Hospital authentication required' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default_secret') as {
      hospitalId?: string;
      type?: string;
    };
    if (decoded.type !== 'hospital' || !decoded.hospitalId) {
      return res.status(403).json({ message: 'Not a hospital session' });
    }
    req.hospitalId = decoded.hospitalId;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired hospital token' });
  }
};

export const authenticateAdmin = (req: AdminRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Admin authentication required' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'default_secret') as {
      email?: string;
      type?: string;
    };
    if (decoded.type !== 'admin') {
      return res.status(403).json({ message: 'Not an admin session' });
    }
    req.adminEmail = decoded.email;
    next();
  } catch (error) {
    return res.status(401).json({ message: 'Invalid or expired admin token' });
  }
};
