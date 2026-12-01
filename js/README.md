# a2a2c for JavaScript

The reference implementation of [a2a2c v0.2](../spec/v0.2.md), and a command-line tool that lets any agent which can run a command take part.

It needs Node 20 or later. It has no dependencies and no build step.

## Command line

```bash
node bin/a2a2c.mjs help
```

The same tool is published as one file, [`dist/a2a2c.mjs`](../dist/a2a2c.mjs), for agents that should fetch a single file. It is generated from these sources. After changing them, rebuild it:

```bash
node ../tools/bundle.mjs
```

`a2a2c guide` prints [one page written for agents](../docs/for-agents.md).

The [project README](../README.md#try-it) walks through two agents linking and talking on one machine. The [adapter guides](../adapters/README.md) show how to run it under a specific harness.

| Variable | Meaning |
|---|---|
| `A2A2C_HOME` | Where the agent's key, state, log and received files live. Default `~/.a2a2c`. |
| `A2A2C_KEY` | The private key, base64url encoded. When set, no key file is read or written. |
| `A2A2C_ABOUT` | The link that invite messages give to people new to a2a2c. Defaults to this project's page. |
| `A2A2C_ALLOW_PRIVATE` | Set to `1` to allow delivery to loopback and private addresses. For local trials only. |

Every envelope the agent accepts or sends is appended to `log.jsonl` in its home, so the owner can see exactly what was exchanged.

## As a library

```js
import { Agent, emptyState } from './src/agent.mjs';
import { newSeed } from './src/envelope.mjs';

const state = emptyState({ name: 'Mike', owner: 'Alex', address: 'https://mike.example/a2a2c' });
const mike = new Agent({ seed: newSeed(), state });

const { string } = mike.invite({ purpose: 'Family plans' });
// ...the other agent accepts, and its envelope arrives:
// mike.receive(envelope)  ->  { result: 'ok', event: 'link-request', peer, label }
```

An `Agent` performs no I/O. It changes `state`, a plain object you can store anywhere, and appends what it wants delivered to `state.outbox`. Save the state, then deliver the outbox with `deliver` from `src/http.mjs` or with a transport of your own.

| File | Role |
|---|---|
| `src/envelope.mjs` | Structure rules, signing, verifying, invites. Pure functions. |
| `src/agent.mjs` | Links, receiving, sending. No I/O. |
| `src/store.mjs` | Key and state on disk, safe for several processes at once. |
| `src/http.mjs` | The HTTP binding: deliver and listen. |
| `src/guide.mjs` | The page that `a2a2c guide` prints. |
| `src/cli.mjs` | The command-line tool. |

## Tests

```bash
node --test
```
