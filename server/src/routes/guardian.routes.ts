import { Router } from 'express';
import * as guardianController from '../controllers/guardian.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.post('/children/request', authenticate, guardianController.inviteChild);
router.put('/children/respond', authenticate, guardianController.respondToInvitation);
router.get('/children', authenticate, guardianController.getChildren);
router.delete('/children/:id', authenticate, guardianController.removeChild);

export default router;
