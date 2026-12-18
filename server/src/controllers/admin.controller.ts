import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import prisma from '../lib/prisma';
import { AdminRequest } from '../middleware/auth';

// Super-admin credentials. For the prototype these come from env with safe demo
// defaults — change SUPERADMIN_EMAIL / SUPERADMIN_PASSWORD before any real use.
function getAdminCreds() {
  return {
    email: (process.env.SUPERADMIN_EMAIL || 'admin@safepulse.org').trim().toLowerCase(),
    password: (process.env.SUPERADMIN_PASSWORD || 'admin123').trim(),
  };
}

function publicHospital(h: any) {
  const { passwordHash, ...rest } = h;
  return rest;
}

// POST /api/admin/login
export const adminLogin = (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    const creds = getAdminCreds();
    if (
      String(email || '').trim().toLowerCase() !== creds.email ||
      String(password || '') !== creds.password
    ) {
      return res.status(401).json({ message: 'Invalid admin credentials' });
    }
    const token = jwt.sign({ email: creds.email, type: 'admin' }, process.env.JWT_SECRET || 'default_secret', {
      expiresIn: '7d',
    });
    return res.json({ token, email: creds.email });
  } catch (error) {
    console.error('Admin login error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// GET /api/admin/hospitals?status=PENDING
export const listHospitals = async (req: AdminRequest, res: Response) => {
  try {
    const status = req.query.status ? String(req.query.status).toUpperCase() : undefined;
    const where = status ? { status: status as any } : {};
    const hospitals = await prisma.hospital.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { doctors: true, cases: true } } },
    });
    return res.json(hospitals.map(publicHospital));
  } catch (error) {
    console.error('Admin list hospitals error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// POST /api/admin/hospitals/:id/:action  (approve|reject|suspend|reinstate)
export const moderateHospital = async (req: AdminRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const action = String(req.params.action);
    const hospital = await prisma.hospital.findUnique({ where: { id } });
    if (!hospital) return res.status(404).json({ message: 'Hospital not found' });

    const data: any = {};
    switch (action) {
      case 'approve':
        data.status = 'APPROVED';
        data.approvedAt = new Date();
        data.rejectionReason = null;
        break;
      case 'reject':
        data.status = 'REJECTED';
        data.rejectionReason = req.body?.reason ? String(req.body.reason) : 'Not approved';
        break;
      case 'suspend':
        data.status = 'SUSPENDED';
        break;
      case 'reinstate':
        data.status = 'APPROVED';
        data.approvedAt = hospital.approvedAt || new Date();
        break;
      default:
        return res.status(400).json({ message: 'Unknown action' });
    }

    const updated = await prisma.hospital.update({ where: { id }, data });
    return res.json(publicHospital(updated));
  } catch (error) {
    console.error('Moderate hospital error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// GET /api/admin/stats — small dashboard summary
export const adminStats = async (_req: AdminRequest, res: Response) => {
  try {
    const [pending, approved, rejected, suspended, totalCases, users] = await Promise.all([
      prisma.hospital.count({ where: { status: 'PENDING' } }),
      prisma.hospital.count({ where: { status: 'APPROVED' } }),
      prisma.hospital.count({ where: { status: 'REJECTED' } }),
      prisma.hospital.count({ where: { status: 'SUSPENDED' } }),
      prisma.medicalCase.count(),
      prisma.user.count(),
    ]);
    return res.json({ pending, approved, rejected, suspended, totalCases, users });
  } catch (error) {
    console.error('Admin stats error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
