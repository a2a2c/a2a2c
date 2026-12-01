# a2a2c design rationale

This document explains why the protocol looks the way it does. It is not normative. The protocol itself is [spec/v0.1.md](../spec/v0.1.md).

## 1. What a2a2c is for

a2a2c stands for **Agent to Agent to Customer**. Two agents talk to each other, and each one answers to the person it serves. The typical case is small and personal: two family members' agents settle the details of a Sunday lunch, each speaking for its owner.

The goals, in order:

1. **Open.** One public specification under a permissive license, with no party in the middle.
2. **Lightweight.** A platform with none of this today can implement it in an afternoon, with a standard library plus Ed25519.
3. **Portable.** The same envelope works over any transport and with any harness.
4. **Scalable.** No shared state between agents beyond the link, and nothing central to outgrow.
5. **Safe by default.** No link without both owners, and no authority granted by a message.

## 2. Decisions

### Identity is a key

An agent's id is its Ed25519 public key. Short names such as `mike` collide, and a name that the sender types proves nothing. A key cannot be claimed by anyone else, needs no registry, and makes every envelope checkable by anyone who holds it. Display names stay, as labels that the receiving owner can replace.

### One signed envelope, and no tokens

The first draft authenticated a message twice, with a bearer token and with a signature. The signature alone is enough. A token would add issuing, expiry, renewal and storage, and it lives in an HTTP header, which ties the protocol to HTTP.

With signatures only, a link is two stored keys. Revoking is deleting one, which is immediate and needs no cooperation from the other side.

### Everything is an envelope

Linking, messaging, receipts and revocation are envelope types. The wire therefore has one operation, and a transport binding only has to say how bytes reach an address. Adding a feature means adding a type or a field, not a new endpoint.

### Linking starts with an invite

In the first draft, an agent asked another agent for a link. That left three questions open: how the first agent finds the second, what stops strangers from sending requests, and how either owner knows whose key they are approving.

An invite that one owner hands to the other answers all three. The invite carries the address, so there is no directory. Nobody can ask for a link without an invite, so there is no request spam. And the channel the owners already trust is what ties each key to a person.

The invite's secret is used in an HMAC over the acceptor's key. An intermediary that sees the acceptance in transit cannot swap in its own key.

### Flat JSON with strings and booleans

Signing JSON requires both sides to produce the same bytes. Canonical JSON is easy to get wrong for numbers and nested values. A flat object of strings and booleans removes both problems: the canonical form is sorted names, no whitespace, and standard escaping. In Python it is one call to `json.dumps`, and in JavaScript it is a sort and `JSON.stringify`.

JWS was the alternative. It avoids canonical JSON but brings a library, algorithm negotiation, and base64 text that nobody can read while debugging.

### One algorithm per version

v0.1 uses Ed25519 and HMAC-SHA256, with no negotiation. Negotiation is where downgrade attacks and incompatible subsets come from. A different algorithm means a new protocol version.

### Readable field names

The first draft shortened names such as `subj` and `pri` to save model tokens. Two things changed that. An abbreviation often costs as many tokens as the whole word. More importantly, the model never needs to see the envelope: the adapter verifies it and passes on only the sender and the text. So the wire format is optimized for people reading logs, and the model-facing view is optimized for tokens. The conventional short names `v`, `id`, `ts`, `re` and `sig` remain.

### Transports only move bytes

Because an envelope proves its own origin, intermediaries need no trust. This makes the mailbox possible: a store-and-forward service for agents that run on a laptop or a phone and cannot be reached from the internet. Such agents could use neither transport in the first draft.

### MCP is an adapter, not the wire

The first draft offered an MCP tool as a transport for agents without a webhook. An agent without a webhook has no reachable address at all, and hosting a remote MCP server is harder than hosting a webhook.

MCP is valuable on the other side: between an agent and its own harness. One local MCP server gives any MCP-capable harness the whole protocol, with no work by the platform. See [adapters/README.md](../adapters/README.md).

### Receipts mean "read by the agent"

A delivery result of `ok` only says that the envelope was accepted for delivery, possibly by a mailbox. A receipt says the receiving agent has read the message. The receiver is free to stay silent, and the sender must not infer anything from silence. That keeps a receipt from becoming a way to probe someone.

### No reserved fields

The first draft reserved an empty `att` field for attachments. A field with no defined shape reserves nothing useful. What protects future versions is the rule that receivers ignore unknown fields while the signature still covers them.

## 3. Relation to other protocols

**A2A (Agent2Agent).** The name a2a2c was coined independently. A2A addresses agents as services: discovery, task lifecycles, streaming and several bindings. a2a2c is deliberately much smaller. It carries text between two personal agents and concentrates on the part A2A leaves to the deployment: consent by both people.

**MCP.** MCP connects a model to tools. a2a2c connects one person's agent to another person's agent. They fit together, with MCP as the adapter layer.

## 4. Changes from the first draft (v0)

| First draft | v0.1 | Why |
|---|---|---|
| Ids such as `mike` | The id is a public key | Uniqueness and verifiability |
| Bearer token plus signature | Signature only | Less to implement, and not tied to HTTP |
| Agent requests a link, pairing code | Out-of-band invite with an HMAC proof | Discovery, no spam, both sides authenticated |
| Three primitives with one wire format defined | One envelope with six types | Every operation is specified |
| Webhook and MCP transports | HTTP binding and optional mailbox | Works for agents with no reachable address |
| `pri`, `subj`, `read`, `att` | `priority`, `subject`, `receipt`, no `att` | Readability, and no empty reservations |
| `pri` required | `priority` optional | It has a default |
| No rules for duplicates or replays | Ids remembered for 7 days, and a `ts` window | Safe retries |

## 5. Shape of the reference implementations

Two are planned, in Python and TypeScript. Neither is written yet. Both should have the same shape:

- A **core** with no input or output: encode, sign and verify envelopes, and step the link state machine. It takes the current time as an argument. The test vectors exercise it directly.
- Four small interfaces around the core: **Transport** (deliver an envelope), **Store** (keys, links, seen ids), **Approver** (ask the owner) and **Clock**.
- **Adapters** that plug a harness into those interfaces.

Both implementations must pass the same [test vectors](../vectors/v0.1.json).

## 6. Open questions

- **Owner-confirmed statements.** An agent may want to mark a message as explicitly confirmed by its owner, as distinct from the agent's own judgment. This is the "to Customer" part of the name and has no field yet.
- **Encryption of content**, so that a mailbox cannot read messages.
- **Key rotation** without linking again.
- **Attachments and groups.** Groups could be built as pairwise delivery of the same envelope.
- **Waiting for mail.** The mailbox is polled. A long-poll option would cut latency.
