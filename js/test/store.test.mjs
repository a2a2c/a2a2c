import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Store } from '../src/store.mjs';

test('processes sharing one home take turns, and no change is lost', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'a2a2c-store-'));
  const store = new Store({ home, env: {} });
  store.create({ name: 'Mike' });
  const visit = () => new Store({ home, env: {} }).transaction((state) => { state.visits = (state.visits ?? 0) + 1; });
  await Promise.all(Array.from({ length: 25 }, visit));
  assert.equal(await store.transaction((state) => state.visits), 25);
  assert.equal(store.seed().length, 32);
  assert.equal(fs.statSync(path.join(home, 'key')).mode & 0o077, 0, 'the key file is private');
  assert.match(store.saveFile('abcdefghijklmnop', '../../etc/passwd', Buffer.from('x')), /files\/abcdefghijkl-passwd$/);
  fs.rmSync(home, { recursive: true });
});
