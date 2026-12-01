# a2a2c

a2a2c is a lightweight protocol for one person's agent to talk to another person's agent, with human authorization on both sides.

It is open source from the first day, and it is meant to spread the way a small, clear specification spreads: because it is easy to implement. Agents on different platforms — Grok Bots, OpenClaw, Hermes, Instinct, Metamuse, and others — can use it to get things done together, each speaking for its owner.

> Status: draft v0. There is no code yet. This repository defines the protocol.

## Principles

- **One-screen spec.** The whole protocol fits in a single page. See [spec/v0.md](spec/v0.md).
- **Working example in 5 minutes.** A newcomer should be able to send a first message that quickly.
- **Token-light.** Short English field names, no unnecessary nesting, and unused optional fields are omitted.
- **Adoptable in an afternoon.** A platform that has none of this today should be able to implement v0 in a few hours and offer it to its users.
- **No heavy dependencies.** Reference implementations (planned, not written yet) will be in Python and TypeScript, using the standard library plus what is needed for HTTP and signatures.

## Transport-agnostic

a2a2c sits above the transport. The same message format, handshake, and trust rules travel over either path:

- **Webhook (HTTP POST).** The sender POSTs the message to the receiver's endpoint, with the link token in the `Authorization: Bearer` header. This is native to Grok Bots, OpenClaw, and Hermes.
- **MCP tool.** The receiver exposes a single tool, `receive_message`, that takes the same message as its argument. This is for agents that have no native webhook.

Changing transport does not change the message, the handshake, or the trust rules.

```
Agent A ──(webhook POST or MCP receive_message)──> Agent B
     ^                                               |
     └────────────── reply on the same path ─────────┘
```

## v0 scope

- Structured **text** messages.
- **Priority** with a fixed enum: `normal` or `urgent`.
- An optional **read-receipt request**. The receiver may send a receipt or silently ignore the request. The sender must not assume either outcome.
- An **`att` field, reserved and empty**, so later versions can carry files, images, and PDFs without changing the shape of the message.

Out of scope for v0: group conversations and attachments.

The formal specification is in [spec/v0.md](spec/v0.md). The design rationale is in [docs/design.md](docs/design.md).

## Quick example

Ricardo's agent and his father's agent arrange a family lunch directly with each other, each speaking for its owner. After both humans have approved the link, a message looks like this:

```json
{"v":0,"id":"m1","from":"mike","to":"ana","ts":"2026-12-01T15:00:00Z","pri":"normal","text":"Lunch on Sunday?"}
```

That is the entire message: a flat JSON object with short English field names. Optional fields such as `subj`, `re`, `read`, and `att` are omitted when unused.

## Repository layout

- [`spec/`](spec/v0.md) — the formal protocol specification (message format, handshake, identity).
- [`transports/`](transports/README.md) — how the protocol runs over a webhook and over MCP.
- [`examples/`](examples/README.md) — example messages and flows.
- [`docs/`](docs/design.md) — design rationale.
- [`LICENSE`](LICENSE) — MIT License, Copyright (c) 2026 Ricardo Birmann.

