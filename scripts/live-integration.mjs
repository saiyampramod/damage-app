// Live mode against a real Damage server running locally (bill-split's `next dev`, with no email
// set up, so the sign-in code is printed in its log). Seeds the server's database with Prisma
// (scripts/live/seed-server.mjs), signs in through session.ts with the printed code, loads
// everything through api.ts and sync.ts, checks the store, then a write, a token refresh and
// sign out against the real routes. On a server with the write half (bill-split docs/API.md,
// "Writing"), every kind of write the screens make goes through the store to the real routes
// too: tags, who paid, reveal, payments and Undo, Create bill, Quick bill, groups, friends,
// and the reader's error.
//
// Run:
//   DAMAGE_API=http://127.0.0.1:3300 DAMAGE_SERVER_LOG=<the server's log file> \
//   DAMAGE_SERVER_DIR=<bill-split folder> DATABASE_URL=<its database> \
//   node --experimental-strip-types scripts/live-integration.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import './live/register.mjs';
import { items as secure } from './live/stubs/secure-store.mjs';
import { toasts } from './live/stubs/toast.mjs';

process.removeAllListeners('warning');
const { DAMAGE_API, DAMAGE_SERVER_LOG, DAMAGE_SERVER_DIR, DATABASE_URL } = process.env;
if (!DAMAGE_API || !DAMAGE_SERVER_LOG || !DAMAGE_SERVER_DIR || !DATABASE_URL) {
  console.error('Set DAMAGE_API, DAMAGE_SERVER_LOG, DAMAGE_SERVER_DIR and DATABASE_URL.');
  process.exit(2);
}
process.env.EXPO_PUBLIC_API_URL = DAMAGE_API;

const api = await import('../src/data/api.ts');
const session = await import('../src/data/session.ts');
const sync = await import('../src/data/sync.ts');
const store = await import('../src/data/store.ts');
const social = await import('../src/data/social.ts');
const mock = await import('../src/data/mock.ts');
const receipt = await import('../src/data/receipt.ts');

let passed = 0;
async function check(name, f) {
  try {
    await f();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`FAIL  ${name}`);
    throw e;
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Every call the app makes, to check which routes it used.
const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = (url, init = {}) => {
  const u = new URL(url);
  calls.push(`${init.method ?? 'GET'} ${u.pathname}${u.search}`);
  return realFetch(url, init);
};

/* ---------- seed ---------- */

const run = `int${Date.now().toString(36)}`;
const seeded = spawnSync(
  process.execPath,
  [`${DAMAGE_SERVER_DIR}/node_modules/jiti/lib/jiti-cli.mjs`, fileURLToPath(new URL('./live/seed-server.mjs', import.meta.url))],
  { env: { ...process.env, SEED_RUN: run }, encoding: 'utf8' },
);
if (seeded.status !== 0) {
  console.error(seeded.stderr);
  process.exit(1);
}
const ids = JSON.parse(seeded.stdout.trim().split('\n').at(-1));
console.log(`seeded ${ids.asha.email} with a group and three bills`);

/** The sign-in code the dev server printed for this address, after `from` bytes of its log. */
async function codeFor(email, from) {
  for (let i = 0; i < 50; i++) {
    const log = readFileSync(DAMAGE_SERVER_LOG, 'utf8').slice(from);
    const m = [...log.matchAll(/Damage sign-in code for (\S+): (\d{6})/g)].filter((x) => x[1] === email).at(-1);
    if (m) return m[2];
    await sleep(200);
  }
  throw new Error(`no code for ${email} in the server log`);
}

/* ---------- checks ---------- */

console.log('against the real server');

await check('sign in with the emailed code (printed by the dev server)', async () => {
  const from = readFileSync(DAMAGE_SERVER_LOG, 'utf8').length;
  const sent = await session.sendCode(ids.asha.email);
  assert.equal(sent.ok, true);
  await assert.rejects(
    session.verifyCode(ids.asha.email, '000000'),
    (e) => e.code === 'invalid_code' && /code isn.t right/.test(e.message),
  );
  const code = await codeFor(ids.asha.email, from);
  const v = await session.verifyCode(ids.asha.email, code);
  assert.equal(v.isNewUser, false);
  assert.equal(v.user.id, ids.asha.id);
  assert.equal(session.getSession().status, 'signedIn');
  const kept = JSON.parse(secure.get('damage.tokens'));
  assert.ok(kept.accessToken && kept.refreshToken, 'both tokens in secure storage');
});

await check('sync loads every bill, group, receipt and person into the store', async () => {
  await sync.syncNow();
  const byName = (n) => mock.bills.find((b) => b.name === n);
  assert.deepEqual(mock.bills.map((b) => b.name).sort(), ['Brunch test', 'Goa test', 'Toit test', 'Villa test']);
  assert.ok(!JSON.stringify(mock.bills).includes(ids.asha.id), 'your id is ME everywhere');

  const toit = byName('Toit test');
  assert.equal(toit.id, ids.toit);
  assert.equal(toit.status, 'wait');
  assert.equal(toit.total, 1300);
  assert.equal(toit.payer, 'me');
  assert.equal(toit.isOwner, true);
  assert.deepEqual([...toit.people].sort(), ['me', ids.bo.id, ids.cee].sort());
  const fromBo = toit.transfers.find((t) => t.from === ids.bo.id);
  assert.deepEqual([fromBo.to, fromBo.amount, fromBo.done], ['me', 500, false]);
  const fromCee = toit.transfers.find((t) => t.from === ids.cee);
  assert.deepEqual([fromCee.to, fromCee.amount, fromCee.done], ['me', 300, true]);

  const r = store.receiptOf(ids.toit);
  assert.ok(r, 'receipts arrive (one call per bill on a server without ?include=receipts)');
  assert.deepEqual(r.lines.map((l) => [l.name, l.qty, l.price]), [['Pitcher', 1, 900], ['Fries', 2, 400]]);
  assert.deepEqual(r.paid, { me: 1300 });
  assert.equal(Math.round(r.lines[0].tags.me * 3), 1);

  const group = byName('Goa test');
  assert.equal(group.kind, 'group');
  assert.equal(group.groupKind, 'trip');
  assert.equal(group.tint, 2);
  assert.deepEqual(group.people, ['me', ids.bo.id]);
  assert.deepEqual(group.transfers.map((t) => [t.from, t.to, t.amount, t.done]), [['me', ids.bo.id, 3000, false]]);
  const villa = byName('Villa test');
  assert.equal(villa.groupId, ids.group);
  assert.equal(villa.mine, -3000);
  assert.equal(villa.isOwner, false);
  assert.deepEqual(store.billsIn(ids.group).map((b) => b.id), [ids.villa]);

  const brunch = byName('Brunch test');
  assert.equal(brunch.status, 'tag');
  assert.equal(store.receiptOf(ids.brunch).lines.find((l) => l.name === 'Coffee').mode, 'even');

  assert.equal(mock.people.me.name, 'Asha');
  assert.equal(mock.people.me.upi, 'asha@okicici');
  const bo = mock.people[ids.bo.id];
  assert.deepEqual({ name: bo.name, letter: bo.letter, shape: bo.shape }, { name: 'Bo', letter: 'B', shape: 'circle' });
  assert.equal(mock.people[ids.cee].guest, true);

  // The app's own screens' numbers, from the server's bills: Bo owes you ₹500 on Toit, you owe
  // Bo ₹3,000 in Goa; one net per person, and the guest is never in it.
  assert.equal(Math.round(store.nets().get(ids.bo.id)), 500 - 3000);
  assert.equal(store.nets().has(ids.cee), false);
  assert.equal(store.openTagList()[0].name, 'Brunch test', 'waiting on you comes first');
});

// The write half answers GET /api/v1/people; PR #93 alone doesn't.
const hasWrites = await api.api.get('/api/v1/people').then(
  () => true,
  (e) => (e.status === 404 ? false : Promise.reject(e)),
);
console.log(hasWrites ? '  (this server has the write half)' : '  (this server has the read API only)');

if (!hasWrites) {
  await check('no friends endpoint yet: nobody, and no code, never the examples', () => {
    assert.deepEqual(social.friends(), []);
    assert.equal(social.myCode(), '');
    assert.equal(Object.keys(mock.strangers).length, 0);
  });
} else {
  await check('one list call brings every receipt (?include=receipts), and your friend code', async () => {
    const k = calls.length;
    await sync.syncNow();
    const got = calls.slice(k);
    assert.ok(got.includes('GET /api/v1/bills?include=receipts'));
    assert.ok(!got.some((c) => /^GET \/api\/v1\/bills\/[^?]/.test(c)), 'no call per bill');
    assert.match(social.myCode(), /^[A-Z0-9]{6}$/);
    assert.equal(store.billById(ids.brunch).canReveal, false, 'Bo made Brunch: only Bo reveals it');
    assert.equal(store.billById(ids.toit).canReveal, true);
  });
}

await check('Profile: a new name saves through PATCH /api/v1/me', async () => {
  store.saveMyName('Asha Kapoor');
  await sync.idle();
  const me = await api.api.get('/api/v1/me');
  assert.equal(me.name, 'Asha Kapoor');
  assert.equal(session.getSession().user.name, 'Asha Kapoor');
  store.saveMyName('Asha');
  await sync.idle();
});

await check('a payment marked on the phone goes to PUT …/payments (or fails loudly and resyncs)', async () => {
  const toit = store.billById(ids.toit);
  const t = toit.transfers.find((x) => x.from === ids.bo.id);
  toasts.length = 0;
  store.settle([store.toItem(toit, t)]);
  assert.equal(t.done, true);
  await sync.idle();
  await sleep(500);
  await sync.syncNow();
  const after = store.billById(ids.toit).transfers.find((x) => x.from === ids.bo.id);
  if (toasts.length) {
    // A server without the write half: the error is shown and the store goes back to the truth.
    console.log(`      (write half not on this server: "${toasts[0]}")`);
    assert.equal(after.done, false);
  } else {
    assert.equal(after.done, true);
  }
});

/** A write through the store, then the server's answer back in it. */
async function settled() {
  await sync.idle();
  await sleep(50);
}

/** Sign Bo in with the raw API (the app is signed in as you). */
async function signInBo() {
  const from = readFileSync(DAMAGE_SERVER_LOG, 'utf8').length;
  await api.api.post('/api/v1/auth/code', { email: ids.bo.email }, { auth: false });
  const code = await codeFor(ids.bo.email, from);
  const v = await api.api.post('/api/v1/auth/verify', { email: ids.bo.email, code }, { auth: false });
  const as = (method, path, body) =>
    realFetch(`${DAMAGE_API}${path}`, {
      method,
      headers: { Authorization: `Bearer ${v.accessToken}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).then((r) => r.json());
  return as;
}

if (hasWrites) {
  console.log('the write half, through the store');

  await check('Undo on a payment: PUT …/payments done:false, and the server agrees', async () => {
    const toit = store.billById(ids.toit);
    const t = toit.transfers.find((x) => x.from === ids.bo.id);
    assert.equal(t.done, true, 'from the payment marked above');
    store.unsettle(store.toItem(toit, t));
    await settled();
    await sync.syncNow();
    assert.equal(store.billById(ids.toit).transfers.find((x) => x.from === ids.bo.id).done, false);
    assert.equal(store.billById(ids.toit).status, 'wait');
  });

  await check('tags and who paid on Bo’s bill; the reveal is his (403 not_owner, a toast)', async () => {
    const brunch = store.billById(ids.brunch);
    const r = store.receiptOf(ids.brunch);
    const k = calls.length;
    for (const l of r.lines) store.editReceipt(brunch, () => Object.assign(l, receipt.evenAmong(l, ['me'])));
    store.setPaid(brunch, 'me', 1200);
    await settled();
    const sent = calls.slice(k).filter((c) => !c.startsWith('GET'));
    assert.ok(sent.every((c) => /^PUT \/api\/v1\/bills\/[^/]+\/(lines\/[^/]+\/tags|paid)$/.test(c)), sent.join(', '));
    assert.equal(brunch.status, 'close', 'the server says it’s ready to reveal');
    assert.equal(brunch.taggedCount, 1);
    toasts.length = 0;
    store.revealDamage(brunch);
    await settled();
    await sleep(500);
    await sync.syncNow();
    assert.match(toasts.join(' | '), /./, 'the server’s words in a toast');
    assert.equal(store.billById(ids.brunch).status, 'close', 'back to what the server says');
  });

  let made;
  await check('Create bill, add Bo, tag, pay and reveal: the server works out the payment', async () => {
    const temp = store.addReceiptBill('Truffles live', {
      lines: [receipt.newLine('Lemonade', 2, 360), receipt.newLine('Pizza', 3, 1000)],
      tax: 0, service: 0, discount: 0, paid: {},
    });
    const bill = store.billById(temp);
    store.setWho(bill, undefined, ['me', ids.bo.id]);
    await settled();
    made = store.billById(temp);
    assert.notEqual(made.id, temp, 'it has the server’s id');
    assert.deepEqual([...made.people].sort(), ['me', ids.bo.id].sort());
    const r = store.receiptOf(made.id);
    assert.deepEqual(r.lines.map((l) => [l.name, l.qty, l.price]), [['Lemonade', 2, 360], ['Pizza', 3, 1000]], 'whole-line prices, 3 for ₹1,000 to the paisa');
    store.editReceipt(made, () => Object.assign(r.lines[0], receipt.evenAmong(r.lines[0], ['me', ids.bo.id])));
    store.editReceipt(made, () => Object.assign(r.lines[1], receipt.withUnits(r.lines[1], 'me', 1)));
    store.editReceipt(made, () => Object.assign(r.lines[1], receipt.withUnits(r.lines[1], ids.bo.id, 2)));
    store.setPaid(made, 'me', 1360);
    await settled();
    assert.equal(made.status, 'close');
    assert.equal(made.isOwner, true);
    store.revealDamage(made);
    await settled();
    assert.equal(made.status, 'wait');
    // Bo had a lemonade (₹180) and two of three pizzas (₹666.67): he owes you ₹846.67.
    assert.deepEqual(made.transfers.map((t) => [t.from, t.to, Math.round(t.amount), t.done]), [[ids.bo.id, 'me', 847, false]]);
  });

  await check('Quick bill with Bo: one POST, revealed by the server', async () => {
    const id = store.addQuickBill({ name: 'Cab live', amount: 600, ins: ['me', ids.bo.id], paid: { me: 600 } });
    await settled();
    const q = store.billById(id);
    assert.notEqual(q.id, id);
    assert.equal(q.status, 'wait');
    assert.deepEqual(q.transfers.map((t) => [t.from, t.to, t.amount]), [[ids.bo.id, 'me', 300]]);
  });

  let group;
  await check('Create group, move the new bill in, edit it, delete it (bills stay)', async () => {
    const temp = store.addGroup('Pune live', 'trip', [ids.bo.id], 5);
    store.moveBill(made, temp);
    await settled();
    group = store.billById(temp);
    assert.notEqual(group.id, temp);
    assert.equal(made.groupId, group.id);
    assert.equal(group.billCount, 1);
    assert.deepEqual([...group.people].sort(), ['me', ids.bo.id].sort());
    store.editGroup(group, { name: 'Pune, live', groupKind: 'outing', tint: 6 });
    await settled();
    assert.equal(group.name, 'Pune, live');
    assert.equal(group.tint, 6);
    assert.equal(store.deletion(group), 'bills stay');
    store.deleteGroup(group);
    sync.flushDeletes();
    await settled();
    await sleep(500);
    await sync.syncNow();
    assert.equal(store.billById(group.id), undefined);
    assert.equal(store.billById(made.id).groupId, undefined, 'its bill is on its own');
  });

  await check('friends: ask Bo by his code, Bo accepts, and he’s a friend after a sync', async () => {
    const bo = await signInBo();
    const boCode = (await bo('GET', '/api/v1/friends')).code;
    const found = social.findByCode(boCode.toLowerCase());
    assert.equal(found, `code:${boCode}`);
    social.sendRequest(found);
    await settled();
    assert.deepEqual(social.requestsOut(), [ids.bo.id]);
    await bo('POST', `/api/v1/friends/${ids.asha.id}/accept`);
    await sync.syncNow();
    assert.deepEqual(social.friends(), [ids.bo.id]);
    assert.ok(social.friends().every((id) => mock.people[id]), 'friends are in every picker');
  });

  await check('Profile: UPI ID saved and cleared through PATCH /api/v1/me', async () => {
    store.saveMyUpi('asha.k@okhdfc');
    await settled();
    assert.equal((await api.api.get('/api/v1/me')).upiId, 'asha.k@okhdfc');
    store.saveMyUpi(undefined);
    await settled();
    assert.equal((await api.api.get('/api/v1/me')).upiId, null);
  });

  await check('a receipt photo goes to POST /api/v1/receipts/scan; the reader’s error is in words', async () => {
    // A 1×1 PNG. With no reader set up here the server says so, and Check it shows that.
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const k = calls.length;
    const out = await sync.scanReceipt(png).then(
      (x) => ({ ok: x }),
      (e) => ({ err: e }),
    );
    assert.ok(calls.slice(k).includes('POST /api/v1/receipts/scan'));
    if (out.err) {
      assert.ok(out.err instanceof api.ApiError && out.err.status >= 400 && out.err.message.length > 0);
      console.log(`      (no reader here: ${out.err.status} ${out.err.code}: "${out.err.message}")`);
    } else {
      assert.ok(Array.isArray(out.ok.receipt.lines));
    }
  });
}

await check('an expiring access token is refreshed; the new refresh token is kept, the old one is spent', async () => {
  const before = await api.currentTokens();
  await api.saveTokens({ ...before, accessTokenExpiresAt: new Date(Date.now() - 1000).toISOString() });
  const me = await api.api.get('/api/v1/me');
  assert.equal(me.id, ids.asha.id);
  const after = JSON.parse(secure.get('damage.tokens'));
  assert.notEqual(after.refreshToken, before.refreshToken);
  assert.notEqual(after.accessToken, before.accessToken);
  // The old one, straight after: the server calls that a race, and revokes nothing.
  await assert.rejects(
    api.api.post('/api/v1/auth/refresh', { refreshToken: before.refreshToken }, { auth: false }),
    (e) => e.status === 409 && e.code === 'refresh_in_progress',
  );
  const still = await api.api.get('/api/v1/me');
  assert.equal(still.id, ids.asha.id, 'still signed in');
});

await check('a 401 not_authenticated mid-session refreshes once and retries', async () => {
  const t = await api.currentTokens();
  await api.saveTokens({ ...t, accessToken: `${t.accessToken}x` });
  const me = await api.api.get('/api/v1/me');
  assert.equal(me.id, ids.asha.id);
  assert.notEqual(JSON.parse(secure.get('damage.tokens')).refreshToken, t.refreshToken);
});

await check('sign out: the server ends the session, the phone forgets everything', async () => {
  const t = await api.currentTokens();
  await session.signOut();
  assert.equal(session.getSession().status, 'signedOut');
  assert.equal(secure.size, 0);
  assert.equal(mock.bills.length, 0);
  assert.deepEqual(Object.keys(mock.people), ['me']);
  await assert.rejects(
    api.api.post('/api/v1/auth/refresh', { refreshToken: t.refreshToken }, { auth: false }),
    (e) => e.status === 401 && e.code === 'session_ended',
  );
});

console.log(`\n${passed} checks passed against ${DAMAGE_API}`);
process.exit(0);
