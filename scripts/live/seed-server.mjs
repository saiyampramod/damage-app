// Seeds a local Damage server's database with Prisma, for scripts/live-integration.mjs: two
// accounts (you and Bo), a group, a bill in it, a bill on its own with a guest, and one still
// being tagged. Uses the server's own generated client, so it needs the server's folder.
// Run (the integration script does): node $DAMAGE_SERVER_DIR/node_modules/jiti/lib/jiti-cli.mjs
//   scripts/live/seed-server.mjs   with DAMAGE_SERVER_DIR, DATABASE_URL and SEED_RUN set.
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';

const dir = process.env.DAMAGE_SERVER_DIR;
const run = process.env.SEED_RUN ?? Date.now().toString(36);
if (!dir || !process.env.DATABASE_URL) throw new Error('Set DAMAGE_SERVER_DIR and DATABASE_URL.');

const need = createRequire(`${dir}/package.json`);
const { PrismaPg } = await import(need.resolve('@prisma/adapter-pg'));
const { PrismaClient } = await import(`${dir}/src/generated/prisma/client.ts`);
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const ago = (h) => new Date(Date.now() - h * 3_600_000);

try {
  const asha = await prisma.user.create({
    data: { email: `asha+${run}@example.com`, name: 'Asha', upiId: 'asha@okicici', passwordHash: 'not-a-password', emailVerified: new Date() },
  });
  const bo = await prisma.user.create({
    data: { email: `bo+${run}@example.com`, name: 'Bo', upiId: 'bo@ybl', passwordHash: 'not-a-password', emailVerified: new Date() },
  });

  const group = await prisma.group.create({
    data: {
      name: 'Goa test', kind: 'trip', tint: 2, userId: asha.id, createdAt: ago(72),
      members: { create: [{ userId: asha.id }, { userId: bo.id }] },
    },
  });

  // On its own, revealed: you paid ₹1,300; Bo owes ₹500, Cee (a guest) owed ₹300 and has paid.
  const toit = await prisma.bill.create({
    data: { name: 'Toit test', userId: asha.id, status: 'finalized', createdAt: ago(24), finalizedAt: ago(20) },
  });
  const [ta, tb, tc] = await Promise.all([
    prisma.person.create({ data: { billId: toit.id, userId: asha.id, name: 'Asha' } }),
    prisma.person.create({ data: { billId: toit.id, userId: bo.id, name: 'Bo' } }),
    prisma.person.create({ data: { billId: toit.id, name: 'Cee', guestToken: randomBytes(16).toString('hex') } }),
  ]);
  await prisma.item.create({
    data: {
      billId: toit.id, name: 'Pitcher', qty: 1, price: 900, position: 0,
      tags: { create: [ta, tb, tc].map((p) => ({ personId: p.id, qty: 1 / 3 })) },
    },
  });
  await prisma.item.create({
    data: {
      billId: toit.id, name: 'Fries', qty: 2, price: 400, position: 1,
      tags: { create: [ta, tb].map((p) => ({ personId: p.id, qty: 1 })) },
    },
  });
  await prisma.payment.create({ data: { billId: toit.id, personId: ta.id, amount: 1300 } });
  await prisma.settlementMark.create({ data: { billId: toit.id, fromPersonId: tc.id, toPersonId: ta.id } });

  // In the group, revealed: Bo paid ₹6,000, half each, so you owe Bo ₹3,000 through the group.
  const villa = await prisma.bill.create({
    data: { name: 'Villa test', userId: bo.id, groupId: group.id, status: 'finalized', createdAt: ago(48), finalizedAt: ago(47) },
  });
  const [va, vb] = await Promise.all([
    prisma.person.create({ data: { billId: villa.id, userId: asha.id, name: 'Asha' } }),
    prisma.person.create({ data: { billId: villa.id, userId: bo.id, name: 'Bo' } }),
  ]);
  await prisma.item.create({
    data: {
      billId: villa.id, name: 'Villa', qty: 1, price: 6000, position: 0,
      tags: { create: [va, vb].map((p) => ({ personId: p.id, qty: 0.5 })) },
    },
  });
  await prisma.payment.create({ data: { billId: villa.id, personId: vb.id, amount: 6000 } });

  // Bo's, still being tagged: the coffee is nobody's yet.
  const brunch = await prisma.bill.create({ data: { name: 'Brunch test', userId: bo.id, createdAt: ago(2) } });
  const [ba] = await Promise.all([
    prisma.person.create({ data: { billId: brunch.id, userId: asha.id, name: 'Asha' } }),
    prisma.person.create({ data: { billId: brunch.id, userId: bo.id, name: 'Bo' } }),
  ]);
  await prisma.item.create({
    data: { billId: brunch.id, name: 'Pancakes', qty: 2, price: 1000, position: 0, tags: { create: [{ personId: ba.id, qty: 1 }] } },
  });
  await prisma.item.create({ data: { billId: brunch.id, name: 'Coffee', qty: 1, price: 200, position: 1 } });

  console.log(
    JSON.stringify({
      asha: { id: asha.id, email: asha.email },
      bo: { id: bo.id, email: bo.email },
      group: group.id,
      toit: toit.id,
      villa: villa.id,
      brunch: brunch.id,
      cee: tc.id,
    }),
  );
} finally {
  await prisma.$disconnect();
}
