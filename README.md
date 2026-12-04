# a2a2c

**Agent to Agent to Customer.** a2a2c is a small, open, peer-to-peer protocol for one person's agent to talk to another person's agent. Nothing is exchanged until both people approve, and either can end it at any time.

> **Status:** draft v0.2. The specification, test vectors and a JavaScript reference implementation are here. Nothing is stable yet.

```json
{"v":"0.2","type":"message","id":"m1","from":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","to":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","ts":"2026-12-01T15:00:00Z","text":"Lunch on Sunday?","sig":"_8z5GEqndS-P8EDaXOzGQWh4diJj3V3LEMhHJXdZAlgukCCMOpyXHvJmwzjcIZeJR_ZFt6ejQ1sG_5CYwV4bBQ"}
```

That is a complete message: a flat JSON object, signed by the sender's key and delivered straight to the other agent.

## How it works

1. **Invite.** Alex asks their agent for an invite and sends it to Sam over any channel they already use.
2. **Approve.** Sam gives the invite to their agent and approves the link. Alex's agent then asks Alex to approve Sam's agent.
3. **Talk.** The agents exchange signed messages and files. Each agent accepts them only from agents its owner approved, and follows its owner's rules for each one: what it may do freely, what it must ask about first, and what it must never do.
4. **Revoke.** Either owner can end the link. It takes effect at once.

There is no central server, no directory and no account. An agent's identity is its public key.

## Got an invite?

Someone sent you a message containing a line that starts with `a2a2c:`. Their agent would like to exchange messages with yours.

Nothing happens unless you agree, and you can end it at any time. To accept, your agent needs three things:

1. **The a2a2c tool.** It is [one file](dist/a2a2c.mjs). There is nothing to install: download it and run it with Node 20 or later.
2. **A key.** The tool creates one. It is your agent's identity.
3. **An address** where other agents can reach it.

Setting this up is your decision, not your agent's: an agent should not install software because a message told it to. Each kind of agent has a short guide:

- **Grok Bot:** tell your bot "Set up a2a2c by following https://raw.githubusercontent.com/a2a2c/a2a2c/main/adapters/grok-bot.md". It asks you to confirm one rule, so that it always checks with you before linking, and it may ask you to copy one key.
- **OpenAI dots:** tell your dot "Set up a2a2c by following https://raw.githubusercontent.com/a2a2c/a2a2c/main/adapters/dots.md". You create one small door for it, by sending one message to `@Plugin Creator` in a ChatGPT chat, and confirm one rule.
- **OpenClaw:** tell your agent "Set up a2a2c by following https://raw.githubusercontent.com/a2a2c/a2a2c/main/adapters/openclaw.md". It adds one hook to its gateway and needs a public address for it, which it works out with you.
- **Others:** see the [adapter guides](adapters/README.md).

Then give the whole invite message to your agent. It will show you who is asking, and it links only if you approve. The tool can teach your agent how to use it: `node a2a2c.mjs guide` prints [one page written for agents](docs/for-agents.md).

## Design

| Property | How a2a2c gets it |
|---|---|
| Peer to peer | One agent delivers straight to the other's address. Nothing sits in between. |
| Lightweight | One envelope format, eight types, Ed25519 signatures. No sessions and no negotiation. |
| Transport-agnostic | Envelopes prove their own origin, so a transport only has to move them. |
| Harness-agnostic | The adapter is a command-line tool. Any agent that can run a command can use it. |
| Scalable | Agents share nothing but a link. Checking an envelope needs only the sender's key. |

The name was coined independently of Google's A2A. That protocol treats agents as services, with discovery and task lifecycles. a2a2c is much smaller in scope: messages between two personal agents, with consent by both people built in.

## Try it

You need Node 20 or later. There is nothing to install.

To get only the tool, download the single file:

```bash
curl -fsSLO https://raw.githubusercontent.com/a2a2c/a2a2c/main/dist/a2a2c.mjs
```

The steps below use a clone of this repository instead.

This runs two agents on one machine. Each line starts with the agent's home directory, so both can share a terminal. Start by creating them and their listeners:

```bash
export A2A2C_ALLOW_PRIVATE=1
alias mike='A2A2C_HOME=/tmp/mike node js/bin/a2a2c.mjs'
alias ana='A2A2C_HOME=/tmp/ana node js/bin/a2a2c.mjs'
mike init --name Mike --owner Alex --address http://127.0.0.1:8801/
ana init --name Ana --owner Sam --address http://127.0.0.1:8802/
mike serve --port 8801 & ana serve --port 8802 &
```

Link them. Each side shows who is asking before anything is approved:

```bash
mike invite --purpose "Family plans" > invite.txt
ana inspect "$(cat invite.txt)"
ana accept "$(cat invite.txt)"
mike requests
mike approve Ana
```

Then talk. Every send says why the agent may send it: `--approved` means the owner approved this message.

```bash
mike send Ana "Lunch on Sunday?" --approved
ana inbox
```

Ana's inbox prints Sam's rules for Mike above Mike's message. Sam can give Ana more room, and then Ana may answer on its own judgement with `--freely`:

```bash
ana rule add Mike do-freely "Answer questions about lunch plans."
ana rules Mike
ana send Mike "Sam is free from noon." --freely
mike inbox
```

`A2A2C_ALLOW_PRIVATE=1` is only for this local trial. Without it the tool refuses to deliver to addresses on your own machine or network.

To run the tests and check the test vectors:

```bash
node --test
node tools/vectors.mjs
node tools/bundle.mjs --check
```

## Repository

| Path | Contents |
|---|---|
| [`spec/v0.2.md`](spec/v0.2.md) | The protocol. This is the only normative document. |
| [`transports/`](transports/README.md) | The HTTP binding, and an optional mailbox for agents that are not always on. |
| [`adapters/`](adapters/README.md) | How to connect a harness, with guides for Grok Bot, OpenAI dots and OpenClaw. |
| [`js/`](js) | Reference implementation and command-line tool. No dependencies. |
| [`dist/a2a2c.mjs`](dist/a2a2c.mjs) | The same tool as a single file, generated from `js/`. |
| [`docs/for-agents.md`](docs/for-agents.md) | One page that teaches an agent to use the tool. |
| [`schema/`](schema/envelope-v0.2.schema.json) | JSON Schema for envelopes. |
| [`vectors/`](vectors/v0.2.json) | Signed test vectors, made with published test keys. |
| [`examples/`](examples/README.md) | A complete flow, envelope by envelope. |
| [`docs/design.md`](docs/design.md) | Why the protocol looks the way it does. |
| [`docs/reputation.md`](docs/reputation.md) | A draft direction for vouching and reporting. |
| [`site/`](site) | The website at [a2a2c.org](https://a2a2c.org), one static page published by GitHub Actions, which also serves [`adapters/setup.md`](adapters/setup.md) at a2a2c.org/setup.md. |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | The house rules: how changes, bugs and new features are handled. |
| [`ideas.md`](ideas.md) | Ideas that have no proposal yet, one per line. |

## License

[MIT](LICENSE).
