// The HTTP binding. See transports/http.md.

import http from 'node:http';
import net from 'node:net';

const TIMEOUT_MS = 15_000;
const MAX_BODY_BYTES = 262_144;
const RETRY_STATUS = new Set([408, 425, 429]);

const isLoopback = (host) => host === 'localhost' || host === '[::1]' || /^127\./.test(host);

const isPrivate = (host) =>
  isLoopback(host)
  || /\.(local|internal|lan)$/.test(host)
  || (net.isIPv4(host) && /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(host))
  || /^\[(f[cd]|fe80)/i.test(host);

/** Why an address must not be used, or null when it is acceptable. */
export function addressProblem(address, { allowPrivate = false } = {}) {
  if (!URL.canParse(address)) return 'not a URL';
  const { protocol, hostname } = new URL(address);
  if (protocol !== 'https:' && !(protocol === 'http:' && isLoopback(hostname))) return 'not https';
  if (isPrivate(hostname) && !allowPrivate) return 'points at a private network';
  return null;
}

/** Delivers one envelope and reports `ok`, `retry` or `rejected`. */
export async function deliver({ envelope, address, token }, { fetch = globalThis.fetch, allowPrivate = false } = {}) {
  const problem = addressProblem(address, { allowPrivate });
  if (problem) return { result: 'rejected', reason: `address ${problem}` };

  let response;
  try {
    response = await fetch(address, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
      body: JSON.stringify(envelope),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    return { result: 'retry', reason: error.cause?.code ?? error.name };
  }

  const { status } = response;
  if (status >= 200 && status < 300) return { result: 'ok' };
  if (status >= 500 || RETRY_STATUS.has(status)) return { result: 'retry', reason: `http ${status}` };
  const { reason } = await response.json().catch(() => ({}));
  return { result: 'rejected', reason: typeof reason === 'string' ? reason.slice(0, 40) : `http ${status}` };
}

/**
 * Listens for envelopes. `handle(envelope)` returns { result, reason } and decides the response.
 * It binds to loopback by default: put a TLS proxy or a tunnel in front of it.
 */
export function serve({ port, host = '127.0.0.1', handle }) {
  const reply = (response, status, body) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };

  const server = http.createServer(async (request, response) => {
    if (request.method !== 'POST') return reply(response, 405, { reason: 'post-only' });
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) return reply(response, 413, { reason: 'too-large' });
        chunks.push(chunk);
      }
      let envelope;
      try {
        envelope = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      } catch {
        return reply(response, 400, { reason: 'bad-envelope' });
      }
      const { result, reason } = await handle(envelope);
      return result === 'ok' ? reply(response, 200, { result }) : reply(response, 400, { reason });
    } catch {
      return reply(response, 500, { reason: 'try-again' });
    }
  });
  return new Promise((resolve) => server.listen(port, host, () => resolve(server)));
}
