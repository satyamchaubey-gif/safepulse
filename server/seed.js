const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcrypt');

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding SafePulse database for Innovation Lab showcase...');

  // Clean existing test data if any
  await prisma.notification.deleteMany({});
  await prisma.locationUpdate.deleteMany({});
  await prisma.emergencyAccessToken.deleteMany({});
  await prisma.emergencySession.deleteMany({});
  await prisma.checkIn.deleteMany({});
  await prisma.guardianChildRelationship.deleteMany({});
  await prisma.emergencyContact.deleteMany({});
  await prisma.device.deleteMany({});
  await prisma.profile.deleteMany({});
  await prisma.user.deleteMany({});

  const passwordHash = await bcrypt.hash('password123', 10);

  // 1. Create Main User: Priya Sharma
  const priya = await prisma.user.create({
    data: {
      email: 'priya@safepulse.org',
      phone: '+919876543210',
      passwordHash,
      role: 'USER',
      isVerified: true,
      profile: {
        create: {
          fullName: 'Priya Sharma',
          emergencyBloodGroup: 'B+',
          profilePhoto: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=400&q=80',
          whatsappNumber: '+919876543210',
          homeAddress: 'Room 304, Kaveri Hostel, North Campus, University of Delhi, Delhi 110007',
          medicalNotes: 'Asthmatic (carries Budecort inhaler in handbag), Penicillin allergy, Blood Group B+',
          emergencyPin: '4321',
          safetyCheckFrequency: '15m',
        },
      },
      contacts: {
        create: [
          {
            name: 'Mom (Sunita Sharma)',
            relationship: 'Mother',
            phone: '+919876511111',
            whatsappNumber: '+919876511111',
            email: 'mom@family.org',
            priority: 1,
            notificationPreference: 'SMS',
            isVerified: true,
          },
          {
            name: 'Dad (Rajesh Sharma)',
            relationship: 'Father',
            phone: '+919876522222',
            whatsappNumber: '+919876522222',
            email: 'dad@family.org',
            priority: 1,
            notificationPreference: 'SMS',
            isVerified: true,
          },
          {
            name: 'Campus Security / PCR',
            relationship: 'Emergency Response',
            phone: '112',
            whatsappNumber: '+919876599999',
            email: 'security@campus.edu',
            priority: 1,
            notificationPreference: 'PUSH',
            isVerified: true,
          },
          {
            name: 'Ananya (Roommate / Sister)',
            relationship: 'Sister',
            phone: '+919876533333',
            whatsappNumber: '+919876533333',
            email: 'ananya@gmail.com',
            priority: 2,
            notificationPreference: 'PUSH',
            isVerified: true,
          },
        ],
      },
    },
  });

  // 2. Create Guardian User (Father)
  const rajesh = await prisma.user.create({
    data: {
      email: 'rajesh@family.org',
      phone: '+919876522222',
      passwordHash,
      role: 'GUARDIAN',
      isVerified: true,
      profile: {
        create: {
          fullName: 'Rajesh Sharma',
        },
      },
    },
  });

  // Link Guardian relationship
  await prisma.guardianChildRelationship.create({
    data: {
      guardianId: rajesh.id,
      childId: priya.id,
      status: 'ACTIVE',
    },
  });

  // 3. Create Sample Completed Check-In
  await prisma.checkIn.create({
    data: {
      userId: priya.id,
      title: 'Walking back from Computer Lab to Hostel',
      destinationLatitude: 28.5450,
      destinationLongitude: 77.1926,
      expectedArrival: new Date(Date.now() + 30 * 60 * 1000), // in 30 mins
      status: 'ACTIVE',
    },
  });

  // 4. Create Sample Past Emergency History Session
  const pastSession = await prisma.emergencySession.create({
    data: {
      userId: priya.id,
      status: 'RESOLVED',
      emergencyType: 'RAPID_SOS_TEST',
      startedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      activatedAt: new Date(Date.now() - 24 * 60 * 60 * 1000 + 10000),
      endedAt: new Date(Date.now() - 24 * 60 * 60 * 1000 + 300000),
      lastLatitude: 28.5458,
      lastLongitude: 77.1932,
      lastLocationAccuracy: 8,
      batteryLevel: 92,
    },
  });

  await prisma.notification.create({
    data: {
      userId: priya.id,
      emergencySessionId: pastSession.id,
      channel: 'SMS',
      status: 'DELIVERED',
      message: '🚨 EMERGENCY ALERT: Priya Sharma triggered SOS. Safe arrival confirmed.',
      sentAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
    },
  });

  // 5. Create Active Live Emergency Session for instant live map demo
  const liveSession = await prisma.emergencySession.create({
    data: {
      userId: priya.id,
      status: 'ACTIVE',
      emergencyType: 'RAPID_PANIC_SOS',
      startedAt: new Date(Date.now() - 4 * 60 * 1000),
      activatedAt: new Date(Date.now() - 4 * 60 * 1000 + 3000),
      lastLatitude: 28.5456,
      lastLongitude: 77.1930,
      lastLocationAccuracy: 4,
      batteryLevel: 88,
    },
  });

  // Breadcrumbs: Walking from Lab towards Main Gate
  const breadcrumbs = [
    { lat: 28.5450, lng: 77.1926, timeOffset: -4 * 60 * 1000 },
    { lat: 28.5452, lng: 77.1927, timeOffset: -3 * 60 * 1000 },
    { lat: 28.5454, lng: 77.1928, timeOffset: -2 * 60 * 1000 },
    { lat: 28.5456, lng: 77.1930, timeOffset: -30 * 1000 },
  ];

  for (const b of breadcrumbs) {
    await prisma.locationUpdate.create({
      data: {
        emergencySessionId: liveSession.id,
        latitude: b.lat,
        longitude: b.lng,
        accuracy: 4,
        batteryLevel: 88,
        timestamp: new Date(Date.now() + b.timeOffset),
      },
    });
  }

  await prisma.notification.create({
    data: {
      userId: priya.id,
      emergencySessionId: liveSession.id,
      channel: 'SMS',
      status: 'SENT',
      message: '🚨 EMERGENCY ALERT from SafePulse! Priya Sharma has triggered a Panic SOS! Live tracking: http://localhost:3000/track/' + liveSession.id,
      sentAt: new Date(Date.now() - 4 * 60 * 1000),
    },
  });

  console.log('✅ SafePulse Seed complete!');
  console.log(`👤 Demo User: ${priya.email} / password123`);
  console.log(`👨‍👧 Linked Guardian: ${rajesh.email} / password123`);
  console.log(`📞 4 Emergency Contacts seeded`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
