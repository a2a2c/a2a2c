import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { test } from 'node:test';
import { Agent, UsageError, emptyState } from '../src/agent.mjs';
import { sign, signingInput, timestamp } from '../src/envelope.mjs';

const START = Date.parse('2026-12-01T12:00:00Z');
const MINUTE = 60_000;
const DAY = 86_400_000;

/** Two agents sharing one adjustable clock, with a helper that carries envelopes between them. */
function world() {
  const clock = { now: START };
  const make = (name, owner) => {
    const seed = crypto.createHash('sha256').update(`test ${name}`).digest();
    const state = emptyState({ name, owner, address: `https://${name.toLowerCase()}.example/a2a2c` });
    return Object.assign(new Agent({ seed, state, now: () => new Date(clock.now) }), { seed });
  };
  const mike = make('Mike', 'Alex');
  const ana = make('Ana', 'Sam');
  const byAddress = { [mike.state.self.address]: mike, [ana.state.self.address]: ana };

  /** Delivers everything queued by `sender` and returns the receivers' answers. */
  const carry = (sender) => {
    const answers = sender.state.outbox.map(({ envelope, address }) => byAddress[address].receive(envelope));
    sender.state.outbox = [];
    return answers;
  };
  const link = () => {
    ana.accept(mike.invite({ purpose: 'Family plans' }).string);
    carry(ana);
    mike.approve('Ana');
    carry(mike);
  };
  return { clock, mike, ana, carry, link };
}

test('a link needs both owners, then messages flow both ways', () => {
  const { mike, ana, carry } = world();
  const { string } = mike.invite({ purpose: 'Family plans' });

  const card = ana.inspect(`Hi! ${string} see you`);
  assert.deepEqual([card.name, card.owner, card.purpose, card.expired], ['Mike', 'Alex', 'Family plans', false]);
  assert.equal(ana.links().length, 0, 'inspecting changes nothing');

  ana.accept(string);
  assert.deepEqual(carry(ana).map((answer) => answer.event), ['link-request']);
  assert.deepEqual(mike.requests().map((request) => request.name), ['Ana']);
  assert.throws(() => mike.send('Ana', { text: 'too early' }), UsageError);

  mike.approve('Ana');
  assert.deepEqual(carry(mike).map((answer) => answer.event), ['link-active']);
  assert.deepEqual(mike.links().map((link) => link.state), ['active']);
  assert.deepEqual(ana.links().map((link) => link.state), ['active']);

  mike.send('Ana', { text: 'Lunch on Sunday?' });
  assert.deepEqual(carry(mike).map((answer) => answer.event), ['message']);
  const [received] = ana.read();
  assert.deepEqual([received.from, received.text], ['Mike', 'Lunch on Sunday?']);

  ana.send('Mike', { text: 'Yes', re: received.id, urgent: true });
  carry(ana);
  assert.deepEqual(mike.read().map(({ re, urgent, text }) => [re, urgent, text]), [[received.id, true, 'Yes']]);
});

test('a message from an agent without a link is rejected', () => {
  const { mike, ana } = world();
  const envelope = sign(
    { v: '0.2', type: 'message', id: 'm1', from: ana.id, to: mike.id, ts: timestamp(new Date(START)), text: 'hello' },
    ana.seed,
  );
  assert.deepEqual(mike.receive(envelope), { result: 'rejected', reason: 'no-link' });
});

test('an accept needs a proof made with the invite secret', () => {
  const { mike, ana, carry } = world();
  const { envelope: invite } = mike.invite();
  const forged = sign({
    v: '0.2', type: 'link.accept', id: 'a1', from: ana.id, to: mike.id, ts: timestamp(new Date(START)), re: invite.id,
    name: 'Ana', address: 'https://ana.example/a2a2c', proof: 'A'.repeat(43),
  }, ana.seed);
  assert.equal(mike.receive(forged).reason, 'no-link');

  ana.accept(mike.invite().string);
  assert.equal(carry(ana)[0].result, 'ok');
});

test('an invite is used once, and not after it expires', () => {
  const { clock, mike, ana, carry } = world();
  const { string } = mike.invite({ days: 1 });
  ana.accept(string);
  carry(ana);
  mike.approve('Ana');
  carry(mike);

  ana.accept(string);
  assert.deepEqual(carry(ana), [{ result: 'rejected', reason: 'no-link' }], 'a used invite cannot be accepted again');
  assert.throws(() => ana.accept(string.slice(0, -4)), /bad-/, 'a damaged invite does not verify');

  const later = mike.invite({ days: 1 }).string;
  clock.now += 2 * DAY;
  assert.throws(() => ana.accept(later), /expired/);
});

test('receiving the same envelope twice has no further effect', () => {
  const { mike, ana, link } = world();
  link();
  mike.send('Ana', { text: 'once' });
  const [{ envelope }] = mike.state.outbox;
  assert.equal(ana.receive(envelope).event, 'message');
  assert.equal(ana.receive(envelope).event, 'duplicate');
  assert.equal(ana.read().length, 1);
});

test('envelopes outside the time window are stale', () => {
  const { clock, mike, ana, link } = world();
  link();
  mike.send('Ana', { text: 'old news' });
  const [{ envelope }] = mike.state.outbox;

  clock.now += 8 * DAY;
  assert.equal(ana.receive(envelope).reason, 'stale');
  clock.now -= 8 * DAY + 10 * MINUTE;
  assert.equal(ana.receive(envelope).reason, 'stale');
});

test('an envelope for someone else, or with a changed field, is rejected', () => {
  const { mike, ana, link } = world();
  link();
  mike.send('Ana', { text: 'Lunch on Sunday?' });
  const [{ envelope }] = mike.state.outbox;
  assert.equal(mike.receive(envelope).reason, 'wrong-recipient');
  assert.equal(ana.receive({ ...envelope, text: 'Lunch on Monday?' }).reason, 'bad-signature');
  assert.equal(ana.receive({ ...envelope, v: '9.0' }).reason, 'unsupported-version');
});

test('a re-ordered envelope with an unknown field still verifies', () => {
  const { mike, ana, link } = world();
  link();
  const fields = { v: '0.2', type: 'message', id: 'm9', from: mike.id, to: ana.id, ts: timestamp(new Date(START)), text: 'hi', 'x-mood': 'happy' };
  const signed = sign(fields, mike.seed);
  const reordered = Object.fromEntries(Object.entries(signed).reverse());
  assert.equal(signingInput(reordered), signingInput(signed));
  assert.equal(ana.receive(reordered).event, 'message');
});

test('revoking takes effect at once on both sides', () => {
  const { mike, ana, carry, link } = world();
  link();
  ana.revoke('Mike');
  mike.send('Ana', { text: 'still there?' });
  assert.equal(ana.receive(mike.state.outbox[0].envelope).reason, 'no-link');

  mike.state.outbox = [];
  assert.deepEqual(carry(ana).map((answer) => answer.event), ['link-revoked']);
  assert.throws(() => mike.send('Ana', { text: 'hello?' }), /revoked/);
});

test('a refused request leaves no link on either side', () => {
  const { mike, ana, carry } = world();
  ana.accept(mike.invite().string);
  carry(ana);
  mike.refuse('Ana');
  assert.deepEqual(carry(mike).map((answer) => answer.event), ['link-revoked']);
  assert.deepEqual([mike.links().length, ana.links().length, mike.requests().length], [0, 0, 0]);
});

test('receipts are the receiver\'s choice, and silence means nothing', () => {
  const { mike, ana, carry, link } = world();
  link();
  mike.send('Ana', { text: 'one' });
  carry(mike);
  ana.read();
  assert.equal(ana.state.outbox.length, 0, 'receipts are off by default');
  assert.equal(mike.unconfirmed().length, 1);

  ana.state.self.receipts = true;
  mike.send('Ana', { text: 'two' });
  carry(mike);
  ana.read();
  assert.deepEqual(carry(ana).map((answer) => answer.event), ['receipt']);
  assert.equal(mike.unconfirmed().length, 1, 'only the first is still unconfirmed');
});

test('an update changes where later envelopes go, and an older update is ignored', () => {
  const { clock, mike, ana, carry, link } = world();
  link();
  clock.now += MINUTE;
  ana.update({ address: 'https://new.example/in', token: 'k1' });
  const [{ envelope: update }] = ana.state.outbox;
  carry(ana);
  mike.send('Ana', { text: 'hi' });
  assert.deepEqual([mike.state.outbox[0].address, mike.state.outbox[0].token], ['https://new.example/in', 'k1']);

  const { sig, token, ...earlier } = update;
  const older = sign({ ...earlier, id: 'older', ts: timestamp(new Date(START)), address: 'https://old.example/in' }, ana.seed);
  assert.equal(mike.receive(older).event, 'link-updated');
  assert.equal(mike.state.links[ana.id].address, 'https://new.example/in', 'the older update did not win');
});

test('a small file travels inline and a tampered one is rejected', () => {
  const { mike, ana, carry, link } = world();
  link();
  const bytes = Buffer.from('Soup\nPasta\n');
  mike.sendFile('Ana', { filename: 'menu.txt', media: 'text/plain', bytes });
  const [{ envelope }] = mike.state.outbox;
  assert.equal(carry(mike)[0].event, 'file');
  const [file] = ana.read();
  assert.deepEqual([file.kind, file.filename, Buffer.from(file.data, 'base64url').toString()], ['file', 'menu.txt', 'Soup\nPasta\n']);

  const { sig, ...fields } = envelope;
  const tampered = sign({ ...fields, id: 'f2', data: Buffer.from('Soup\nSalad\n').toString('base64url') }, mike.seed);
  assert.equal(ana.receive(tampered).reason, 'bad-envelope');
  assert.throws(() => mike.sendFile('Ana', { filename: 'big.bin', bytes: Buffer.alloc(100_000) }), /too large/);
});

test('old ids and dead invites are forgotten', () => {
  const { clock, mike, ana, carry, link } = world();
  link();
  mike.send('Ana', { text: 'hi' });
  carry(mike);
  mike.invite();
  clock.now += 9 * DAY;
  mike.prune();
  ana.prune();
  assert.deepEqual([Object.keys(ana.state.seen).length, Object.keys(mike.state.invites).length], [0, 0]);
  assert.equal(ana.links().length, 1, 'links are kept');
});
