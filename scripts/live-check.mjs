// Live mode, checked without a server: the id mapping and the conversion of docs/API.md's
// shapes (src/data/wire.ts), the store filled from them (sync.ts), every write the screens make
// sent the way bill-split's docs/API.md ("Writing") says, against a fake fetch, and the token refresh
// rules in api.ts.
// Run: node --experimental-strip-types scripts/live-check.mjs   (Node 22.6 or later)
import assert from 'node:assert/strict';

import './live/register.mjs';
import { items as secure } from './live/stubs/secure-store.mjs';
import { toasts } from './live/stubs/toast.mjs';

process.removeAllListeners('warning');
process.env.EXPO_PUBLIC_API_URL ??= 'http://api.test';

const wire = await import('../src/data/wire.ts');
const api = await import('../src/data/api.ts');
const session = await import('../src/data/session.ts');
const sync = await import('../src/data/sync.ts');
const store = await import('../src/data/store.ts');
const social = await import('../src/data/social.ts');
const mock = await import('../src/data/mock.ts');
const receiptMaths = await import('../src/data/receipt.ts');
const activity = await import('../src/data/activity.ts');
const recurring = await import('../src/data/recurring.ts');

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
const clone = (x) => JSON.parse(JSON.stringify(x));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- fixtures, shaped like docs/API.md ---------- */

const ME_ID = 'u_me';
const LIST = {
  me: ME_ID,
  bills: [
    {
      id: 'g1', kind: 'group', name: 'Goa', date: '2026-11-01T10:00:00.000Z', status: 'wait', total: 6000,
      people: ['u_me', 'u_jay'], groupKind: 'trip', tint: 2, billCount: 1,
      transfers: [{ from: 'u_me', to: 'u_jay', amount: 3000, done: false, currency: 'INR' }],
      currency: 'INR', isOwner: true, openBillCount: 0,
    },
    {
      id: 'b1', kind: 'bill', name: 'Toit', date: '2026-11-10T19:30:00.000Z', status: 'wait', total: 1300,
      people: ['u_me', 'u_jay', 's_cee'], payer: 'u_me', taggedCount: 3,
      transfers: [
        { from: 'u_jay', to: 'u_me', amount: 700, done: false },
        { from: 's_cee', to: 'u_me', amount: 300, done: true },
      ],
      currency: 'INR', isOwner: true, canReveal: true,
    },
    {
      id: 'b2', kind: 'bill', name: 'Villa', date: '2026-11-02T08:00:00.000Z', status: 'wait', total: 6000,
      people: ['u_me', 'u_jay'], payer: 'u_jay', taggedCount: 2,
      transfers: [{ from: 'u_me', to: 'u_jay', amount: 3000, done: false }],
      groupId: 'g1', mine: -3000, currency: 'INR', isOwner: false, canReveal: false,
    },
    {
      id: 'b3', kind: 'bill', name: 'Brunch', date: '2026-11-09T09:00:00.000Z', status: 'tag', total: 1200,
      people: ['u_me', 'u_jay'], taggedCount: 1, transfers: [], currency: 'INR', isOwner: false, canReveal: false,
    },
    {
      id: 'b4', kind: 'bill', name: 'Chai', date: '2026-11-08T16:00:00.000Z', status: 'close', total: 100,
      people: ['u_me', 'u_jay'], payer: 'u_jay', taggedCount: 2, transfers: [], currency: 'INR', isOwner: false,
    },
  ],
  people: [
    { id: 'u_me', name: 'Asha on the bill', upi: 'asha@okicici' },
    { id: 'u_jay', name: 'Jay', upi: 'jay@ybl' },
    { id: 's_cee', name: 'Cee', guest: true },
  ],
  receipts: {
    b1: {
      lines: [
        { id: 'i1', name: 'Pitcher', qty: 1, price: 900, mode: 'even', tags: { u_me: 1 / 3, u_jay: 1 / 3, s_cee: 1 / 3 } },
        { id: 'i2', name: 'Fries', qty: 2, price: 400, mode: 'units', tags: { u_me: 1, u_jay: 1 } },
      ],
      tax: 0, service: 0, discount: 0, paid: { u_me: 1300 },
    },
    b2: {
      lines: [{ id: 'i3', name: 'Villa', qty: 1, price: 6000, mode: 'even', tags: { u_me: 0.5, u_jay: 0.5 } }],
      tax: 0, service: 0, discount: 0, paid: { u_jay: 6000 },
    },
    b3: {
      lines: [
        { id: 'i4', name: 'Pancakes', qty: 2, price: 1000, mode: 'units', tags: { u_me: 1 } },
        { id: 'i5', name: 'Coffee', qty: 1, price: 200, mode: 'even', tags: {} },
      ],
      tax: 0, service: 0, discount: 0, paid: {},
    },
    b4: {
      lines: [{ id: 'i6', name: 'Chai', qty: 2, price: 100, mode: 'units', tags: { u_me: 1, u_jay: 1 } }],
      tax: 0, service: 0, discount: 0, paid: { u_jay: 100 },
    },
  },
};
const PEOPLE = { me: ME_ID, people: [{ id: 'u_jay', name: 'Jay' }, { id: 'u_om', name: 'om', upi: 'om@okaxis' }] };
const FRIENDS = {
  me: ME_ID,
  code: 'ASHA42',
  friends: [{ id: 'u_jay', name: 'Jay', upi: 'jay@ybl' }],
  incoming: [{ id: 'u_kay', name: 'Kay', code: 'KAY123' }],
  outgoing: [],
  suggested: [{ id: 'u_lee', name: 'Lee' }],
};

/* ---------- 1. ids and the conversion in ---------- */

console.log('wire: the server’s shapes as the app’s');

await check('your id becomes ME everywhere, and nowhere else', () => {
  const d = wire.appData(LIST, PEOPLE.people);
  assert.ok(!JSON.stringify(d).includes(ME_ID), 'no trace of the server’s id for you');
  const b1 = d.bills.find((b) => b.id === 'b1');
  assert.deepEqual(b1.people, ['me', 'u_jay', 's_cee']);
  assert.equal(b1.payer, 'me');
  assert.deepEqual(b1.transfers.map((t) => [t.from, t.to, t.done]), [['u_jay', 'me', false], ['s_cee', 'me', true]]);
  const g1 = d.bills.find((b) => b.id === 'g1');
  assert.deepEqual(g1.people, ['me', 'u_jay']);
  assert.equal(g1.transfers[0].from, 'me');
  assert.equal(g1.groupKind, 'trip');
  assert.equal(g1.tint, 2);
  assert.ok(!('currency' in g1.transfers[0]), 'a transfer is just the app’s fields');
  assert.deepEqual(Object.keys(d.receipts.b1.lines[0].tags).sort(), ['me', 's_cee', 'u_jay']);
  assert.deepEqual(d.receipts.b1.paid, { me: 1300 });
  assert.deepEqual(Object.keys(d.receipts).sort(), ['b1', 'b2', 'b3', 'b4'], 'receipts for bills, none for the group');
});

await check('people get the fields the app draws with', () => {
  const d = wire.appData(LIST, PEOPLE.people);
  assert.deepEqual(d.people.me, { id: 'me', name: 'Asha on the bill', letter: 'A', shape: 'circle', upi: 'asha@okicici' });
  assert.deepEqual(d.people.s_cee, { id: 's_cee', name: 'Cee', letter: 'C', shape: 'circle', guest: true });
  assert.equal(d.people.u_om.letter, 'O', 'the letter is the first letter, in capitals');
  assert.equal(d.people.u_jay.upi, 'jay@ybl', 'the fuller entry wins');
  assert.equal(wire.letterFor('  émile'), 'É');
});

await check('bills keep their fields; dates become days on this phone', () => {
  const d = wire.appData(LIST);
  const b2 = d.bills.find((b) => b.id === 'b2');
  assert.equal(b2.groupId, 'g1');
  assert.equal(b2.mine, -3000);
  assert.equal(b2.isOwner, false);
  assert.equal(b2.canReveal, false);
  assert.equal(d.bills.find((b) => b.id === 'b1').canReveal, true);
  assert.equal(d.bills.find((b) => b.id === 'b4').canReveal, undefined, 'an older server sends only isOwner');
  assert.match(b2.date, /^\d{4}-\d{2}-\d{2}$/);
  const local = new Date('2026-11-10T19:30:00.000Z');
  const day = `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
  assert.equal(d.bills.find((b) => b.id === 'b1').date, day);
  assert.equal(d.receipts.b3.lines[1].mode, 'even');
  assert.equal(d.receipts.b3.lines[0].mode, 'units');
});

await check('a payment marked paid keeps its time; an open one, a bad time or an older server has none', () => {
  const ids = { me: 'u-me' };
  const at = '2026-12-12T01:07:00.000Z';
  assert.equal(wire.appTransfer(ids, { from: 'u-r', to: 'u-me', amount: 1575, done: true, paidAt: at }).paidAt, Date.parse(at));
  assert.equal(wire.appTransfer(ids, { from: 'u-r', to: 'u-me', amount: 1575, done: false, paidAt: at }).paidAt, undefined);
  assert.equal(wire.appTransfer(ids, { from: 'u-r', to: 'u-me', amount: 1575, done: true, paidAt: 'nonsense' }).paidAt, undefined);
  assert.equal('paidAt' in wire.appTransfer(ids, { from: 'u-r', to: 'u-me', amount: 1575, done: true }), false);
});

await check('the activity feed comes in as the app’s events, in its ids, kinds it has no line for left out', async () => {
  const activity = await import('../src/data/activity.ts');
  activity.takeActivity({
    me: 'u-me',
    events: [
      { kind: 'paid', person: 'u-r', to: 'u-me', billId: 'b1', amount: 1575, at: '2026-12-12T01:07:00.000Z' },
      { kind: 'revealed', person: 'u-me', billId: 'b1', at: '2026-12-11T22:00:00.000Z' },
      { kind: 'joined', person: 'u-r', billId: 'g1', at: '2026-12-11T20:00:00.000Z' },
      { kind: 'paid', person: 'u-r', to: 'u-me', billId: 'b1', amount: 5, at: 'not a time' },
    ],
  });
  const mineNow = activity.feed().filter((e) => String(e.id).startsWith('srv-'));
  // Kept to the last 30 days, so only what's recent enough shows; the shapes are what matter here.
  for (const e of mineNow) assert.ok(['paid', 'revealed'].includes(e.kind));
  const paid = mineNow.find((e) => e.kind === 'paid');
  if (paid) {
    assert.equal(paid.person, 'u-r');
    assert.equal(paid.to, 'me');
    assert.equal(paid.amount, 1575);
  }
  activity.takeActivity({ me: 'u-me', events: [] });
});

await check('an older server’s list: receipts from one call per bill', () => {
  const { receipts, ...noReceipts } = LIST;
  const d = wire.appData(noReceipts, [], { b1: receipts.b1 });
  assert.deepEqual(Object.keys(d.receipts), ['b1']);
});

/* ---------- 2. the conversion out ---------- */

console.log('wire: the app’s changes as the server’s');

const IDS = { me: ME_ID };

await check('a new bill: prices per unit (and the whole line), your id swapped back', () => {
  const r = {
    lines: [
      { id: 'l1', name: 'Lemonade', qty: 2, price: 360, mode: 'even', tags: {} },
      { id: 'l2', name: 'Cab', qty: 1, price: 300, mode: 'even', tags: { me: 0.5, u_jay: 0.5 }, extra: true, category: 'cab' },
    ],
    tax: 18, service: 0, discount: 0, rates: { tax: 5 }, paid: { me: 678 },
  };
  const bill = { id: 'r1', kind: 'bill', name: 'Truffles', date: '2026-11-11', status: 'tag', total: 0, people: ['me'], transfers: [] };
  const body = wire.newBillBody(IDS, bill, r, { reveal: false, people: ['u_jay'], groupId: 'g1', scanId: 'scan9' });
  assert.deepEqual(body, {
    name: 'Truffles',
    date: '2026-11-11',
    groupId: 'g1',
    people: ['u_jay'],
    receipt: {
      lines: [
        { name: 'Lemonade', qty: 2, price: 180, total: 360, extra: false, category: null },
        { name: 'Cab', qty: 1, price: 300, total: 300, extra: true, category: 'cab', tags: { u_me: 0.5, u_jay: 0.5 } },
      ],
      tax: 18, service: 0, discount: 0, rates: { tax: 5 }, paid: { u_me: 678 },
    },
    reveal: false,
    scanId: 'scan9',
  });
  const thirds = wire.lineOut(IDS, { id: 'x', name: 'Pizza', qty: 3, price: 1000, mode: 'even', tags: {} }, false);
  assert.equal(thirds.total, 1000, '3 for ₹1,000 stays ₹1,000: the whole line goes too');
});

await check('a receipt edit: known lines keep their id, new ones bring their tags', () => {
  const r = {
    lines: [
      { id: 'i4', name: 'Pancakes', qty: 2, price: 1000, mode: 'units', tags: { me: 1 } },
      { id: 'lnew', name: 'Juice', qty: 2, price: 300, mode: 'even', tags: { me: 2 } },
    ],
    tax: 0, service: 50, discount: 0, paid: {},
  };
  const body = wire.receiptBody(IDS, r, new Set(['i4', 'i5']));
  assert.deepEqual(body.lines, [
    { id: 'i4', name: 'Pancakes', qty: 2, price: 500, total: 1000, extra: false, category: null },
    { name: 'Juice', qty: 2, price: 150, total: 300, extra: false, category: null, tags: { u_me: 2 } },
  ]);
  assert.equal(body.service, 50);
  assert.deepEqual(wire.tagsBody(IDS, r.lines[0]), { tags: { u_me: 1 } });
  assert.deepEqual(wire.paidBody(IDS, { ...r, paid: { me: 600, u_jay: 0 } }), { paid: { u_me: 600 } });
});

await check('people and groups go out by account id, without you', () => {
  const bill = { people: ['me', 'u_jay', 's_cee'] };
  assert.deepEqual(wire.peopleBody(IDS, bill), { people: ['u_jay', 's_cee'] });
  const g = { name: 'Trip', groupKind: 'trip', tint: 3, people: ['me', 'u_jay'] };
  assert.deepEqual(wire.groupBody(IDS, g), { name: 'Trip', kind: 'trip', tint: 3, people: ['u_jay'] });
  assert.equal(wire.toWire(IDS, 'me'), ME_ID);
  assert.equal(wire.toApp(IDS, ME_ID), 'me');
  assert.equal(wire.toApp(IDS, 'u_jay'), 'u_jay');
});

await check('what changed on a receipt', () => {
  const base = wire.appReceipt(IDS, LIST.receipts.b3);
  const same = wire.cloneReceipt(base);
  assert.deepEqual(wire.receiptDiff(base, same), { lines: false, tags: [], paid: false });
  const tagged = wire.cloneReceipt(base);
  tagged.lines[1].tags = { me: 1 };
  tagged.paid = { me: 1200 };
  assert.deepEqual(wire.receiptDiff(base, tagged), { lines: false, tags: ['i5'], paid: true });
  const added = wire.cloneReceipt(base);
  added.lines.push(receiptMaths.newLine('Juice', 1, 90));
  assert.equal(wire.receiptDiff(base, added).lines, true);
  const renamed = wire.cloneReceipt(base);
  renamed.lines[0].name = 'Waffles';
  assert.equal(wire.receiptDiff(base, renamed).lines, true);
  const evened = wire.cloneReceipt(base);
  evened.lines[0].tags = { me: 1 + 1e-9 };
  assert.deepEqual(wire.receiptDiff(base, evened).tags, [], 'a rounding hair is not a change');
});

await check('lines made on the phone take the server’s ids; rates survive an answer without them', () => {
  const phone = {
    lines: [
      { id: 'i4', name: 'Pancakes', qty: 2, price: 1000, mode: 'units', tags: {} },
      { id: 'lA', name: 'Juice', qty: 2, price: 300, mode: 'even', tags: {} },
      { id: 'lB', name: 'Juice', qty: 1, price: 150, mode: 'even', tags: {} },
    ],
    tax: 72.5, service: 0, discount: 0, rates: { tax: 5 }, paid: {},
  };
  const server = {
    lines: [
      { id: 'i4', name: 'Pancakes', qty: 2, price: 1000, mode: 'units', tags: {} },
      { id: 'sX', name: 'Juice', qty: 2, price: 300, mode: 'even', tags: {} },
      { id: 'sY', name: 'Juice', qty: 1, price: 150, mode: 'even', tags: {} },
    ],
    tax: 72.5, service: 0, discount: 0, paid: {},
  };
  wire.absorbLineIds(phone, server);
  assert.deepEqual(phone.lines.map((l) => l.id), ['i4', 'sX', 'sY']);
  assert.deepEqual(wire.keepRates(phone, server), { tax: 5 });
  assert.equal(wire.keepRates(phone, { ...server, tax: 60 }), undefined, 'a rate the amount no longer matches goes');
});

/* ---------- 3. the store and every write, against a fake server ---------- */

console.log('sync: the store from the server, and every write');

/** A small server that keeps bills in docs/API.md's shapes and answers the write contract. */
function fakeServer() {
  const db = { list: clone(LIST), people: clone(PEOPLE), friends: clone(FRIENDS), me: { id: ME_ID, name: 'Asha', email: 'asha@example.com', upiId: 'asha@okicici', defaultCurrency: null } };
  const calls = [];
  let n = 0;
  const bill = (id) => db.list.bills.find((b) => b.id === id);
  const people = () => db.list.people;
  const billAnswer = (id) => {
    const b = bill(id);
    const a = { me: ME_ID, bill: clone(b), receipt: clone(db.list.receipts[id]), people: clone(people()), shares: {} };
    if (b.groupId) a.group = clone(bill(b.groupId));
    return a;
  };
  const groupAnswer = (id) => ({
    me: ME_ID,
    group: clone(bill(id)),
    people: clone(people()),
    bills: db.list.bills.filter((b) => b.groupId === id).map((b) => ({ bill: clone(b), receipt: clone(db.list.receipts[b.id]) })),
  });
  const err = (status, code, message) => ({ status, body: { error: { code, message } } });
  const routes = [];
  const on = (method, re, f) => routes.push({ method, re, f });
  // bill-split's docs/API.md: a line's `total` (the whole line) wins over its per-unit `price`.
  const fixLines = (lines, old = []) =>
    lines.map((l) => ({
      id: l.id ?? `s${++n}`,
      name: l.name,
      qty: l.qty,
      price: l.total ?? Math.round(l.price * l.qty * 100) / 100,
      mode: 'units',
      tags: l.tags ?? old.find((o) => o.id === l.id)?.tags ?? {},
      ...(l.extra ? { extra: true } : {}),
    }));

  on('POST', /^\/api\/v1\/auth\/verify$/, () => ({
    status: 200,
    body: {
      user: { id: ME_ID, name: 'Asha', email: 'asha@example.com', upiId: 'asha@okicici' },
      isNewUser: false,
      accessToken: 'acc-1', accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
      refreshToken: 'ref-1', refreshTokenExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    },
  }));
  on('GET', /^\/api\/v1\/bills\?include=receipts$/, () => ({ status: 200, body: clone(db.list) }));
  on('GET', /^\/api\/v1\/people$/, () => ({ status: 200, body: clone(db.people) }));
  on('GET', /^\/api\/v1\/friends$/, () => ({ status: 200, body: clone(db.friends) }));
  on('GET', /^\/api\/v1\/bills\/([^/]+)$/, (m) =>
    bill(m[1]) ? { status: 200, body: bill(m[1]).kind === 'group' ? groupAnswer(m[1]) : billAnswer(m[1]) } : err(404, 'not_found', 'That bill isn’t there.'),
  );
  on('PUT', /^\/api\/v1\/bills\/([^/]+)\/payments$/, (m, body) => {
    const b = bill(m[1]);
    const t = b.transfers.find((x) => x.from === body.from && x.to === body.to);
    if (!t) return err(404, 'not_found', 'No such payment.');
    t.done = body.done;
    b.status = b.transfers.every((x) => x.done) ? 'settled' : 'wait';
    return { status: 200, body: b.kind === 'group' ? groupAnswer(b.id) : billAnswer(b.id) };
  });
  on('PUT', /^\/api\/v1\/bills\/([^/]+)\/lines\/([^/]+)\/tags$/, (m, body) => {
    const line = db.list.receipts[m[1]].lines.find((l) => l.id === m[2]);
    line.tags = body.tags;
    bill(m[1]).taggedCount = 2;
    return { status: 200, body: billAnswer(m[1]) };
  });
  on('PUT', /^\/api\/v1\/bills\/([^/]+)\/paid$/, (m, body) => {
    db.list.receipts[m[1]].paid = body.paid;
    bill(m[1]).status = 'close';
    return { status: 200, body: billAnswer(m[1]) };
  });
  on('PUT', /^\/api\/v1\/bills\/([^/]+)\/receipt$/, (m, body) => {
    const r = db.list.receipts[m[1]];
    r.lines = fixLines(body.lines, r.lines);
    Object.assign(r, { tax: body.tax, service: body.service, discount: body.discount });
    return { status: 200, body: billAnswer(m[1]) };
  });
  on('POST', /^\/api\/v1\/bills\/([^/]+)\/reveal$/, (m) =>
    bill(m[1]).isOwner ? { status: 200, body: billAnswer(m[1]) } : err(403, 'not_owner', 'Only the bill’s maker can reveal it.'),
  );
  on('PUT', /^\/api\/v1\/bills\/([^/]+)\/people$/, (m, body) => {
    bill(m[1]).people = [ME_ID, ...body.people];
    return { status: 200, body: billAnswer(m[1]) };
  });
  on('PUT', /^\/api\/v1\/bills\/([^/]+)\/group$/, (m, body) => {
    const b = bill(m[1]);
    const left = b.groupId;
    if (body.groupId) b.groupId = body.groupId;
    else delete b.groupId;
    const a = billAnswer(m[1]);
    if (left && left !== body.groupId) {
      bill(left).billCount = db.list.bills.filter((x) => x.groupId === left).length;
      a.leftGroup = clone(bill(left));
    }
    return { status: 200, body: a };
  });
  on('POST', /^\/api\/v1\/bills$/, (_m, body) => {
    const id = `nb${++n}`;
    const people = [ME_ID, ...(body.people ?? [])];
    db.list.bills.unshift({
      id, kind: 'bill', name: body.name, date: `${body.date}T12:00:00.000Z`, status: body.reveal ? 'wait' : 'tag',
      total: body.receipt.lines.reduce((a, l) => a + (l.total ?? l.price * l.qty), 0), people, taggedCount: 0,
      transfers: body.reveal ? [{ from: 'u_jay', to: ME_ID, amount: 300, done: false }] : [],
      ...(body.groupId ? { groupId: body.groupId } : {}), currency: 'INR', isOwner: true, canReveal: true,
    });
    db.list.receipts[id] = { lines: fixLines(body.receipt.lines), tax: body.receipt.tax, service: body.receipt.service, discount: body.receipt.discount, rates: body.receipt.rates, paid: body.receipt.paid ?? {} };
    return { status: 201, body: billAnswer(id) };
  });
  on('POST', /^\/api\/v1\/groups$/, (_m, body) => {
    const id = `ng${++n}`;
    db.list.bills.unshift({
      id, kind: 'group', name: body.name, date: new Date().toISOString(), status: 'wait', total: 0,
      people: [ME_ID, ...body.people], groupKind: body.kind, tint: body.tint, billCount: 0, transfers: [], currency: 'INR', isOwner: true,
    });
    return { status: 201, body: groupAnswer(id) };
  });
  on('PATCH', /^\/api\/v1\/groups\/([^/]+)$/, (m, body) => {
    const g = bill(m[1]);
    Object.assign(g, { name: body.name ?? g.name, groupKind: body.kind ?? g.groupKind, tint: body.tint ?? g.tint });
    return { status: 200, body: groupAnswer(m[1]) };
  });
  on('PUT', /^\/api\/v1\/groups\/([^/]+)\/people$/, (m, body) => {
    bill(m[1]).people = [ME_ID, ...body.people];
    return { status: 200, body: groupAnswer(m[1]) };
  });
  on('DELETE', /^\/api\/v1\/groups\/([^/]+)$/, (m) => {
    db.list.bills = db.list.bills.filter((b) => b.id !== m[1]);
    db.list.bills.forEach((b) => b.groupId === m[1] && delete b.groupId);
    return { status: 200, body: { ok: true, bills: 'stay' } };
  });
  on('PATCH', /^\/api\/v1\/me$/, (_m, body) => {
    if (body.name !== undefined) db.me.name = body.name;
    if (body.upiId !== undefined) db.me.upiId = body.upiId;
    return { status: 200, body: clone(db.me) };
  });
  on('DELETE', /^\/api\/v1\/me$/, () =>
    db.refuseDelete ? err(409, 'busy', 'Try again in a moment.') : { status: 200, body: { ok: true } },
  );
  on('POST', /^\/api\/v1\/friends$/, (_m, body) => {
    if (body.code !== 'LEE777') return err(404, 'not_found', 'Nobody has that code.');
    db.friends.outgoing = [{ id: 'u_lee', name: 'Lee' }];
    db.friends.suggested = [];
    return { status: 200, body: clone(db.friends) };
  });
  on('POST', /^\/api\/v1\/friends\/([^/]+)\/accept$/, (m) => {
    const p = db.friends.incoming.find((x) => x.id === m[1]);
    db.friends.incoming = db.friends.incoming.filter((x) => x.id !== m[1]);
    db.friends.friends.push(p);
    return { status: 200, body: clone(db.friends) };
  });

  async function fetch(url, init = {}) {
    const u = new URL(url);
    const path = u.pathname + u.search;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method ?? 'GET', path, body, headers: init.headers ?? {} });
    for (const r of routes) {
      const m = r.method === (init.method ?? 'GET') && path.match(r.re);
      if (m) {
        const out = r.f(m, body);
        await sleep(2);
        return new Response(JSON.stringify(out.body), { status: out.status, headers: { 'Content-Type': 'application/json' } });
      }
    }
    return new Response('<html>Not found</html>', { status: 404 });
  }
  return { db, calls, fetch };
}

const srv = fakeServer();
globalThis.fetch = srv.fetch;
const writes = () => srv.calls.filter((c) => c.method !== 'GET');
const since = (k) => srv.calls.slice(k).map((c) => `${c.method} ${c.path}`);

await check('nothing from the examples in live mode', () => {
  assert.deepEqual(Object.keys(mock.people), ['me']);
  assert.equal(mock.bills.length, 0);
  assert.equal(Object.keys(mock.strangers).length, 0);
  assert.equal(recurring.recurringList().length, 0);
  assert.equal(activity.pendingClaims().length, 0);
  assert.equal(activity.feed().length, 0);
  assert.equal(social.friends().length, 0);
  assert.equal(social.myCode(), '');
});

await check('sign in: tokens kept in secure storage, then the store is replaced from the server', async () => {
  const s = await session.verifyCode('asha@example.com', '123456');
  assert.equal(s.isNewUser, false);
  assert.equal(session.getSession().status, 'signedIn');
  assert.equal(JSON.parse(secure.get('damage.tokens')).refreshToken, 'ref-1');
  assert.equal(JSON.parse(secure.get('damage.user')).user.id, ME_ID);
  await sync.syncNow();
  assert.deepEqual(
    srv.calls.map((c) => c.path).filter((p) => /^\/api\/v1\/(bills|people|friends)/.test(p)).sort(),
    ['/api/v1/bills?include=receipts', '/api/v1/friends', '/api/v1/people'],
  );
  assert.ok(store.billById('b1') && store.billById('g1'));
  assert.equal(mock.bills.length, 5);
  assert.equal(mock.people.me.name, 'Asha', 'you are your account, not a seat on a bill');
  assert.equal(mock.people.me.upi, 'asha@okicici');
  assert.equal(mock.people.u_om.name, 'om', 'people from GET /people');
  assert.equal(store.receiptOf('b1').paid.me, 1300);
  assert.equal(store.billsIn('g1').length, 1);
  // The app's own sums read the server's bills: Jay owes you ₹700 on Toit, you owe ₹3,000 in Goa.
  const nets = store.nets();
  assert.equal(Math.round(nets.get('u_jay')), 700 - 3000);
  assert.equal(nets.has('s_cee'), false, 'a guest is never in totals');
});

await check('friends, requests, people you may know and your code come from the server', () => {
  assert.deepEqual(social.friends(), ['u_jay']);
  assert.deepEqual(social.requestsIn(), ['u_kay']);
  assert.deepEqual(social.suggestions(), ['u_lee']);
  assert.equal(social.myCode(), 'ASHA42');
  assert.equal(social.myLink(), 'damage.app/f/ASHA42');
  assert.equal(activity.needsOk(), 1, 'the bell counts the real friend request');
});

await check('every call carries the bearer token and the app version', () => {
  const c = srv.calls.find((x) => x.path === '/api/v1/people');
  assert.equal(c.headers.Authorization, 'Bearer acc-1');
  assert.equal(c.headers['X-App-Version'], '1.0.0');
  const v = srv.calls.find((x) => x.path === '/api/v1/auth/verify');
  assert.equal(v.headers.Authorization, undefined, 'sign-in carries no token');
});

await check('settle: instant, then PUT …/payments; Undo sends it back', async () => {
  const b1 = store.billById('b1');
  const t = b1.transfers.find((x) => x.from === 'u_jay');
  const k = srv.calls.length;
  const undo = store.settle([store.toItem(b1, t)]);
  assert.equal(t.done, true, 'the screen sees it at once');
  await sync.idle();
  const last = writes().at(-1);
  assert.deepEqual([last.method, last.path, last.body], ['PUT', '/api/v1/bills/b1/payments', { from: 'u_jay', to: ME_ID, amount: 700, done: true }]);
  assert.equal(store.billById('b1').status, 'settled', 'the server’s answer is in');
  undo();
  await sync.idle();
  assert.equal(writes().at(-1).body.done, false);
  assert.equal(store.billById('b1').status, 'wait');
  assert.equal(srv.calls.length - k, 2);
});

await check('a burst of taps goes out as the difference, and the server’s numbers win', async () => {
  const b3 = store.billById('b3');
  const r = store.receiptOf('b3');
  const k = srv.calls.length;
  const coffee = r.lines.find((l) => l.id === 'i5');
  store.editReceipt(b3, () => Object.assign(coffee, receiptMaths.plus(coffee, 'me')));
  store.setPaid(b3, 'me', 1200);
  assert.equal(r.paid.me, 1200);
  await sync.idle();
  assert.deepEqual(since(k), ['PUT /api/v1/bills/b3/lines/i5/tags', 'PUT /api/v1/bills/b3/paid']);
  assert.deepEqual(srv.calls[k].body, { tags: { u_me: 1 } });
  assert.deepEqual(srv.calls[k + 1].body, { paid: { u_me: 1200 } });
  assert.equal(b3.taggedCount, 2, 'taken from the server’s answer');
  assert.equal(b3.status, 'close');
});

await check('an item added: PUT …/receipt, and the new line takes the server’s id', async () => {
  const b3 = store.billById('b3');
  const k = srv.calls.length;
  store.editReceipt(b3, (x) => x.lines.push(receiptMaths.newLine('Juice', 2, 300)));
  await sync.idle();
  // You'd paid the whole bill, so you still have (the store's rule for a single payer).
  assert.deepEqual(since(k), ['PUT /api/v1/bills/b3/receipt', 'PUT /api/v1/bills/b3/paid']);
  assert.deepEqual(srv.calls[k].body.lines.map((l) => [l.id, l.name, l.price, l.total]), [
    ['i4', 'Pancakes', 500, 1000],
    ['i5', 'Coffee', 200, 200],
    [undefined, 'Juice', 150, 300],
  ]);
  assert.deepEqual(srv.calls[k + 1].body, { paid: { u_me: 1500 } });
  const juice = store.receiptOf('b3').lines.find((l) => l.name === 'Juice');
  assert.match(juice.id, /^s\d+$/);
  assert.equal(juice.price, 300);
});

await check('owner-only: 403 not_owner is a toast with the server’s words, then a resync', async () => {
  const b4 = store.billById('b4');
  const k = srv.calls.length;
  store.revealDamage(b4);
  assert.equal(b4.status, 'wait', 'revealed on the phone at once');
  await sync.idle();
  await sleep(400);
  await sync.syncNow();
  assert.ok(toasts.includes('Only the bill’s maker can reveal it.'));
  assert.ok(since(k).includes('POST /api/v1/bills/b4/reveal'));
  assert.ok(since(k).includes('GET /api/v1/bills?include=receipts'), 'synced again');
  assert.equal(store.billById('b4').status, 'close', 'back to what the server says');
  assert.deepEqual(store.billById('b4').transfers, []);
});

let made;
await check('Create bill: a temporary id at once, the server’s id after; what follows waits for it', async () => {
  const k = srv.calls.length;
  const temp = store.addReceiptBill(
    'Truffles',
    {
      lines: [receiptMaths.newLine('Lemonade', 2, 360), receiptMaths.newLine('Nachos', 1, 450)],
      tax: 40.5, service: 0, discount: 0, rates: { tax: 5 }, paid: {},
    },
    undefined,
    'scan7',
  );
  assert.match(temp, /^r/);
  const bill = store.billById(temp);
  store.setWho(bill, undefined, ['me', 'u_jay']);
  await sync.idle();
  const post = srv.calls[k];
  assert.equal(`${post.method} ${post.path}`, 'POST /api/v1/bills');
  assert.ok(post.headers['Idempotency-Key'], 'a create carries an Idempotency-Key');
  assert.deepEqual(post.body.receipt.lines.map((l) => [l.name, l.qty, l.price, l.total]), [['Lemonade', 2, 180, 360], ['Nachos', 1, 450, 450]]);
  assert.deepEqual(post.body.receipt.rates, { tax: 5 });
  assert.equal(post.body.scanId, 'scan7');
  assert.equal(post.body.people, undefined, 'a bill from Check it starts with just you');
  assert.deepEqual(since(k + 1), [`PUT /api/v1/bills/${store.currentId(temp)}/people`]);
  assert.deepEqual(srv.calls[k + 1].body, { people: ['u_jay'] });
  made = store.billById(temp);
  assert.equal(made, bill, 'the same object, found by its first id');
  assert.notEqual(made.id, temp);
  assert.equal(store.receiptOf(temp), store.receiptOf(made.id));
  assert.deepEqual(made.people, ['me', 'u_jay']);
  assert.deepEqual(store.receiptOf(made.id).rates, { tax: 5 }, 'the 5% GST still follows the items');
});

let group;
await check('Create new group, and a bill moved into it before the server has answered', async () => {
  const k = srv.calls.length;
  const temp = store.addGroup('Trip', 'trip', ['u_jay'], 3);
  store.moveBill(made, temp);
  await sync.idle();
  assert.deepEqual(since(k), ['POST /api/v1/groups', `PUT /api/v1/bills/${made.id}/group`]);
  assert.deepEqual(srv.calls[k].body, { name: 'Trip', kind: 'trip', tint: 3, people: ['u_jay'] });
  group = store.billById(temp);
  assert.notEqual(group.id, temp);
  assert.deepEqual(srv.calls[k + 1].body, { groupId: group.id }, 'sent with the group’s real id');
  assert.equal(made.groupId, group.id);
});

await check('a bill moved out of a group: the group it left comes back in the answer', async () => {
  const villa = store.billById('b2');
  const k = srv.calls.length;
  store.moveBill(villa, undefined);
  await sync.idle();
  assert.deepEqual(since(k), ['PUT /api/v1/bills/b2/group'], 'leftGroup in the answer: no extra GET');
  assert.equal(villa.groupId, undefined);
  assert.equal(store.billById('g1').billCount, 0);
  store.moveBill(villa, 'g1');
  await sync.idle();
  assert.equal(villa.groupId, 'g1');
});

await check('Edit group: PATCH, then PUT …/people', async () => {
  const k = srv.calls.length;
  store.editGroup(group, { name: 'Goa again', groupKind: 'outing', tint: 4 });
  store.setGroupPeople(group, ['u_jay', 'u_om']);
  await sync.idle();
  assert.deepEqual(since(k), [`PATCH /api/v1/groups/${group.id}`, `PUT /api/v1/groups/${group.id}/people`]);
  assert.deepEqual(srv.calls[k].body, { name: 'Goa again', kind: 'outing', tint: 4 });
  assert.deepEqual(srv.calls[k + 1].body, { people: ['u_jay', 'u_om'] });
  assert.equal(group.name, 'Goa again');
});

await check('Delete group: nothing sent while Undo is up; sent once it’s gone', async () => {
  const k = srv.calls.length;
  const undo = store.deleteGroup(group);
  assert.equal(store.billById(group.id), undefined);
  undo();
  await sleep(10);
  assert.ok(store.billById(group.id));
  assert.deepEqual(since(k), [], 'Undo in time: the server never hears of it');
  store.deleteGroup(group);
  sync.flushDeletes();
  await sync.idle();
  assert.deepEqual(since(k), [`DELETE /api/v1/groups/${group.id}`]);
  await sleep(400);
  await sync.syncNow();
  assert.equal(store.billById(group.id), undefined);
  assert.equal(made.groupId, undefined, 'its bill stays, on its own');
});

await check('Quick bill: one POST, tagged, paid and revealed', async () => {
  const k = srv.calls.length;
  const id = store.addQuickBill({ name: 'Cab', amount: 600, ins: ['me', 'u_jay'], paid: { me: 600 } });
  assert.equal(store.billById(id).status, 'wait', 'revealed on the phone');
  await sync.idle();
  const post = srv.calls[k];
  assert.deepEqual(since(k), ['POST /api/v1/bills']);
  assert.equal(post.body.reveal, true);
  assert.deepEqual(post.body.people, ['u_jay']);
  assert.deepEqual(post.body.receipt.lines, [{ name: 'Cab', qty: 1, price: 600, total: 600, extra: false, category: null, tags: { u_me: 0.5, u_jay: 0.5 } }]);
  assert.deepEqual(post.body.receipt.paid, { u_me: 600 });
  assert.deepEqual(store.billById(id).transfers, [{ from: 'u_jay', to: 'me', amount: 300, done: false }]);
});

await check('Profile: name and UPI ID through PATCH /api/v1/me', async () => {
  const k = srv.calls.length;
  store.saveMyName('Asha K');
  store.saveMyUpi('asha.k@okhdfc');
  await sync.idle();
  assert.deepEqual(since(k), ['PATCH /api/v1/me', 'PATCH /api/v1/me']);
  assert.deepEqual(srv.calls[k].body, { name: 'Asha K' });
  assert.deepEqual(srv.calls[k + 1].body, { upiId: 'asha.k@okhdfc' });
  assert.equal(session.getSession().user.name, 'Asha K');
  assert.equal(mock.people.me.upi, 'asha.k@okhdfc');
  assert.equal(JSON.parse(secure.get('damage.user')).user.upiId, 'asha.k@okhdfc');
});

await check('friends: add by code, accept, and a person with no known code', async () => {
  const k = srv.calls.length;
  const found = social.findByCode('damage.app/f/lee777');
  assert.equal(found, 'code:LEE777');
  assert.equal(social.findByCode('ASHA42'), 'me');
  social.sendRequest(found);
  social.accept('u_kay');
  await sync.idle();
  assert.deepEqual(since(k), ['POST /api/v1/friends', 'POST /api/v1/friends/u_kay/accept']);
  assert.deepEqual(srv.calls[k].body, { code: 'LEE777' });
  assert.deepEqual(social.requestsOut(), ['u_lee']);
  assert.deepEqual(social.friends().sort(), ['u_jay', 'u_kay']);
  toasts.length = 0;
  social.sendRequest('u_om');
  await sync.idle();
  assert.deepEqual(since(k + 2).filter((c) => c.startsWith('POST')), [], 'no request without a code');
  assert.match(toasts.at(-1), /friend code/);
});

await check('a server error that isn’t JSON still reads as words', async () => {
  const before = globalThis.fetch;
  globalThis.fetch = async () => new Response('<html>Bad gateway</html>', { status: 502 });
  await assert.rejects(api.api.get('/api/v1/me'), (e) => e instanceof api.ApiError && e.status === 502 && /moment/.test(e.message));
  globalThis.fetch = async () => {
    throw new TypeError('Network request failed');
  };
  await assert.rejects(api.api.get('/api/v1/me'), (e) => e.status === 0 && e.code === 'network');
  globalThis.fetch = (_u, init) =>
    new Promise((_r, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
  await assert.rejects(api.api.get('/api/v1/me', { timeoutMs: 30 }), (e) => e.code === 'timeout');
  globalThis.fetch = before;
});

/* ---------- 4. tokens ---------- */

console.log('api: tokens, exactly as docs/API.md says');

const iso = (ms) => new Date(Date.now() + ms).toISOString();
async function saveWinner() {
  await api.saveTokens({ accessToken: 'AW', accessTokenExpiresAt: iso(900_000), refreshToken: 'RW', refreshTokenExpiresAt: iso(86_400_000) });
}
function tokenServer() {
  const calls = [];
  let refreshes = 0;
  const state = { access: 'A1', refresh: 'R1', mode: 'ok' };
  async function fetch(url, init = {}) {
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ path, auth: init.headers?.Authorization, body, savedRefresh: JSON.parse(secure.get('damage.tokens') ?? 'null')?.refreshToken });
    await sleep(5);
    const json = (status, b) => new Response(JSON.stringify(b), { status });
    if (path === '/api/v1/auth/refresh') {
      refreshes++;
      if (state.mode === 'ended') return json(401, { error: { code: 'session_ended', message: 'Sign in again.' } });
      if (state.mode === 'raced') {
        // Another refresh with this token won and kept its pair; this one is told so.
        await saveWinner();
        return json(409, { error: { code: 'refresh_in_progress', message: 'Already refreshed. Use the newest token.' } });
      }
      if (body.refreshToken !== state.refresh) return json(401, { error: { code: 'session_ended', message: 'Sign in again.' } });
      state.access = `A${refreshes + 1}`;
      state.refresh = `R${refreshes + 1}`;
      return json(200, { accessToken: state.access, accessTokenExpiresAt: iso(900_000), refreshToken: state.refresh, refreshTokenExpiresAt: iso(86_400_000) });
    }
    if (init.headers?.Authorization !== `Bearer ${state.access}`) return json(401, { error: { code: 'not_authenticated', message: 'Sign in again.' } });
    return json(200, { ok: true, path });
  }
  return { calls, state, fetch, refreshes: () => refreshes };
}

await check('three calls with a stale token: one refresh, saved before it’s used', async () => {
  const ts = tokenServer();
  globalThis.fetch = ts.fetch;
  await api.saveTokens({ accessToken: 'A0', accessTokenExpiresAt: iso(900_000), refreshToken: 'R1', refreshTokenExpiresAt: iso(86_400_000) });
  const got = await Promise.all([api.api.get('/x/1'), api.api.get('/x/2'), api.api.get('/x/3')]);
  assert.equal(got.length, 3);
  assert.equal(ts.refreshes(), 1, 'single-flight');
  for (const c of ts.calls.filter((x) => x.auth === 'Bearer A2')) assert.equal(c.savedRefresh, 'R2', 'the new refresh token was saved first');
  assert.equal(JSON.parse(secure.get('damage.tokens')).refreshToken, 'R2');
});

await check('an access token about to run out is refreshed before the call', async () => {
  const ts = tokenServer();
  globalThis.fetch = ts.fetch;
  await api.saveTokens({ accessToken: 'A1', accessTokenExpiresAt: iso(5_000), refreshToken: 'R1', refreshTokenExpiresAt: iso(86_400_000) });
  await api.api.get('/x');
  assert.deepEqual(ts.calls.map((c) => c.path), ['/api/v1/auth/refresh', '/x']);
});

await check('409 refresh_in_progress: the winner’s tokens are used, nobody is signed out', async () => {
  const ts = tokenServer();
  globalThis.fetch = ts.fetch;
  ts.state.mode = 'raced';
  ts.state.access = 'AW';
  await api.saveTokens({ accessToken: 'A0', accessTokenExpiresAt: iso(900_000), refreshToken: 'R1', refreshTokenExpiresAt: iso(86_400_000) });
  const out = await api.api.get('/x');
  assert.equal(out.ok, true);
  assert.equal(ts.calls.at(-1).auth, 'Bearer AW');
  assert.equal(session.getSession().status, 'signedIn');
});

await check('401 session_ended: signed out, tokens and data gone', async () => {
  const ts = tokenServer();
  globalThis.fetch = ts.fetch;
  ts.state.mode = 'ended';
  await api.saveTokens({ accessToken: 'A0', accessTokenExpiresAt: iso(900_000), refreshToken: 'R1', refreshTokenExpiresAt: iso(86_400_000) });
  await assert.rejects(api.api.get('/x'), (e) => e.code === 'session_ended');
  await sleep(20);
  assert.equal(session.getSession().status, 'signedOut');
  assert.equal(secure.has('damage.tokens'), false);
  assert.equal(secure.has('damage.user'), false);
  assert.equal(mock.bills.length, 0);
  assert.deepEqual(Object.keys(mock.people), ['me']);
  assert.equal(social.myCode(), '');
  assert.ok(toasts.at(-1).includes('signed out'));
});

await check('sign out: POST /auth/logout with the refresh token, then everything here goes', async () => {
  globalThis.fetch = srv.fetch;
  await session.verifyCode('asha@example.com', '123456');
  await sync.syncNow();
  assert.ok(mock.bills.length > 0);
  const k = srv.calls.length;
  await session.signOut();
  assert.deepEqual(srv.calls.slice(k).map((c) => [c.method, c.path, c.body]), [['POST', '/api/v1/auth/logout', { refreshToken: 'ref-1' }]]);
  assert.equal(session.getSession().status, 'signedOut');
  assert.equal(mock.bills.length, 0);
  assert.equal(secure.size, 0);
});

await check('delete account: DELETE /api/v1/me, then everything here goes; a refusal changes nothing', async () => {
  globalThis.fetch = srv.fetch;
  await session.verifyCode('asha@example.com', '123456');
  await sync.syncNow();
  srv.db.refuseDelete = true;
  await assert.rejects(session.deleteAccount(), (e) => e instanceof api.ApiError && e.status === 409);
  assert.equal(session.getSession().status, 'signedIn');
  assert.ok(mock.bills.length > 0);
  srv.db.refuseDelete = false;
  const k = srv.calls.length;
  await session.deleteAccount();
  assert.deepEqual(srv.calls.slice(k).map((c) => [c.method, c.path]), [['DELETE', '/api/v1/me']]);
  assert.equal(session.getSession().status, 'signedOut');
  assert.equal(mock.bills.length, 0);
  assert.equal(secure.size, 0);
});

await check('a second copy (another browser tab) refreshed first: its saved pair is used, the dead one never sent', async () => {
  const ts = tokenServer();
  globalThis.fetch = ts.fetch;
  // This copy last saw A1/R1, about to run out. The other tab has since refreshed to A5/R5 and
  // saved them; the server has already retired R1, so refreshing with it would sign everyone out.
  await api.saveTokens({ accessToken: 'A1', accessTokenExpiresAt: iso(5_000), refreshToken: 'R1', refreshTokenExpiresAt: iso(86_400_000) });
  secure.set('damage.tokens', JSON.stringify({ accessToken: 'A5', accessTokenExpiresAt: iso(900_000), refreshToken: 'R5', refreshTokenExpiresAt: iso(86_400_000) }));
  ts.state.access = 'A5';
  ts.state.refresh = 'R5';
  const out = await api.api.get('/x');
  assert.equal(out.ok, true);
  assert.equal(ts.refreshes(), 0);
  assert.deepEqual(ts.calls.map((c) => [c.path, c.auth]), [['/x', 'Bearer A5']]);
});

await check('the website’s cookie (the web build at /app): no Authorization header, and a 401 ends it', async () => {
  const seen = [];
  globalThis.fetch = async (url, init = {}) => {
    seen.push({ path: new URL(url, 'http://api.test').pathname, headers: init.headers });
    return seen.length === 1
      ? new Response(JSON.stringify({ ok: true }), { status: 200 })
      : new Response(JSON.stringify({ error: { code: 'not_authenticated', message: 'Sign in again.' } }), { status: 401 });
  };
  await api.clearTokens();
  api.setCookieAuth(true);
  assert.deepEqual(await api.api.get('/api/v1/me'), { ok: true });
  assert.equal(seen[0].headers.Authorization, undefined);
  assert.ok(seen[0].headers['X-App-Version'], 'the header the server needs on a cookie call');
  await assert.rejects(api.api.get('/api/v1/bills'), (e) => e.code === 'session_ended');
  assert.equal(api.usingCookie(), false);
  assert.equal(seen.length, 2, 'nothing to refresh on a cookie');
});

console.log(`\n${passed} checks passed`);
process.exit(0);
