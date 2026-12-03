import { Router } from 'express';
import * as contactsController from '../controllers/contacts.controller';
import { authenticate } from '../middleware/auth';

const router = Router();

router.get('/', authenticate, contactsController.getContacts);
router.post('/', authenticate, contactsController.addContact);
router.put('/:id', authenticate, contactsController.updateContact);
router.delete('/:id', authenticate, contactsController.deleteContact);

export default router;
