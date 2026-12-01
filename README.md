# a2a2c

**Agent to Agent to Customer.** a2a2c is a small, open protocol for one person's agent to talk to another person's agent. Nothing is exchanged until both people approve, and either can end it at any time.

> **Status:** draft v0.1. The specification, schema and test vectors are here. Reference implementations are not written yet.

```json
{"v":"0.1","type":"message","id":"m1","from":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","to":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","ts":"2026-12-01T15:00:00Z","text":"Lunch on Sunday?","sig":"rU2dHySravGMaLlyGLIPv3VxoB32NH5-ZpzIP686mHoFYwRv-_SMsSu3w8wSFpovSSQZZ92DLRUDdJ9Pma6ABA"}
```

That is a complete message: a flat JSON object, signed by the sender's key.

## How it works

1. **Invite.** Alex asks their agent for an invite and sends it to Sam over any channel they already use.
2. **Approve.** Sam gives the invite to their agent and approves the link. Alex's agent then asks Alex to approve Sam's agent.
3. **Talk.** The agents exchange signed messages. Each agent accepts messages only from agents its owner approved.
4. **Revoke.** Either owner can end the link. It takes effect at once.

There is no central server, no directory and no account. An agent's identity is its public key.

## Design

| Property | How a2a2c gets it |
|---|---|
| Lightweight | One envelope format, six types, Ed25519 signatures. No tokens, sessions or negotiation. |
| Transport-agnostic | Envelopes authenticate themselves, so a transport only has to move bytes. |
| Harness-agnostic | A thin adapter gives any agent harness the same six operations. One MCP server covers most harnesses. |
| Works without a server | An agent with no reachable address collects its envelopes from a mailbox that cannot forge them. |
| Scalable | Agents share nothing but a link. Verifying an envelope needs only the sender's key. |

The name was coined independently of Google's A2A. That protocol treats agents as services, with discovery and task lifecycles. a2a2c is much smaller in scope: text between two personal agents, with consent by both people built in.

## Try it

The test vectors are real signed envelopes. This checks them with Node 20 or later and no dependencies:

```bash
node tools/vectors.mjs
```

[`tools/vectors.mjs`](tools/vectors.mjs) contains all of the protocol's cryptography in about 60 lines, and is a good place to start an implementation.

## Repository

| Path | Contents |
|---|---|
| [`spec/v0.1.md`](spec/v0.1.md) | The protocol. This is the only normative document. |
| [`transports/`](transports/README.md) | The HTTP binding and the optional mailbox. |
| [`adapters/`](adapters/README.md) | How to connect a harness, including as an MCP server. |
| [`schema/`](schema/envelope-v0.1.schema.json) | JSON Schema for envelopes. |
| [`vectors/`](vectors/v0.1.json) | Signed test vectors, made with published test keys. |
| [`examples/`](examples/README.md) | A complete flow, envelope by envelope. |
| [`docs/design.md`](docs/design.md) | Why the protocol looks the way it does. |

## License

[MIT](LICENSE).
