import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MedicalCaseStatus } from '@prisma/client';
import prisma from '../lib/prisma';
import { HospitalRequest } from '../middleware/auth';

function hospitalToken(hospitalId: string): string {
  return jwt.sign({ hospitalId, type: 'hospital' }, process.env.JWT_SECRET || 'default_secret', {
    expiresIn: '7d',
  });
}

function publicHospital(h: any) {
  const { passwordHash, ...rest } = h;
  return rest;
}

const PROVIDER_TYPES = ['HOSPITAL', 'CLINIC', 'AMBULANCE'];

// POST /api/hospital/register — self-signup, lands in PENDING until a super-admin approves.
export const registerHospital = async (req: Request, res: Response) => {
  try {
    const {
      name,
      email,
      phone,
      password,
      providerType,
      contactPerson,
      licenseNumber,
      address,
      latitude,
      longitude,
    } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ message: 'name, email, phone and password are required' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: 'Please enter a valid email address.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Password must be at least 6 characters.' });
    }

    const existing = await prisma.hospital.findUnique({ where: { email: cleanEmail } });
    if (existing) {
      return res.status(400).json({ message: 'A partner account with this email already exists.' });
    }

    const type = PROVIDER_TYPES.includes(providerType) ? providerType : 'HOSPITAL';
    const passwordHash = await bcrypt.hash(String(password), 10);

    const hospital = await prisma.hospital.create({
      data: {
        name: String(name).trim(),
        email: cleanEmail,
        phone: String(phone).trim(),
        passwordHash,
        providerType: type as any,
        contactPerson: contactPerson ? String(contactPerson).trim() : null,
        licenseNumber: licenseNumber ? String(licenseNumber).trim() : null,
        address: address ? String(address).trim() : null,
        latitude: latitude != null && Number.isFinite(parseFloat(latitude)) ? parseFloat(latitude) : null,
        longitude: longitude != null && Number.isFinite(parseFloat(longitude)) ? parseFloat(longitude) : null,
        status: 'PENDING',
        hasAmbulance: type === 'AMBULANCE',
      },
    });

    return res.status(201).json({
      message: 'Registration received. A SafePulse admin will review and approve your account shortly.',
      hospital: publicHospital(hospital),
    });
  } catch (error) {
    console.error('Hospital register error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// POST /api/hospital/login
export const loginHospital = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required' });
    }
    const cleanEmail = String(email).trim().toLowerCase();
    const hospital = await prisma.hospital.findUnique({ where: { email: cleanEmail } });
    if (!hospital) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    const ok = await bcrypt.compare(String(password), hospital.passwordHash);
    if (!ok) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    return res.json({
      token: hospitalToken(hospital.id),
      hospital: publicHospital(hospital),
    });
  } catch (error) {
    console.error('Hospital login error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// GET /api/hospital/me
export const getHospitalMe = async (req: HospitalRequest, res: Response) => {
  try {
    const hospital = await prisma.hospital.findUnique({
      where: { id: req.hospitalId },
      include: { doctors: { orderBy: { createdAt: 'asc' } } },
    });
    if (!hospital) return res.status(404).json({ message: 'Hospital not found' });
    return res.json(publicHospital(hospital));
  } catch (error) {
    console.error('Hospital me error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

const INT_FIELDS = [
  'totalBeds',
  'availableBeds',
  'icuTotal',
  'icuAvailable',
  'emergencyBeds',
  'emergencyBedsAvailable',
  'ambulanceCount',
  'ambulancesAvailable',
];

// PUT /api/hospital/availability — hospital staff update live beds / ambulances / online status.
export const updateAvailability = async (req: HospitalRequest, res: Response) => {
  try {
    const data: any = {};
    for (const f of INT_FIELDS) {
      if (req.body[f] != null) {
        const n = parseInt(req.body[f], 10);
        if (Number.isFinite(n) && n >= 0) data[f] = n;
      }
    }
    if (req.body.isOnline != null) data.isOnline = Boolean(req.body.isOnline);
    if (req.body.hasAmbulance != null) data.hasAmbulance = Boolean(req.body.hasAmbulance);
    if (req.body.notes != null) data.notes = String(req.body.notes);

    const hospital = await prisma.hospital.update({
      where: { id: req.hospitalId },
      data,
      include: { doctors: { orderBy: { createdAt: 'asc' } } },
    });
    return res.json(publicHospital(hospital));
  } catch (error) {
    console.error('Update availability error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ── Doctors on duty ─────────────────────────────────────────────────────────

export const addDoctor = async (req: HospitalRequest, res: Response) => {
  try {
    const { name, specialty, isAvailable, shiftStart, shiftEnd, phone } = req.body;
    if (!name) return res.status(400).json({ message: 'Doctor name is required' });
    const doctor = await prisma.doctor.create({
      data: {
        hospitalId: req.hospitalId!,
        name: String(name).trim(),
        specialty: specialty ? String(specialty).trim() : null,
        isAvailable: isAvailable != null ? Boolean(isAvailable) : true,
        shiftStart: shiftStart ? String(shiftStart).trim() : null,
        shiftEnd: shiftEnd ? String(shiftEnd).trim() : null,
        phone: phone ? String(phone).trim() : null,
      },
    });
    return res.status(201).json(doctor);
  } catch (error) {
    console.error('Add doctor error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const updateDoctor = async (req: HospitalRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.doctor.findUnique({ where: { id } });
    if (!existing || existing.hospitalId !== req.hospitalId) {
      return res.status(404).json({ message: 'Doctor not found' });
    }
    const data: any = {};
    if (req.body.name != null) data.name = String(req.body.name).trim();
    if (req.body.specialty != null) data.specialty = String(req.body.specialty).trim();
    if (req.body.isAvailable != null) data.isAvailable = Boolean(req.body.isAvailable);
    if (req.body.shiftStart != null) data.shiftStart = String(req.body.shiftStart).trim();
    if (req.body.shiftEnd != null) data.shiftEnd = String(req.body.shiftEnd).trim();
    if (req.body.phone != null) data.phone = String(req.body.phone).trim();

    const doctor = await prisma.doctor.update({ where: { id }, data });
    return res.json(doctor);
  } catch (error) {
    console.error('Update doctor error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

export const deleteDoctor = async (req: HospitalRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const existing = await prisma.doctor.findUnique({ where: { id } });
    if (!existing || existing.hospitalId !== req.hospitalId) {
      return res.status(404).json({ message: 'Doctor not found' });
    }
    await prisma.doctor.delete({ where: { id } });
    return res.json({ ok: true });
  } catch (error) {
    console.error('Delete doctor error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// ── Incoming medical cases ──────────────────────────────────────────────────

export const listHospitalCases = async (req: HospitalRequest, res: Response) => {
  try {
    const cases = await prisma.medicalCase.findMany({
      where: { hospitalId: req.hospitalId },
      orderBy: { requestedAt: 'desc' },
      take: 50,
    });
    return res.json(cases);
  } catch (error) {
    console.error('List hospital cases error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

const CASE_TRANSITIONS: Record<string, { status: MedicalCaseStatus; stamp?: string }> = {
  accept: { status: 'ACCEPTED', stamp: 'acceptedAt' },
  enroute: { status: 'EN_ROUTE', stamp: 'enRouteAt' },
  picked: { status: 'PATIENT_PICKED', stamp: 'pickedAt' },
  arrived: { status: 'AT_HOSPITAL', stamp: 'arrivedAt' },
  close: { status: 'CLOSED', stamp: 'closedAt' },
  reject: { status: 'REJECTED' },
};

// POST /api/hospital/cases/:id/:action  (accept|enroute|picked|arrived|close|reject)
export const updateCaseStatus = async (req: HospitalRequest, res: Response) => {
  try {
    const id = String(req.params.id);
    const action = String(req.params.action);
    const transition = CASE_TRANSITIONS[action];
    if (!transition) return res.status(400).json({ message: 'Unknown case action' });

    const existing = await prisma.medicalCase.findUnique({ where: { id } });
    if (!existing || existing.hospitalId !== req.hospitalId) {
      return res.status(404).json({ message: 'Case not found' });
    }

    const data: any = { status: transition.status };
    if (transition.stamp) data[transition.stamp] = new Date();

    const updated = await prisma.medicalCase.update({ where: { id }, data });
    return res.json(updated);
  } catch (error) {
    console.error('Update case status error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
