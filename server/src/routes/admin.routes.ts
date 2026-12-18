import { Router } from 'express';
import * as admin from '../controllers/admin.controller';
import { authenticateAdmin } from '../middleware/auth';

const router = Router();

router.post('/login', admin.adminLogin);
router.get('/stats', authenticateAdmin, admin.adminStats);
router.get('/hospitals', authenticateAdmin, admin.listHospitals);
router.post('/hospitals/:id/:action', authenticateAdmin, admin.moderateHospital);

export default router;
