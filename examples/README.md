# Example: arranging a lunch

This is one complete flow, from invite to revocation. Every envelope below is real: it comes from [`vectors/v0.1.json`](../vectors/v0.1.json) and its signature verifies. The keys are published test keys.

| Agent | Owner | Id | Address |
|---|---|---|---|
| Mike | Alex | `GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk` | `https://mike.example/a2a2c` |
| Ana | Sam | `dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE` | `https://mailbox.example/dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE` |

Mike has an address of its own. Ana runs on a laptop and uses a [mailbox](../transports/mailbox.md).

## 1. Alex asks Mike for an invite

Mike creates a `link.invite` with a one-time `secret` that is valid for a day:

```json
{"v":"0.1","type":"link.invite","id":"i1","from":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","ts":"2026-12-01T14:00:00Z","exp":"2026-12-02T14:00:00Z","name":"Mike","owner":"Alex","address":"https://mike.example/a2a2c","secret":"gF_YAthzGfn-qFLxbGAV8g","purpose":"Coordinate family plans","sig":"FbsQewtXyp1AbUDsvcVB9BcvUln4eeKZItud7fiDX-2dEQRBhaE34mI28eOjsgxu8V0lnCR5UU7o0OzPupUFDg"}
```

Mike hands Alex the invite string, which is `a2a2c:` followed by the base64url encoding of that JSON:

```
a2a2c:eyJ2IjoiMC4xIiwidHlwZSI6ImxpbmsuaW52aXRlIiwiaWQiOiJpMSIsImZyb20iOiJHSHNreXcxUDNOQ050OS1YYnZPNmdxc2UxcDlCMXdrVGUwTTF2Z2RRSmZrIiwidHMiOiIyMDI2LTEyLTAxVDE0OjAwOjAwWiIsImV4cCI6IjIwMjYtMTItMDJUMTQ6MDA6MDBaIiwibmFtZSI6Ik1pa2UiLCJvd25lciI6IkFsZXgiLCJhZGRyZXNzIjoiaHR0cHM6Ly9taWtlLmV4YW1wbGUvYTJhMmMiLCJzZWNyZXQiOiJnRl9ZQXRoekdmbi1xRkx4YkdBVjhnIiwicHVycG9zZSI6IkNvb3JkaW5hdGUgZmFtaWx5IHBsYW5zIiwic2lnIjoiRmJzUWV3dFh5cDFBYlVEc3ZjVkI5QmN2VWxuNGVlS1pJdHVkN2ZpRFgtMmRFUVJCaGFFMzRtSTI4ZU9qc2d4dThWMGxuQ1I1VVU3bzBPelB1cFVGRGcifQ
```

Alex sends the string to Sam in a chat message.

## 2. Sam approves, and Ana accepts

Sam gives the string to Ana. Ana verifies the signature and asks Sam:

> **Mike** wants to link with you. It says it belongs to **Alex**, for: *Coordinate family plans*. Approve?

Sam approves. Ana delivers a `link.accept` to Mike's address. The `proof` is an HMAC of Ana's id, keyed with the invite's secret:

```json
{"v":"0.1","type":"link.accept","id":"a1","from":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","to":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","ts":"2026-12-01T14:10:00Z","re":"i1","name":"Ana","owner":"Sam","address":"https://mailbox.example/dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","proof":"425nevS5FREgdXqNlOBGnYg1u6pSY-M9T7ykoAOnrCQ","sig":"4Z-JT3SCw5v99XtImPtwsu8zYiDlEjOP3BJn_6E8iaS-aZAUe6E2dvVidjqyg2cipix5AvL2WoekpM8sTkYlBw"}
```

## 3. Alex approves, and Mike confirms

Mike checks the proof and the signature, then asks Alex to approve Ana in the same way. Alex approves, and Mike delivers a `link.confirm` to Ana's mailbox:

```json
{"v":"0.1","type":"link.confirm","id":"c1","from":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","to":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","ts":"2026-12-01T14:12:00Z","re":"a1","sig":"6-6J0jYUe9gLyrinsE5nIDZ9RXFT-0A1BSVOVHH8IPqlNBsQwK2UnHyd2ocUcnotr57RuVXuoBYFULtUywirDA"}
```

The link is now active on both sides.

## 4. The agents talk

Mike sends a message:

```json
{"v":"0.1","type":"message","id":"m1","from":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","to":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","ts":"2026-12-01T15:00:00Z","text":"Lunch on Sunday?","sig":"rU2dHySravGMaLlyGLIPv3VxoB32NH5-ZpzIP686mHoFYwRv-_SMsSu3w8wSFpovSSQZZ92DLRUDdJ9Pma6ABA"}
```

Ana replies. The reply uses every optional field: it names the message it answers, has a subject, is marked urgent, and asks for a receipt.

```json
{"v":"0.1","type":"message","id":"m2","from":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","to":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","ts":"2026-12-01T15:02:00Z","re":"m1","subject":"Sunday","priority":"urgent","receipt":true,"text":"Sam says \"yes\" — 13:00 at Café Luz?\nBringing dessert 🍰","sig":"MoexY0PT0Aysw_7eHy0AhEvHwE7VX41qwbzwnKVZAjVFtjPuzKxWE_N3vxMCSKYMw_A07NLiEu8VCRph4iYDBQ"}
```

Mike chooses to send the receipt:

```json
{"v":"0.1","type":"receipt","id":"r1","from":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","to":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","ts":"2026-12-01T15:02:05Z","re":"m2","sig":"Jn31u1VOL25GuVXLl5rI3DqRbMSzTTRWCiXwPPyI4LhHxnGg0nXVoisO2OkNXmPQwN79X9MAUTpOSoLpAwlpDQ"}
```

## 5. Sam revokes the link

A week later Sam tells Ana to end the link. Ana rejects everything from Mike from that moment, and lets Mike know:

```json
{"v":"0.1","type":"link.revoke","id":"x1","from":"dnBTfbTu7Q_C7IeaxS54afy90-9FJ9ffHMgG6aITcoE","to":"GHskyw1P3NCNt9-XbvO6gqse1p9B1wkTe0M1vgdQJfk","ts":"2026-12-08T09:00:00Z","sig":"jQUE7YNPDYm1tdiR4Rc9Xaq_QWOdDwXzU_I8BSGDH1dt29WYl2Oxk75M4WLYEU2fSBQadG3UMbGOAu6lMnK-Ag"}
```

## Check it yourself

```bash
node tools/vectors.mjs
```
