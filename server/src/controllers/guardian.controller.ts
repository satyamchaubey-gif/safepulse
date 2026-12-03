import { Request, Response } from 'express';
import { PrismaClient, RelationshipStatus } from '@prisma/client';
import { AuthRequest } from '../middleware/auth';

const prisma = new PrismaClient();

export const inviteChild = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { childId } = req.body;

    if (!childId) {
      return res.status(400).json({ message: 'Child ID is required' });
    }

    const relationship = await prisma.guardianChildRelationship.upsert({
      where: {
        guardianId_childId: {
          guardianId: req.user.id,
          childId: childId,
        },
      },
      update: {
        status: RelationshipStatus.PENDING,
      },
      create: {
        guardianId: req.user.id,
        childId: childId,
        status: RelationshipStatus.PENDING,
      },
    });

    res.status(201).json(relationship);
  } catch (error) {
    console.error('Invite child error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const respondToInvitation = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const { relationshipId, status } = req.body;

    if (!relationshipId || !status) {
      return res.status(400).json({ message: 'Relationship ID and status are required' });
    }

    const relationship = await prisma.guardianChildRelationship.findUnique({
      where: { id: relationshipId },
    });

    if (!relationship || relationship.childId !== req.user.id) {
      return res.status(404).json({ message: 'Invitation not found' });
    }

    const updatedRelationship = await prisma.guardianChildRelationship.update({
      where: { id: relationshipId },
      data: { status },
    });

    res.json(updatedRelationship);
  } catch (error) {
    console.error('Respond to invitation error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const getChildren = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const relationships = await prisma.guardianChildRelationship.findMany({
      where: {
        guardianId: req.user.id,
        status: RelationshipStatus.ACTIVE,
      },
      include: {
        child: {
          include: {
            profile: true,
          },
        },
      },
    });

    res.json(relationships);
  } catch (error) {
    console.error('Get children error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};

export const removeChild = async (req: AuthRequest, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    const id = req.params.id as string;

    const relationship = await prisma.guardianChildRelationship.findUnique({
      where: { id },
    });

    if (!relationship || (relationship.guardianId !== req.user.id && relationship.childId !== req.user.id)) {
      return res.status(404).json({ message: 'Relationship not found' });
    }

    await prisma.guardianChildRelationship.delete({ where: { id } });

    res.json({ message: 'Relationship removed successfully' });
  } catch (error) {
    console.error('Remove child error:', error);
    res.status(500).json({ message: 'Internal server error' });
  }
};
