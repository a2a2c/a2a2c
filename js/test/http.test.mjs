import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressProblem, deliver } from '../src/http.mjs';

test('delivery presents the token and maps responses to results', async () => {
  const seen = [];
  const answer = (status, body = {}) => async (url, options) => {
    seen.push(options.headers.authorization);
    return new Response(JSON.stringify(body), { status });
  };
  const item = { envelope: { id: 'm1' }, address: 'https://peer.example/in', token: 'k1' };

  assert.deepEqual(await deliver(item, { fetch: answer(202) }), { result: 'ok' });
  assert.deepEqual(await deliver({ ...item, token: undefined }, { fetch: answer(503) }), { result: 'retry', reason: 'http 503' });
  assert.deepEqual(await deliver(item, { fetch: answer(401, { reason: 'no-link' }) }), { result: 'rejected', reason: 'no-link' });
  assert.deepEqual(await deliver(item, { fetch: answer(302) }), { result: 'rejected', reason: 'http 302' });
  assert.deepEqual(seen, ['Bearer k1', undefined, 'Bearer k1', 'Bearer k1']);
});

test('addresses on private networks are refused unless the owner allows them', () => {
  assert.equal(addressProblem('https://peer.example/in'), null);
  assert.equal(addressProblem('http://peer.example/in'), 'not https');
  for (const address of ['https://localhost/in', 'https://10.0.0.5/in', 'https://192.168.1.2/in', 'http://127.0.0.1:8722/in']) {
    assert.equal(addressProblem(address), 'points at a private network');
    assert.equal(addressProblem(address, { allowPrivate: true }), null);
  }
});
