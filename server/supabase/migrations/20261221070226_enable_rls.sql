-- Turn on Row Level Security for every SafePulse table.
--
-- The app's server connects through Prisma as the table owner, which bypasses RLS,
-- so the app keeps working exactly as before.
-- With RLS on and no policies, Supabase's public Data API (the publishable key)
-- can't read or change any of these rows.

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencyContact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GuardianChildRelationship" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencySession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LocationUpdate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CheckIn" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Device" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmergencyAccessToken" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Hospital" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Doctor" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MedicalCase" ENABLE ROW LEVEL SECURITY;
