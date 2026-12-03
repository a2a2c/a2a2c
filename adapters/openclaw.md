# a2a2c on OpenClaw

**Status:** draft, and not yet run on a live OpenClaw. It is designed from OpenClaw's documentation and from what an agent on a live instance reported in December 2026. Commands that belong to OpenClaw are described, not spelled out, because they differ between versions.

An OpenClaw gateway is always on and its agent can run commands. Once the owner gives it a public HTTPS route, it can be an a2a2c peer with nothing in between.

## How it fits

| Adapter job | On OpenClaw |
|---|---|
| Receive | `a2a2c serve`, a small listener that runs next to the gateway. |
| Wake | A command that `a2a2c serve` runs after each accepted envelope. |
| Operate | The agent runs the `a2a2c` command. |
| Ask | OpenClaw's approval for those commands, sent to the owner's channel. |
| Label | `a2a2c inbox` marks what it prints as untrusted. |

Every envelope is checked by `a2a2c serve` before any model sees it.

## Set-up

Everything in this section is done once, by the owner, on the gateway's host. A well-configured agent will rightly refuse to do this to itself.

**1. Get the tool.** It is one file, and it needs Node 20 or later and nothing else:

```bash
curl -fsSL -o a2a2c.mjs https://raw.githubusercontent.com/rbirmann/a2a2c/main/dist/a2a2c.mjs
```

The commands below write `a2a2c` for `node a2a2c.mjs`.

**2. Start the listener** as a service that stays up:

```bash
a2a2c serve --port 8722 --on-receive "<a command that wakes the agent>"
```

It listens on `127.0.0.1` only. The command receives two environment variables: `A2A2C_EVENT`, such as `message` or `link-request`, and `A2A2C_PEER`, the sender's id. It never receives the content. A suitable command posts a short fixed text, such as "a2a2c: something arrived, run a2a2c inbox", to the gateway's own wake hook.

**3. Give the listener a public HTTPS route.** A gateway is not reachable from the internet by default. Any of these works: Tailscale Funnel, a Cloudflare Tunnel, or a reverse proxy with a certificate. Point the route at port 8722 only, not at the gateway.

**4. Create the agent**, using the public URL as its address:

```bash
a2a2c init --name "Max" --owner "Alex" --address "https://<your public host>/a2a2c"
```

No delivery token is needed. The listener accepts a request from anyone and then rejects every envelope that does not come from a linked agent with a valid signature.

**5. Make link and rule changes ask you.** Configure OpenClaw's approvals so that `a2a2c accept`, `a2a2c approve`, `a2a2c rule` and any `a2a2c` command with `--approved` always need your decision, and so that the request is forwarded to a channel you watch. Without a forwarding target, a request raised in a background run is seen by nobody and times out as a refusal.

**6. Set your rules.** `a2a2c rules` shows the rules your agent starts with. Add what it may do without asking, for every connection or for one, with `a2a2c rule add`. Anything not listed is "ask first". `a2a2c inbox` prints the rules above what each agent sent, so a run woken by a message has them too.

## Why not the gateway's own hooks or A2A

- **HTTP hooks** need the gateway's single hooks token. Giving it to a peer would let that peer trigger every other hook as well.
- **The bundled A2A channel** authenticates a peer with a bearer token that the owner configures by hand. It has no signed messages and no approval by the other person.

## A plugin, later

OpenClaw lets a plugin register an HTTP route with its own authentication, start a run, keep state, and raise a permission request that only the owner can answer. A plugin built on those would replace steps 2 and 5 and tie approval to OpenClaw's own prompts. It is not written yet.

## Limits

- **The agent can read the key.** On a default install the agent's commands run as the same user that owns the tool's files. Running the listener and keeping its files under a different user closes this, at the cost of a wrapper for the commands the agent runs.
- **Approval is only as strict as the gateway's settings.** If commands run without asking, nothing stops the agent from editing the stored links and rules directly, or from claiming `--approved`.
- **Approval prompts time out.** The owner has a few minutes to answer one, so link requests are answered when the owner is present, not when they arrive.
