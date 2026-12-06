import fs from "node:fs";
import path from "node:path";
import { PrismaClient, Role } from "@prisma/client";
import bcrypt from "bcryptjs";

const envPath = path.resolve(process.cwd(), ".env");
if (!process.env.DATABASE_URL && fs.existsSync(envPath) && typeof process.loadEnvFile === "function") {
  process.loadEnvFile(envPath);
}

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL || "drqrack@gmail.com").trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || "SirLibo@911";
  const adminName = process.env.ADMIN_NAME || "Dr. Crack";
  const adminPhone = process.env.ADMIN_PHONE || "+233550716364";

  const passwordHash = await bcrypt.hash(adminPassword, 12);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      name: adminName,
      phone: adminPhone,
      passwordHash,
      role: Role.ADMIN,
      emailVerifiedAt: new Date()
    },
    create: {
      name: adminName,
      email: adminEmail,
      phone: adminPhone,
      passwordHash,
      role: Role.ADMIN,
      emailVerifiedAt: new Date()
    }
  });

  const sessionTypes = [
    {
      name: "Recording",
      slug: "recording",
      description:
        "Full vocal and live tracking studio session with Dr. Crack, including acoustic booth access and rough mix export.",
      durationMinutes: 120,
      priceGHS: 600,
      depositGHS: 200,
      bufferMinutes: 30,
      isActive: true
    },
    {
      name: "Mixing",
      slug: "mixing",
      description:
        "In-studio collaborative stem mixing session focused on clarity, punch, vocal polish, and translation.",
      durationMinutes: 180,
      priceGHS: 900,
      depositGHS: 300,
      bufferMinutes: 30,
      isActive: true
    },
    {
      name: "Mastering",
      slug: "mastering",
      description:
        "Precision loudness, tonal balance, and streaming-ready final master delivery with Dr. Crack.",
      durationMinutes: 90,
      priceGHS: 450,
      depositGHS: 150,
      bufferMinutes: 15,
      isActive: true
    },
    {
      name: "Production Consult",
      slug: "production-consult",
      description:
        "One-on-one beat review, arrangement direction, sound selection, and release planning session.",
      durationMinutes: 60,
      priceGHS: 300,
      depositGHS: 100,
      bufferMinutes: 15,
      isActive: true
    }
  ];

  for (const sessionType of sessionTypes) {
    await prisma.sessionType.upsert({
      where: { slug: sessionType.slug },
      update: sessionType,
      create: sessionType
    });
  }

  // Monday (1) through Saturday (6), 10:00 - 20:00
  const openDays = [1, 2, 3, 4, 5, 6];
  for (const dayOfWeek of openDays) {
    await prisma.availabilityRule.upsert({
      where: { dayOfWeek },
      update: { startTime: "10:00", endTime: "20:00" },
      create: { dayOfWeek, startTime: "10:00", endTime: "20:00" }
    });
  }

  console.log("Seeded yo Dr. admin user, 4 session types, and Mon-Sat 10:00-20:00 availability.");
}

main()
  .catch((error) => {
    console.error("Failed to seed database:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
