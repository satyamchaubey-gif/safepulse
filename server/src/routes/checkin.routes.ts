import { Router } from 'express';
import * as checkinController from '../controllers/checkin.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.get('/', authenticate, checkinController.getCheckIns);
router.post('/', authenticate, checkinController.createCheckIn);
router.put('/:id/complete', authenticate, checkinController.completeCheckIn);
router.put('/:id/cancel', authenticate, checkinController.cancelCheckIn);
router.delete('/:id', authenticate, checkinController.deleteCheckIn);

export default router;
