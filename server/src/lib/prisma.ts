import { PrismaClient } from '@prisma/client';

// Single shared PrismaClient instance prevents connection pool exhaustion on free-tier PostgreSQL
const globalForPrisma = globalThis as unknown as { __safepulsePrisma?: PrismaClient };

export const prisma =
  globalForPrisma.__safepulsePrisma ||
  new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['error'],
  });

if (!globalForPrisma.__safepulsePrisma) {
  globalForPrisma.__safepulsePrisma = prisma;
}

export default prisma;
