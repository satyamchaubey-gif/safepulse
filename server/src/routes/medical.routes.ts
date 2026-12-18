import { Router } from 'express';
import * as medical from '../controllers/medical.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

// Public / user-facing availability browsing
router.get('/partners', medical.listPartners);
router.get('/partners/:id', medical.getPartner);
router.get('/case/:code', medical.getCaseByCode);

// Authenticated user actions
router.post('/sos', authenticate, medical.triggerMedicalSos);
router.get('/my-cases', authenticate, medical.getMyCases);

export default router;
