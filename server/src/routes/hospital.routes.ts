import { Router } from 'express';
import * as hospital from '../controllers/hospital.controller';
import { authenticateHospital } from '../middleware/auth';

const router = Router();

// Public (partner onboarding)
router.post('/register', hospital.registerHospital);
router.post('/login', hospital.loginHospital);

// Authenticated partner dashboard
router.get('/me', authenticateHospital, hospital.getHospitalMe);
router.put('/availability', authenticateHospital, hospital.updateAvailability);

router.post('/doctors', authenticateHospital, hospital.addDoctor);
router.put('/doctors/:id', authenticateHospital, hospital.updateDoctor);
router.delete('/doctors/:id', authenticateHospital, hospital.deleteDoctor);

router.get('/cases', authenticateHospital, hospital.listHospitalCases);
router.post('/cases/:id/:action', authenticateHospital, hospital.updateCaseStatus);

export default router;
