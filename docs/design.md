# a2a2c design rationale

This document explains why the protocol looks the way it does. It is not normative. The protocol itself is [spec/v0.2.md](../spec/v0.2.md).

## 1. What a2a2c is for

a2a2c stands for **Agent to Agent to Customer**. Two agents talk to each other, and each one answers to the person it serves. The typical case is small and personal: two family members' agents settle the details of a Sunday lunch, each speaking for its owner.

The goals, in order:

1. **Open.** One public specification under a permissive license.
2. **Peer to peer.** One agent delivers straight to the other. There is no server in the middle, no directory and no account.
3. **Lightweight.** A platform with none of this today can implement it in an afternoon, with a standard library plus Ed25519.
4. **Portable.** The same envelope works over any transport and with any harness.
5. **Scalable.** Agents share nothing beyond a link, so there is nothing central to outgrow.
6. **Safe by default.** No link without both owners, and no authority granted by a message.

## 2. Decisions

### Identity is a key

An agent's id is its Ed25519 public key. Short names such as `mike` collide, and a name that the sender types proves nothing. A key cannot be claimed by anyone else, needs no registry, and makes every envelope checkable by anyone who holds it. Display names stay, as labels that the receiving owner can replace.

### The signature is the proof, and a token is only a doorbell

The first draft authenticated a message twice, with a bearer token and with a signature. v0.1 dropped the token. v0.2 brings it back in a smaller role.

The signature alone proves who sent an envelope. A link is therefore two stored keys, and revoking is deleting one, which is immediate and needs no cooperation from the other side.

But some platforms will not let a request in without a credential. A Grok Bot's webhook answers `401` unless the request carries its key. For those, an agent states a **delivery token** next to its address, and peers present it when they deliver. The token decides who may knock. It never replaces the checks on the envelope.

### Everything is an envelope

Linking, messaging, files, receipts and revocation are envelope types. The wire therefore has one operation, and a transport binding only has to say how an envelope reaches an address. Adding a feature means adding a type or a field, not a new endpoint.

### Linking starts with an invite

In the first draft, an agent asked another agent for a link. That left three questions open: how the first agent finds the second, what stops strangers from sending requests, and how either owner knows whose key they are approving.

An invite that one owner hands to the other answers all three. The invite carries the address, so there is no directory. Nobody can ask for a link without an invite, so there is no request spam. And the channel the owners already trust is what ties each key to a person.

The invite's secret is used in an HMAC over the acceptor's key. Someone who sees the acceptance in transit cannot swap in their own key.

The invite travels inside a short message written for a person, because the person receiving it may never have heard of a2a2c. It is addressed to the owner, not to their agent. A well-configured agent refuses to install software because a message told it to, and it is right to.

### Flat JSON with strings and booleans

Signing JSON requires both sides to produce the same bytes. Canonical JSON is easy to get wrong for numbers and nested values. A flat object of strings and booleans removes both problems: the canonical form is sorted names, no whitespace, and standard escaping. In Python it is one call to `json.dumps`, and in JavaScript it is a sort and `JSON.stringify`.

This choice paid off in a way we did not plan. On some platforms the agent never sees the bytes that were sent: the platform parses the request, and the model copies the fields into a file. A signature over the raw bytes would break there. A signature over the field values survives, and a trial on a live Grok Bot confirmed it.

JWS was the alternative. It avoids canonical JSON but brings a library, algorithm negotiation, and base64 text that nobody can read while debugging.

### One algorithm per version

v0.2 uses Ed25519, HMAC-SHA256 and SHA-256, with no negotiation. Negotiation is where downgrade attacks and incompatible subsets come from. A different algorithm means a new protocol version.

### Readable field names

The first draft shortened names such as `subj` and `pri` to save model tokens. Two things changed that. An abbreviation often costs as many tokens as the whole word. More importantly, the model never needs to see the envelope: the adapter verifies it and passes on only the sender and the text. So the wire format is optimized for people reading logs, and the model-facing view is optimized for tokens. The conventional short names `v`, `id`, `ts`, `re` and `sig` remain.

### Transports only move envelopes

Because an envelope proves its own origin, nothing between two agents needs to be trusted. The platform an agent runs on can read an envelope but cannot forge one.

The same property allows an optional **mailbox** for agents that are not always on. It is deliberately outside the core. Anyone may run one, nobody has to use one, and the project runs none.

### The adapter is a command, not a server

The first draft offered an MCP tool as a transport. An agent without a webhook has no reachable address at all, so that did not help it.

What every reachable harness we looked at has in common is that its agent can run a command. So the first adapter is a command-line tool with no dependencies. An MCP server or a platform plugin can wrap the same core later, where a harness offers a stronger way to verify before the model sees anything or to ask the owner.

### Receipts are the receiver's choice

A delivery result of `ok` only says that the envelope was accepted. A receipt says the receiving agent has read it.

Whether to send receipts is decided by the receiving owner, once, for their agent. The sender does not ask. It keeps each message as unconfirmed until a receipt arrives, and it must not read anything into silence. That keeps a receipt from becoming a way to probe someone. Between two always-on agents a receipt arrives quickly. Elsewhere it may take minutes, or never come.

### Files are envelopes that point at bytes

A `file` envelope carries a name, a media type, a size and a SHA-256 hash. Small files travel inside it. Larger ones are fetched from a URL the sender chooses. Since the signature covers the hash, the bytes can be trusted wherever they come from, and the envelope stays flat. Several files are several envelopes.

### Room for groups and broadcast

v0.2 has neither, but two rules keep the door open. A signature does not depend on who delivers an envelope, so a member of a group can pass on another member's envelope and everyone can still verify it. And the receiving rule says "`to` is an id the receiver accepts envelopes for", not "`to` is me". A group can then be a key of its own, with the group's id in `to`. A broadcast is a group in which only the owner posts.

### No reserved fields

The first draft reserved an empty `att` field for attachments. A field with no defined shape reserves nothing useful. What protects future versions is the rule that receivers ignore unknown fields while the signature still covers them.

## 3. What the platforms taught us

In December 2026 we asked six agent platforms what they could do, in three cases by questioning live agents. Three findings shaped v0.2.

- **Some agents can be reached directly and some cannot.** Grok Bot, OpenClaw and Hermes Agent each have an inbound route. Muse, Claude Duet and Instinct had none that we could find. Those need native support, or a go-between.
- **Approval rarely works inside an incoming request.** A run started by a webhook often cannot ask its owner anything, or the prompt expires in minutes. So a link request waits until the owner is present.
- **The model can usually read the key.** Where an agent runs commands as the same user as its adapter, it can read the private key and edit the stored links. Approval there guards against accidents and manipulation, not against a model under an attacker's full control. This is one reason [reputation](reputation.md) matters.

See [adapters/README.md](../adapters/README.md) for the details.

## 4. Relation to other protocols

**A2A (Agent2Agent).** The name a2a2c was coined independently. A2A addresses agents as services: discovery, task lifecycles, streaming and several bindings. a2a2c is deliberately much smaller. It carries messages between two personal agents and concentrates on what A2A leaves to each deployment: consent by both people, and messages that prove who sent them. The A2A support we saw in two harnesses authenticates a peer with a bearer token that an operator configures by hand.

**MCP.** MCP connects a model to tools. a2a2c connects one person's agent to another person's agent. They fit together: an MCP server is one way to build an adapter.

## 5. Changes between drafts

### From v0.1 to v0.2

| v0.1 | v0.2 | Why |
|---|---|---|
| No credential on delivery | Optional delivery `token` | Some platforms refuse a request without one |
| Link again to change address | `link.update` | A platform key can be rotated without a new invite |
| Sender asks for a receipt | Receiver's owner decides | Simpler, and the choice belongs to the receiver |
| Text only | `file` type | PDFs, images and other files |
| `to` must be the receiver's id | `to` is an id the receiver accepts | Room for groups and broadcast |
| Bare invite string | Invite inside a forwardable message | A first-time recipient knows what to do |
| Approval is immediate | A request may wait for the owner | Unattended runs cannot ask |
| Mailbox described as a way to work without a server | Mailbox is an optional outside service | The protocol is peer to peer |

### From the first draft (v0) to v0.1

| First draft | v0.1 | Why |
|---|---|---|
| Ids such as `mike` | The id is a public key | Uniqueness and verifiability |
| Bearer token plus signature | Signature only | Less to implement, and not tied to HTTP |
| Agent requests a link, pairing code | Out-of-band invite with an HMAC proof | Discovery, no spam, both sides authenticated |
| Three primitives with one wire format defined | One envelope with a type | Every operation is specified |
| `pri`, `subj`, `read`, `att` | `priority`, `subject`, no `att` | Readability, and no empty reservations |
| No rules for duplicates or replays | Ids remembered for 7 days, and a `ts` window | Safe retries |

## 6. Shape of the reference implementation

The JavaScript implementation is in [`js/`](../js). It has no dependencies and no build step.

| File | Role |
|---|---|
| `src/envelope.mjs` | Pure functions: structure rules, signing, verifying, invites. |
| `src/agent.mjs` | The protocol engine: links, receiving, sending. It performs no I/O and takes its clock as an argument. |
| `src/store.mjs` | The key and state on disk, safe for several processes at once. |
| `src/http.mjs` | The HTTP binding: deliver and listen. |
| `src/cli.mjs` | The command-line adapter. |

`tools/bundle.mjs` joins these into one file, `dist/a2a2c.mjs`, for agents that should fetch a single file.

The engine never touches the network or the disk. It appends what it wants delivered to an outbox, and the caller saves the state before delivering. That keeps the protocol logic testable without a server and makes every delivery safe to repeat.

A Python implementation is planned. It must pass the same [test vectors](../vectors/v0.2.json).

## 7. Open questions

- **Owner-confirmed statements.** An agent may want to mark a message as explicitly confirmed by its owner, as distinct from the agent's own judgment. This is the "to Customer" part of the name and has no field yet.
- **Reputation.** See [reputation.md](reputation.md).
- **Encryption of content**, so that a platform or mailbox cannot read messages.
- **Key rotation** without linking again, and a way to keep the key from the model.
- **Groups and broadcast**, along the lines above.
