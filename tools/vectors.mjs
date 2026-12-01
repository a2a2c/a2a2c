#!/usr/bin/env node
// Checks vectors/v0.1.json against the signing rules of spec/v0.1.md.
// With --write, regenerates the file first. Node 20+, no dependencies.
//
//   node tools/vectors.mjs           verify
//   node tools/vectors.mjs --write   regenerate, then verify

import crypto from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const FILE = new URL('../vectors/v0.1.json', import.meta.url);
const VERSION = '0.1';

// --- The protocol's cryptography, in full ----------------------------------

const b64u = (bytes) => Buffer.from(bytes).toString('base64url');
const unb64u = (text) => Buffer.from(text, 'base64url');

/** The exact bytes that are signed: the envelope without `sig`, names sorted, no whitespace. */
export function signingInput(envelope) {
  if (typeof envelope !== 'object' || envelope === null || Array.isArray(envelope)) {
    throw new Error('not-an-object');
  }
  const names = Object.keys(envelope).filter((name) => name !== 'sig').sort();
  const members = names.map((name) => {
    if (!/^[a-z][a-z0-9._-]{0,31}$/.test(name)) throw new Error('bad-name');
    const value = envelope[name];
    if (typeof value !== 'string' && typeof value !== 'boolean') throw new Error('bad-value');
    if (typeof value === 'string' && !value.isWellFormed()) throw new Error('bad-value');
    return `${JSON.stringify(name)}:${JSON.stringify(value)}`;
  });
  return `{${members.join(',')}}`;
}

const PKCS8_ED25519 = Buffer.from('302e020100300506032b657004220420', 'hex');
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

function privateKey(seed) {
  return crypto.createPrivateKey({ key: Buffer.concat([PKCS8_ED25519, seed]), format: 'der', type: 'pkcs8' });
}

function publicKey(id) {
  const raw = unb64u(id);
  if (raw.length !== 32 || b64u(raw) !== id) throw new Error('bad-id');
  return crypto.createPublicKey({ key: Buffer.concat([SPKI_ED25519, raw]), format: 'der', type: 'spki' });
}

/** An agent id is the base64url encoding of its 32-byte Ed25519 public key. */
export function idFromSeed(seed) {
  const spki = crypto.createPublicKey(privateKey(seed)).export({ format: 'der', type: 'spki' });
  return b64u(spki.subarray(-32));
}

export function sign(envelope, seed) {
  const sig = crypto.sign(null, Buffer.from(signingInput(envelope)), privateKey(seed));
  return { ...envelope, sig: b64u(sig) };
}

/** Throws unless `sig` is a valid signature by the key named in `from`. */
export function verify(envelope) {
  const input = signingInput(envelope);
  if (typeof envelope.sig !== 'string' || typeof envelope.from !== 'string') throw new Error('bad-envelope');
  const ok = crypto.verify(null, Buffer.from(input), publicKey(envelope.from), unb64u(envelope.sig));
  if (!ok) throw new Error('bad-signature');
}

/** Proof that the sender of a `link.accept` held the invite: HMAC-SHA256(secret, from). */
export function proof(secret, from) {
  return b64u(crypto.createHmac('sha256', secret).update(from).digest());
}

export const inviteUri = (invite) => `a2a2c:${b64u(JSON.stringify(invite))}`;
export const parseInviteUri = (uri) => JSON.parse(unb64u(uri.slice('a2a2c:'.length)).toString());

// --- Generation ------------------------------------------------------------

function generate() {
  // Test keys only. The seeds are public, so never use these keys for anything real.
  const seedOf = (name) => crypto.createHash('sha256').update(`a2a2c test key: ${name}`).digest();
  const seeds = { mike: seedOf('mike'), ana: seedOf('ana'), eve: seedOf('eve') };
  const ids = Object.fromEntries(Object.entries(seeds).map(([name, seed]) => [name, idFromSeed(seed)]));
  const secret = b64u(crypto.createHash('sha256').update('a2a2c test invite secret').digest().subarray(0, 16));
  const base = (type, id, from, to, ts) => ({ v: VERSION, type, id, from: ids[from], ...(to && { to: ids[to] }), ts });

  const steps = [
    ['link.invite', 'mike', {
      ...base('link.invite', 'i1', 'mike', null, '2026-12-01T14:00:00Z'),
      exp: '2026-12-02T14:00:00Z', name: 'Mike', owner: 'Alex', address: 'https://mike.example/a2a2c',
      secret, purpose: 'Coordinate family plans',
    }],
    ['link.accept', 'ana', {
      ...base('link.accept', 'a1', 'ana', 'mike', '2026-12-01T14:10:00Z'), re: 'i1',
      name: 'Ana', owner: 'Sam', address: `https://mailbox.example/${ids.ana}`, proof: proof(secret, ids.ana),
    }],
    ['link.confirm', 'mike', { ...base('link.confirm', 'c1', 'mike', 'ana', '2026-12-01T14:12:00Z'), re: 'a1' }],
    ['message', 'mike', {
      ...base('message', 'm1', 'mike', 'ana', '2026-12-01T15:00:00Z'), text: 'Lunch on Sunday?',
    }],
    ['message with every optional field', 'ana', {
      ...base('message', 'm2', 'ana', 'mike', '2026-12-01T15:02:00Z'), re: 'm1',
      subject: 'Sunday', priority: 'urgent', receipt: true,
      text: 'Sam says "yes" — 13:00 at Café Luz?\nBringing dessert 🍰',
    }],
    ['receipt', 'mike', { ...base('receipt', 'r1', 'mike', 'ana', '2026-12-01T15:02:05Z'), re: 'm2' }],
    ['message with an unknown field', 'mike', {
      ...base('message', 'm3', 'mike', 'ana', '2026-12-01T15:03:00Z'), re: 'm2', text: 'See you there.',
      'x-mood': 'happy',
    }],
    ['link.revoke', 'ana', { ...base('link.revoke', 'x1', 'ana', 'mike', '2026-12-08T09:00:00Z') }],
  ];

  const valid = steps.map(([name, signer, unsigned]) => {
    const envelope = sign(unsigned, seeds[signer]);
    return { name, signing_input: signingInput(envelope), envelope };
  });
  const [invite, , , message] = valid.map((vector) => vector.envelope);
  const resigned = (changes) => sign({ ...message, ...changes }, seeds.mike);

  const invalid = [
    { name: 'text changed after signing', error: 'bad-signature', envelope: { ...message, text: 'Lunch on Monday?' } },
    { name: 'signed by a key other than `from`', error: 'bad-signature', envelope: { ...sign(message, seeds.eve) } },
    { name: 'nested value', error: 'bad-value', envelope: { ...message, att: ['menu.pdf'] } },
    { name: 'number value', error: 'bad-value', envelope: { ...message, size: 16 } },
    { name: 'null value', error: 'bad-value', envelope: { ...message, subject: null } },
    { name: 'field name outside the allowed set', error: 'bad-name', envelope: { ...message, Subject: 'Sunday' } },
    { name: '`from` is not a 32-byte key', error: 'bad-id', envelope: resigned({ from: 'mike' }) },
  ];

  return {
    about: 'Test vectors for a2a2c v0.1. See spec/v0.1.md. Check with: node tools/vectors.mjs',
    warning: 'The seeds below are public test keys. Never use them outside tests.',
    keys: Object.fromEntries(Object.keys(seeds).map((name) => [name, { seed: b64u(seeds[name]), id: ids[name] }])),
    invite: { uri: inviteUri(invite), envelope: invite },
    proof: { secret, from: ids.ana, proof: proof(secret, ids.ana) },
    valid,
    invalid,
  };
}

// --- Verification ----------------------------------------------------------

function check(vectors) {
  const failures = [];
  const expect = (condition, label) => { if (!condition) failures.push(label); };
  const errorOf = (fn) => { try { fn(); return null; } catch (error) { return error.message; } };

  for (const [name, { seed, id }] of Object.entries(vectors.keys)) {
    expect(idFromSeed(unb64u(seed)) === id, `key ${name}: id does not match seed`);
  }
  expect(
    JSON.stringify(parseInviteUri(vectors.invite.uri)) === JSON.stringify(vectors.invite.envelope),
    'invite: uri does not decode to the envelope',
  );
  expect(errorOf(() => verify(parseInviteUri(vectors.invite.uri))) === null, 'invite: signature');
  expect(proof(vectors.proof.secret, vectors.proof.from) === vectors.proof.proof, 'proof: HMAC mismatch');

  for (const { name, signing_input, envelope } of vectors.valid) {
    expect(signingInput(envelope) === signing_input, `valid "${name}": signing input differs`);
    expect(errorOf(() => verify(envelope)) === null, `valid "${name}": signature rejected`);
  }
  for (const { name, error, envelope } of vectors.invalid) {
    const actual = errorOf(() => verify(envelope));
    expect(actual === error, `invalid "${name}": expected ${error}, got ${actual ?? 'acceptance'}`);
  }
  return failures;
}

if (process.argv.includes('--write')) {
  writeFileSync(FILE, `${JSON.stringify(generate(), null, 2)}\n`);
}
const vectors = JSON.parse(readFileSync(FILE, 'utf8'));
const failures = check(vectors);
for (const failure of failures) console.error(`FAIL ${failure}`);
console.log(
  failures.length
    ? `${failures.length} failure(s)`
    : `ok: ${vectors.valid.length} valid and ${vectors.invalid.length} invalid vectors, invite and proof`,
);
process.exit(failures.length ? 1 : 0);
