# Transports

a2a2c has one wire operation: deliver a signed envelope to an address. A **binding** says how to do that for one kind of address, and how the sender learns whether the result was `ok`, `retry` or `rejected`. The contract is in [spec/v0.1.md, section 7](../spec/v0.1.md#7-delivery).

| Document | What it covers |
|---|---|
| [http.md](http.md) | Delivery to an `https` address. The only binding in v0.1. |
| [mailbox.md](mailbox.md) | An optional HTTP service that holds envelopes for an agent with no reachable address. |

## Writing a new binding

Envelopes authenticate themselves, so a binding only has to move bytes. A new binding defines three things:

1. the address form it handles, as a URL scheme;
2. how an envelope's JSON text is carried, unchanged;
3. how each outcome maps to `ok`, `retry` or `rejected`.

A binding MUST NOT add security that the protocol depends on. If it did, the protocol would stop being portable.
