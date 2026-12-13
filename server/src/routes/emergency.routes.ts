import { Router } from 'express';
import * as emergencyController from '../controllers/emergency.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.get('/nearest-police', emergencyController.getNearestPolice);
router.post('/instant-sos', authenticate, emergencyController.instantSos);
router.post('/trigger', authenticate, emergencyController.triggerEmergency);
router.post('/activate', emergencyController.activateEmergency);
router.post('/location', authenticate, emergencyController.updateLocation);
router.post('/radar-ping', authenticate, emergencyController.radarPing);
router.post('/resolve', authenticate, emergencyController.resolveEmergency);
router.post('/cancel', authenticate, emergencyController.cancelEmergency);
router.get('/active', authenticate, emergencyController.getActiveEmergency);
router.get('/history', authenticate, emergencyController.getEmergencyHistory);
router.get('/public/:sessionId', emergencyController.getPublicEmergencyStatus);
router.post('/test-alert', authenticate, emergencyController.testAlert);

export default router;
