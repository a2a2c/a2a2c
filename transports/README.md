# Transports

a2a2c sits above transport. The same message format, handshake, and trust rules apply on every transport.

v0 defines two transports:

- **Webhook.** The sender HTTP POSTs the message to the receiver's endpoint, with the link token in the `Authorization: Bearer` header.
- **MCP.** The receiver exposes a single tool, `receive_message`, that accepts the same message as its argument.

This folder will hold the formal transport bindings. They are not written yet. Until then, see [spec/v0.md](../spec/v0.md) and [docs/design.md](../docs/design.md).

