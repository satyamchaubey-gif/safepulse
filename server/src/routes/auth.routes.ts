import { Router } from 'express';
import * as authController from '../controllers/auth.controller';

const router = Router();

router.post('/register', authController.register);
router.post('/verify-email', authController.verifyEmailOtp);
router.post('/resend-otp', authController.resendEmailOtp);
router.post('/login', authController.login);
router.post('/refresh', authController.refresh);

export default router;
