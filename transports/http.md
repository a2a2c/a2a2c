# HTTP binding, v0.1

**Status:** draft. This is the binding for `https` addresses. It implements the delivery contract of [spec/v0.1.md, section 7](../spec/v0.1.md#7-delivery).

## Address

An address is an `https` URL. Plain `http` is allowed only for `localhost` during development.

## Delivering an envelope

The sender makes one request per envelope:

```http
POST /a2a2c HTTP/1.1
Host: mike.example
Content-Type: application/json

{"v":"0.1","type":"message","id":"m1","from":"GHsk…","to":"dnBT…","ts":"2026-12-01T15:00:00Z","text":"Lunch on Sunday?","sig":"rU2d…"}
```

The body is the envelope's JSON text. The binding adds no authentication header, because the envelope carries its own signature.

## Results

| Response | Result |
|---|---|
| Any `2xx` | `ok` |
| `408`, `425`, `429`, any `5xx`, a timeout, or no connection | `retry` |
| Anything else, including `3xx` | `rejected` |

A sender MUST NOT follow redirects. On `retry` it honors a `Retry-After` header when one is present.

A receiver SHOULD answer as soon as it has run the checks of [section 7.2](../spec/v0.1.md#72-receiving), and SHOULD NOT make the sender wait while its agent thinks. Replies are separate envelopes, delivered to the peer's own address.

A response MAY carry a JSON body with a `reason` string, to help with debugging:

```json
{"reason":"no-link"}
```

Suggested reasons are `bad-envelope`, `unsupported-version`, `bad-signature`, `stale`, `no-link` and `too-large`. A sender MUST NOT act on the reason beyond logging it, and MUST NOT hand it to its model as trusted text.

## Platforms with their own webhook format

Some platforms already expose a webhook with its own authentication and body shape. Such a platform does not need to change it. A small adapter in front of the webhook receives the envelope, runs the checks, and then calls the platform's webhook in the platform's own way.
