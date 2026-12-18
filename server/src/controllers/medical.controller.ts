import { Request, Response } from 'express';
import prisma from '../lib/prisma';
import { AuthRequest } from '../middleware/auth';
import {
  listApprovedPartners,
  findBestPartnerForDispatch,
  generateSafeId,
  buildCaseCode,
} from '../lib/hospitals';

// GET /api/medical/partners?lat=&lng=&type= — user-facing live availability of the
// closed partner network (approved hospitals/clinics/ambulances only).
export const listPartners = async (req: Request, res: Response) => {
  try {
    const lat = parseFloat(String(req.query.lat || ''));
    const lng = parseFloat(String(req.query.lng || ''));
    const providerType = req.query.type ? String(req.query.type).toUpperCase() : undefined;

    const partners = await listApprovedPartners({
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
      providerType,
    });
    return res.json({ partners });
  } catch (error) {
    console.error('List partners error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// GET /api/medical/partners/:id — one partner with full doctor roster for the detail view.
export const getPartner = async (req: Request, res: Response) => {
  try {
    const hospital = await prisma.hospital.findFirst({
      where: { id: String(req.params.id), status: 'APPROVED' },
      include: { doctors: { orderBy: { name: 'asc' } } },
    });
    if (!hospital) return res.status(404).json({ message: 'Partner not found' });
    const { passwordHash, ...rest } = hospital as any;
    return res.json(rest);
  } catch (error) {
    console.error('Get partner error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// POST /api/medical/sos — user triggers a MEDICAL emergency. We pick the nearest
// online partner with capacity and dispatch the case to them, stamping a per-visit
// case code built from the user's SafeID (not Aadhaar).
export const triggerMedicalSos = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ message: 'Unauthorized' });

    const { emergencyType, description, latitude, longitude } = req.body;
    const lat = parseFloat(latitude);
    const lng = parseFloat(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ message: 'Valid latitude and longitude are required' });
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: { profile: true },
    });
    if (!user) return res.status(404).json({ message: 'User not found' });

    // Ensure the user has a SafeID and bump the per-visit counter.
    let safeId = user.safeId;
    if (!safeId) {
      // retry a couple of times in the unlikely event of a collision
      for (let i = 0; i < 5; i++) {
        const candidate = generateSafeId();
        const clash = await prisma.user.findUnique({ where: { safeId: candidate } });
        if (!clash) {
          safeId = candidate;
          break;
        }
      }
    }
    const visitIndex = (user.medicalVisitCount || 0) + 1;
    const caseCode = buildCaseCode(safeId || generateSafeId(), visitIndex);

    await prisma.user.update({
      where: { id: user.id },
      data: { safeId: safeId || undefined, medicalVisitCount: visitIndex },
    });

    const { best, candidates } = await findBestPartnerForDispatch(lat, lng);

    const medicalCase = await prisma.medicalCase.create({
      data: {
        caseCode,
        userId: user.id,
        hospitalId: best?.id || null,
        status: best ? 'REQUESTED' : 'REQUESTED',
        emergencyType: emergencyType ? String(emergencyType).toUpperCase() : 'OTHER',
        description: description ? String(description) : null,
        latitude: lat,
        longitude: lng,
        distanceKm: best?.distanceKm ?? null,
        patientName: user.profile?.fullName || null,
        patientPhone: user.phone || null,
        bloodGroup: user.profile?.emergencyBloodGroup || null,
        medicalNotes: user.profile?.medicalNotes || null,
      },
    });

    return res.status(201).json({
      case: medicalCase,
      safeId,
      dispatchedTo: best,
      alternates: candidates.filter((c) => c.id !== best?.id),
      noPartnerAvailable: !best,
      message: best
        ? `Medical emergency dispatched to ${best.name} (${best.distanceKm ?? '?'} km).`
        : 'No partner hospital is currently available nearby. Please call 108 / 112 immediately.',
    });
  } catch (error) {
    console.error('Trigger medical SOS error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// GET /api/medical/my-cases
export const getMyCases = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ message: 'Unauthorized' });
    const cases = await prisma.medicalCase.findMany({
      where: { userId: req.user.id },
      orderBy: { requestedAt: 'desc' },
      take: 30,
      include: { hospital: { select: { name: true, phone: true, address: true } } },
    });
    return res.json(cases);
  } catch (error) {
    console.error('Get my cases error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// GET /api/medical/case/:code — public tracking of a single case by its code.
export const getCaseByCode = async (req: Request, res: Response) => {
  try {
    const medicalCase = await prisma.medicalCase.findUnique({
      where: { caseCode: String(req.params.code) },
      include: { hospital: { select: { name: true, phone: true, address: true, latitude: true, longitude: true } } },
    });
    if (!medicalCase) return res.status(404).json({ message: 'Case not found' });
    return res.json(medicalCase);
  } catch (error) {
    console.error('Get case by code error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
};
