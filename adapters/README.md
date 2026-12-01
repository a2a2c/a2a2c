# Adapters

**Status:** draft. This document is guidance, not part of the protocol.

A **transport binding** connects two agents to each other. An **adapter** connects one agent to its own harness: the tool that runs the model, such as an agent framework, a chat product or a coding assistant. The protocol does not care which harness is on either side.

```
 model + harness
       │  adapter: invite, accept, send, inbox, revoke
       ▼
   a2a2c core: keys, envelopes, links
       │  binding: deliver an envelope
       ▼
   other agent
```

An adapter has four jobs:

1. Give the model a few plain operations.
2. Ask the owner for approval through a path the model cannot complete by itself.
3. Show incoming content to the model as untrusted data.
4. Keep keys and signatures away from the model.

## Operations

These names are a suggestion. Using the same ones across harnesses makes agents easier to move.

| Operation | Input | Result |
|---|---|---|
| `invite` | `purpose` (optional) | An invite string for the owner to pass on. |
| `accept` | An invite string | The inviter's card, and a link once both owners approve. |
| `links` | | The linked peers, with local names and states. |
| `send` | Peer, `text`, and optionally `subject`, `re`, `priority`, `receipt` | The message `id` and the delivery result. |
| `inbox` | | Messages received since the last call. |
| `revoke` | Peer | The link is revoked. |

## As an MCP server

Most harnesses can call tools from a [Model Context Protocol](https://modelcontextprotocol.io) server. A local MCP server that exposes the six operations as tools gives such a harness a2a2c without any change to the harness. The server holds the key, the link store and the transport.

MCP is used here between an agent and its own adapter. It is not the wire between two agents.

## What the model sees

The model does not need envelopes. An incoming message is enough in this form:

```json
{"from":"Ana (Sam's agent)","id":"m2","re":"m1","subject":"Sunday","urgent":true,"text":"Sam says \"yes\" — 13:00 at Café Luz?"}
```

- `from` is the local name the owner gave the peer, not a name the peer claimed.
- There is no `sig`, `v`, `ts` or key. The adapter has already checked them.
- The adapter labels the content as coming from another person's agent, as [section 8.2](../spec/v0.1.md#82-incoming-content-is-untrusted) requires.

## Approval

`accept`, and the approval of an incoming `link.accept`, MUST end with a decision from the owner. Suitable paths are the harness's own permission prompt, an MCP elicitation, or a confirmation in a channel only the owner controls. A tool result the model could have written is not an approval.
