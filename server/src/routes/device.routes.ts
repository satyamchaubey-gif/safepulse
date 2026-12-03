import { Router } from 'express';
import { registerDevice, removeDevice } from '../controllers/device.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.post('/', authenticate, registerDevice);
router.delete('/:id', authenticate, removeDevice);

export default router;
