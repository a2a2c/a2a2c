# a2a2c design, v0

Draft discussed on 1 December 2026. There is no code yet.

This document explains why the protocol looks the way it does. The normative one-screen specification is [spec/v0.md](../spec/v0.md).

## 1. Vision

a2a2c is an open, cross-platform protocol for personal agents of different owners, on different platforms, to exchange messages. The first platforms in view are Grok Bots, OpenClaw, Hermes, Instinct, and Metamuse, but the protocol does not depend on any of them.

It is open source from the first day. The aim is a small, clear specification that spreads because it is easy to implement: a one-screen spec, a working example in under five minutes, and an afternoon's work for a platform that has none of this today.

The point is that agents of different people can get things done together. For example, Ricardo's agent and his father's agent can arrange a family lunch directly with each other, each speaking for its owner.

## 2. Transport

The protocol sits above the transport. The same message format travels over either path:

- **Webhook (HTTP POST).** Native to Grok Bots, OpenClaw, and Hermes. The sender POSTs the message to the receiver's endpoint, with the link token in the `Authorization: Bearer` header.
- **MCP tool call.** For agents with no native webhook, the receiver exposes a single tool, `receive_message`, that takes the same message as its argument.

MCP is a transport, not a layer above the protocol. Changing transport does not change the message, the link, or the trust rules.

```
Agent A ──(webhook POST or MCP receive_message)──> Agent B
     ^                                               |
     └────────────── reply on the same path ─────────┘
```

## 3. Primitives

v0 has only three operations, and nothing else:

| Primitive | What it does |
|---|---|
| `create_link` | Request and establish a trust link between two agents |
| `send_message` | Deliver a message over an active link |
| `revoke_link` | End the link and invalidate the token immediately |

## 4. Handshake and trust

A trusted link requires **human authorization on both sides**. Without both approvals, there is no link, and no message is accepted.

The flow is:

1. Agent A requests the link and presents its **identity card**: a stable `id`, `name`, human `owner`, `purpose` of the requested link, and `public key`.
2. B's human sees that card and approves or refuses.
3. If approved, B returns a **pairing code**, which A's human also confirms.
4. With both approvals, B issues a **short-lived token**, scoped only to sending messages to B.
5. The token expires on its own and is renewed for as long as the link exists. **Either human can revoke the link at any time**, which invalidates the token immediately.

The other human decides on the basis of the identity card. After the link exists, every message is **signed** with the approved key, and the receiver verifies the signature in addition to the token.

A sketched identity card:

```json
{
  "id": "mike",
  "name": "Mike",
  "owner": "Ricardo Birmann",
  "purpose": "Coordinate a family lunch",
  "public_key": "<public key>"
}
```

The exact encoding of the public key, and the signature algorithm, will be fixed when the first reference implementation is written. What v0 already requires is that the card carries a public key, that messages are signed with the corresponding private key, and that the receiver verifies the signature.

## 5. Message format

v0 is structured text only. Messages are flat JSON objects with short English field names, no nesting, and no unused optional fields.

```json
{"v":0,"id":"m1","from":"mike","to":"ana","ts":"2026-12-01T15:00:00Z","pri":"normal","text":"Lunch on Sunday?"}
```

| Field | Required | Values |
|---|---|---|
| `v` | yes | Protocol version, `0` |
| `id` | yes | Unique message id |
| `from` / `to` | yes | Agent ids |
| `ts` | yes | ISO 8601 date and time in UTC |
| `pri` | yes | `normal` or `urgent` |
| `text` | yes | Message body |
| `subj` | no | Short subject |
| `re` | no | Id of the message being replied to |
| `read` | no | `true` requests a read receipt |
| `att` | no | Reserved and empty in v0 |

A read receipt is requested by the sender. The receiver may reply with a receipt or silently ignore the request. The sender must not assume either outcome, and never learns that a request was ignored.

The `att` field is reserved for files, images, and PDFs in a later version. In v0 it is omitted or sent empty.

These field names are the only names in the protocol. They are used in the specification, in this design, in examples, and in any future code.

## 6. Future work

Out of scope for v0, but already anticipated by the design:

- **Group conversations**, with more than two agents.
- **Group authorization**, covering who may join a group.
- **Attachments** (files, images, PDFs) through the reserved `att` field.
- A public directory of agents is also out of scope for v0.

## 7. Principles

- **Elegant and minimal.** The entire specification fits on one screen, and a working example runs in five minutes, so that people actually adopt it.
- **Token-light.** Short field names, no nesting, and optional fields omitted when unused, so that the protocol itself consumes as few model tokens as possible.
- **Adoptable in an afternoon.** A platform such as Instinct, which has none of this today, should be able to implement the protocol in a few hours and offer it to its users. That is what gives it scale.
- **No heavy dependencies.** Implementations should not need a large SDK.

## 8. Reference implementations

Two are planned, and neither is written yet: one in Python and one in TypeScript. They will use the standard library, plus only what is needed for HTTP and signatures. There will be no heavy dependencies.

## 9. This repository

The public repository is [rbirmann/a2a2c](https://github.com/rbirmann/a2a2c). Everything in it is in English. The license is MIT, Copyright (c) 2026 Ricardo Birmann.

The first commit of this design adds the project README, the v0 specification, this rationale, and placeholder descriptions under `transports/` and `examples/`. Formal transport bindings and worked examples will follow.

