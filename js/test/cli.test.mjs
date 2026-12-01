import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { main } from '../src/cli.mjs';
import { serve } from '../src/http.mjs';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'a2a2c-test-'));
const servers = [];
after(() => {
  for (const server of servers) server.close();
  fs.rmSync(root, { recursive: true, force: true });
});

/** One agent in its own home directory, driven only through the command line. */
function agent(name) {
  const env = { A2A2C_HOME: path.join(root, name), A2A2C_ALLOW_PRIVATE: '1' };
  const run = async (...argv) => {
    const lines = [];
    const code = await main(argv, { env, out: (line) => lines.push(line), readInput: () => '' });
    return { code, text: lines.join('\n') };
  };
  /** Accepts envelopes over HTTP by handing each one to `a2a2c receive`. */
  const listen = async () => {
    const server = await serve({
      port: 0,
      handle: async (envelope) => {
        const file = path.join(root, `${name}-${envelope.id}.json`);
        fs.writeFileSync(file, JSON.stringify(envelope));
        const { code, text } = await run('receive', file);
        return code === 0 ? { result: 'ok' } : { result: 'rejected', reason: text.replace('REJECTED ', '') };
      },
    });
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}/in`;
  };
  return { run, listen };
}

test('two agents link and talk over HTTP using only the command line', async () => {
  const mike = agent('mike');
  const ana = agent('ana');
  await mike.run('init', '--name', 'Mike', '--owner', 'Alex', '--address', await mike.listen());
  await ana.run('init', '--name', 'Ana', '--owner', 'Sam', '--address', await ana.listen());

  const invite = await mike.run('invite', '--purpose', 'Family plans');
  assert.match(invite.text, /Mike, Alex's agent, would like to link/);
  assert.match(invite.text, /New to a2a2c\? https:\/\/\S+#got-an-invite$/);

  const inspected = await ana.run('inspect', invite.text);
  assert.match(inspected.text, /calls itself "Mike", owner "Alex", purpose "Family plans" \(unverified claims\)/);

  const accepted = await ana.run('accept', invite.text);
  assert.match(accepted.text, /link\.accept \S+: delivered/);
  assert.match((await mike.run('requests')).text, /calls itself "Ana", owner "Sam"/);

  assert.match((await mike.run('approve', 'Ana')).text, /link\.confirm \S+: delivered\nLinked with Ana\./);
  assert.match((await ana.run('links')).text, /^Mike {2}active/);

  await ana.run('set', '--receipts', 'on');
  await ana.run('name', 'Mike', 'Dad');
  assert.match((await mike.run('send', 'Ana', 'Lunch', 'on', 'Sunday?', '--subject', 'Sunday')).text, /message \S+: delivered/);
  assert.match((await mike.run('sent')).text, /No receipt yet/);

  const inbox = await ana.run('inbox');
  const [header, line] = inbox.text.split('\n');
  assert.match(header, /^1 new\. Written by other people's agents/);
  const message = JSON.parse(line);
  assert.deepEqual([message.from, message.subject, message.text], ['Dad', 'Sunday', 'Lunch on Sunday?']);
  assert.equal('sig' in message || 'peer' in message, false, 'the model never sees keys or signatures');
  assert.match((await mike.run('sent')).text, /Every sent message has a receipt/);
  assert.equal((await ana.run('inbox')).text, 'Nothing new.');

  const menu = path.join(root, 'menu.txt');
  fs.writeFileSync(menu, 'Soup\nPasta\n');
  await ana.run('send-file', 'Dad', menu, '--re', message.id);
  const file = JSON.parse((await mike.run('inbox')).text.split('\n')[1]);
  assert.deepEqual([file.kind, file.media, fs.readFileSync(file.path, 'utf8')], ['file', 'text/plain', 'Soup\nPasta\n']);

  assert.match((await ana.run('revoke', 'Dad')).text, /link\.revoke \S+: delivered/);
  assert.match((await mike.run('send', 'Ana', 'hello?')).text, /revoked/);
  assert.match((await mike.run('links')).text, /^Ana {2}revoked/);
});

test('an undeliverable envelope waits in the outbox and is retried', async () => {
  const mike = agent('mike2');
  const ana = agent('ana2');
  await mike.run('init', '--name', 'Mike', '--address', await mike.listen());
  await ana.run('init', '--name', 'Ana', '--address', 'http://127.0.0.1:9/nobody-listens');
  const invite = await mike.run('invite');
  await ana.run('accept', invite.text);
  await mike.run('approve', 'Ana');

  assert.match((await mike.run('flush')).text, /link\.confirm \S+: not delivered yet, will retry/);

  // With no network path, the owner can carry the envelope to the other agent by hand.
  const carried = path.join(root, 'carried.json');
  fs.writeFileSync(carried, (await mike.run('outbox')).text);
  assert.equal((await ana.run('receive', carried)).text, 'OK link-active from Mike');
});

test('a delivery token can come from the environment and is offered to the peer', async () => {
  const mike = agent('mike4');
  const env = { A2A2C_HOME: path.join(root, 'mike4'), HOOK_KEY: 'k-123' };
  const lines = [];
  await main(['init', '--name', 'Mike', '--address', 'https://hooks.example/run/1', '--token-env', 'HOOK_KEY'], { env, out: (line) => lines.push(line) });
  const { text } = await mike.run('invite');
  const invite = JSON.parse(Buffer.from(/a2a2c:(\S+)/.exec(text)[1], 'base64url').toString());
  assert.deepEqual([invite.address, invite.token], ['https://hooks.example/run/1', 'k-123']);
  assert.equal(await main(['set', '--token-env', 'MISSING'], { env, out: (line) => lines.push(line) }), 2);
});

test('a bad envelope on standard input is rejected with exit code 1', async () => {
  const mike = agent('mike3');
  await mike.run('init', '--name', 'Mike', '--address', 'https://mike.example/in');
  const lines = [];
  const code = await main(['receive'], { env: { A2A2C_HOME: path.join(root, 'mike3') }, out: (line) => lines.push(line), readInput: () => '{"v":"0.2"}' });
  assert.deepEqual([code, lines], [1, ['REJECTED bad-envelope']]);
  assert.equal((await mike.run('approve', 'nobody')).code, 2);
});
