// The protocol engine: linking, receiving and sending. See spec/v0.2.md, sections 5 to 8.
//
// An Agent owns a key and a plain `state` object. It performs no I/O. Envelopes it wants
// delivered are appended to `state.outbox`, and the caller saves the state and delivers them.

import crypto from 'node:crypto';
import {
  VERSION, EnvelopeError, b64u, unb64u, checkStructure, digest, idOf, inviteString, proofFor, readInvite,
  sameProof, sign, timestamp, verifySignature,
} from './envelope.mjs';

const DAY_MS = 86_400_000;
export const RETENTION_MS = 7 * DAY_MS;
const CLOCK_SKEW_MS = 5 * 60_000;
const SENT_HISTORY_MS = 30 * DAY_MS;
const MAX_REQUESTS_PER_INVITE = 3;

/** A mistake by the caller, as opposed to a bad envelope from a peer. */
export class UsageError extends Error {}

const reject = (reason) => {
  throw new EnvelopeError(reason);
};

export const emptyState = (self = {}) => ({
  self: { receipts: false, ...self },
  invites: {}, // invite id -> { secret, exp, purpose, used }
  requests: {}, // peer id -> a link that is pending, on either side
  links: {}, // peer id -> a link that is active or revoked
  seen: {}, // "from id" -> ts of every envelope accepted
  inbox: [], // messages and files the agent has not read yet
  sent: {}, // envelope id -> { to, ts, confirmed }
  outbox: [], // { envelope, address, token } waiting to be delivered
});

/** The message an owner forwards to the person they want to link with. Spec section 5.1. */
export function inviteMessage({ name, owner, string, about }) {
  const who = owner ? `${name}, ${owner}'s agent,` : `${name}, an agent,`;
  return [
    `${who} would like to link with your agent using a2a2c,`,
    'an open protocol for agents to message each other.',
    'Give this whole message to your agent to accept.',
    '',
    string,
    ...(about ? ['', `New to a2a2c? ${about}`] : []),
  ].join('\n');
}

export class Agent {
  #seed;
  #now;
  #random;

  constructor({ seed, state, now = () => new Date(), random = crypto.randomBytes }) {
    this.#seed = seed;
    this.#now = now;
    this.#random = random;
    this.state = state;
    this.id = idOf(seed);
  }

  // --- Linking: the inviter's side -------------------------------------------

  /** Creates an invite. `address` and `token` default to the agent's own. */
  invite({ purpose, days = 1, address, token } = {}) {
    const self = this.#self({ address, token });
    const exp = timestamp(new Date(this.#now().getTime() + days * DAY_MS));
    const secret = b64u(this.#random(16));
    const envelope = this.#sign('link.invite', null, { exp, secret, purpose, ...self });
    this.state.invites[envelope.id] = { secret, exp, purpose, used: false };
    return { envelope, string: inviteString(envelope) };
  }

  /** Link requests that are waiting for this agent's owner. */
  requests() {
    return Object.entries(this.state.requests)
      .filter(([, request]) => request.role === 'inviter')
      .map(([id, { name, owner, purpose }]) => ({ id, name, owner, purpose }));
  }

  /** The owner approved a request: the link becomes active and the peer is told. */
  approve(reference) {
    const peer = this.#find(reference, this.#inviterRequests());
    const request = this.state.requests[peer];
    const invite = this.state.invites[request.invite];
    if (timestamp(this.#now()) > invite.exp) throw new UsageError('That invite has expired. Create a new one.');

    invite.used = true;
    for (const [other, { role, invite: inviteId }] of Object.entries(this.state.requests)) {
      if (other !== peer && role === 'inviter' && inviteId === request.invite) delete this.state.requests[other];
    }
    const link = this.#activate(peer, request);
    this.#send('link.confirm', peer, { re: request.accept });
    return this.#describe(peer, link);
  }

  /** The owner refused a request. */
  refuse(reference) {
    const peer = this.#find(reference, this.#inviterRequests());
    const request = this.state.requests[peer];
    delete this.state.requests[peer];
    this.#send('link.revoke', peer, {}, request);
  }

  // --- Linking: the acceptor's side ------------------------------------------

  /** Reads an invite without changing anything, so the owner can see who is asking. */
  inspect(text) {
    const invite = readInvite(text);
    const { from: id, name, owner, purpose, exp } = invite;
    return { id, name, owner, purpose, exp, expired: timestamp(this.#now()) > exp, invite };
  }

  /** The owner approved an invite: sends `link.accept` and waits for the inviter. */
  accept(text, { address, token } = {}) {
    const card = this.inspect(text);
    if (card.id === this.id) throw new UsageError('That invite is your own.');
    if (card.expired) throw new UsageError('That invite has expired. Ask for a new one.');

    const { invite } = card;
    const destination = { address: invite.address, token: invite.token };
    const proof = proofFor(invite.secret, this.id);
    const envelope = this.#send('link.accept', card.id, { re: invite.id, proof, ...this.#self({ address, token }) }, destination);
    this.state.requests[card.id] = {
      role: 'acceptor', accept: envelope.id, exp: invite.exp, ...destination,
      name: card.name, owner: card.owner, purpose: card.purpose,
    };
    return card;
  }

  // --- Links ------------------------------------------------------------------

  links() {
    return Object.entries(this.state.links).map(([id, link]) => this.#describe(id, link));
  }

  /** Sets the owner's own name for a peer. */
  rename(reference, label) {
    const peer = this.#find(reference, this.state.links);
    this.state.links[peer].label = this.#freeLabel(label, peer);
    return this.#describe(peer, this.state.links[peer]);
  }

  /** Ends a link at once, and tells the peer. */
  revoke(reference) {
    const peer = this.#find(reference, this.state.links);
    const link = this.state.links[peer];
    if (link.state === 'revoked') throw new UsageError('That link is already revoked.');
    link.state = 'revoked';
    this.#send('link.revoke', peer);
    return this.#describe(peer, link);
  }

  /**
   * Tells one peer, or every active peer, a new address and token for this agent.
   * With no `reference`, the new values also become the agent's defaults.
   */
  update({ address, token }, reference) {
    if (!address) throw new UsageError('An address is required.');
    const active = Object.fromEntries(Object.entries(this.state.links).filter(([, link]) => link.state === 'active'));
    const peers = reference ? [this.#find(reference, active)] : Object.keys(active);
    if (!reference) Object.assign(this.state.self, { address, token });
    for (const peer of peers) this.#send('link.update', peer, { address, token });
    return peers.length;
  }

  // --- Messages ---------------------------------------------------------------

  send(reference, { text, subject, re, urgent } = {}) {
    if (!text) throw new UsageError('A message needs some text.');
    const peer = this.#activePeer(reference);
    return this.#track(this.#send('message', peer, { text, subject, re, priority: urgent ? 'urgent' : undefined }));
  }

  /** Sends a file inline, or by reference when `url` says where its bytes can be fetched. */
  sendFile(reference, { filename, media = 'application/octet-stream', bytes, url, re }) {
    const peer = this.#activePeer(reference);
    const body = url ? { url } : { data: b64u(bytes) };
    const fields = { filename, media, size: String(bytes.length), hash: digest(bytes), re, ...body };
    try {
      return this.#track(this.#send('file', peer, fields));
    } catch (error) {
      if (error.reason === 'too-large') throw new UsageError('That file is too large to send inline. Host it and pass its URL.');
      throw error;
    }
  }

  /** Returns what has arrived since the last call. Sends receipts if the owner turned them on. */
  read() {
    const items = this.state.inbox.map((item) => ({ from: this.state.links[item.peer]?.label ?? item.peer, ...item }));
    if (this.state.self.receipts) {
      for (const { peer, id } of items) {
        if (this.state.links[peer]?.state === 'active') this.#send('receipt', peer, { re: id });
      }
    }
    this.state.inbox = [];
    return items;
  }

  /** Messages and files this agent sent that have no receipt yet. */
  unconfirmed() {
    return Object.entries(this.state.sent)
      .filter(([, sent]) => !sent.confirmed)
      .map(([id, { to, ts }]) => ({ id, to: this.state.links[to]?.label ?? to, ts }));
  }

  // --- Receiving --------------------------------------------------------------

  /**
   * Applies the checks of spec section 7.2 to one envelope.
   * Returns { result: 'ok', event, peer } or { result: 'rejected', reason }.
   */
  receive(envelope) {
    try {
      return { result: 'ok', ...this.#accept(envelope) };
    } catch (error) {
      if (error instanceof EnvelopeError) return { result: 'rejected', reason: error.reason };
      throw error;
    }
  }

  #accept(envelope) {
    checkStructure(envelope); // checks 1 to 3
    if (envelope.to !== this.id) reject('wrong-recipient'); // check 4
    verifySignature(envelope); // check 5

    const age = this.#now().getTime() - Date.parse(envelope.ts); // check 6
    if (age < -CLOCK_SKEW_MS || age > RETENTION_MS) reject('stale');

    const key = `${envelope.from} ${envelope.id}`; // check 7
    if (key in this.state.seen) return { event: 'duplicate', ...this.#who(envelope.from) };

    const event = this.#handlers[envelope.type]?.(envelope) ?? reject('bad-envelope'); // check 8
    this.state.seen[key] = envelope.ts;
    return { event, ...this.#who(envelope.from) };
  }

  #handlers = {
    'link.accept': ({ from, id, re, ts, proof, name, owner, address, token }) => {
      const invite = this.state.invites[re];
      if (!invite || invite.used || ts > invite.exp) reject('no-link');
      if (!sameProof(proof, proofFor(invite.secret, from))) reject('no-link');
      const others = Object.entries(this.#inviterRequests()).filter(([peer, request]) => peer !== from && request.invite === re);
      if (others.length >= MAX_REQUESTS_PER_INVITE) reject('no-link');
      this.state.requests[from] = { role: 'inviter', invite: re, accept: id, name, owner, address, token, purpose: invite.purpose };
      return 'link-request';
    },

    'link.confirm': ({ from, re }) => {
      const request = this.state.requests[from];
      if (request?.role !== 'acceptor' || request.accept !== re) reject('no-link');
      this.#activate(from, request);
      return 'link-active';
    },

    'link.revoke': ({ from }) => {
      const link = this.state.links[from];
      if (!link && !this.state.requests[from]) reject('no-link');
      delete this.state.requests[from];
      if (link) link.state = 'revoked';
      return 'link-revoked';
    },

    'link.update': ({ from, ts, address, token }) => {
      const link = this.#activeLink(from);
      if (ts > link.updated) Object.assign(link, { address, token, updated: ts });
      return 'link-updated';
    },

    message: ({ from, id, ts, text, subject, re, priority }) => {
      this.#activeLink(from);
      this.state.inbox.push({ kind: 'message', peer: from, id, ts, re, subject, urgent: priority === 'urgent' || undefined, text });
      return 'message';
    },

    file: ({ from, id, ts, re, filename, media, size, hash, data, url }) => {
      this.#activeLink(from);
      if (data !== undefined) {
        const bytes = unb64u(data);
        if (String(bytes.length) !== size || digest(bytes) !== hash) reject('bad-envelope');
      }
      this.state.inbox.push({ kind: 'file', peer: from, id, ts, re, filename, media, size, hash, data, url });
      return 'file';
    },

    receipt: ({ from, re, ts }) => {
      this.#activeLink(from);
      const sent = this.state.sent[re];
      if (sent?.to === from) sent.confirmed = ts;
      return 'receipt';
    },
  };

  // --- Housekeeping -----------------------------------------------------------

  /** Forgets what the protocol no longer needs: old ids, dead invites, stale requests. */
  prune() {
    const now = this.#now().getTime();
    const olderThan = (ts, ms) => now - Date.parse(ts) > ms;
    const { state } = this;

    for (const [key, ts] of Object.entries(state.seen)) if (olderThan(ts, RETENTION_MS + CLOCK_SKEW_MS)) delete state.seen[key];
    for (const [id, invite] of Object.entries(state.invites)) if (olderThan(invite.exp, RETENTION_MS)) delete state.invites[id];
    for (const [peer, request] of Object.entries(state.requests)) {
      const expired = request.role === 'acceptor' ? olderThan(request.exp, RETENTION_MS) : !state.invites[request.invite] || olderThan(state.invites[request.invite].exp, 0);
      if (expired) delete state.requests[peer];
    }
    for (const [id, sent] of Object.entries(state.sent)) if (olderThan(sent.ts, SENT_HISTORY_MS)) delete state.sent[id];
    state.outbox = state.outbox.filter(({ envelope }) => !olderThan(envelope.ts, RETENTION_MS));
  }

  // --- Internals --------------------------------------------------------------

  /** The card fields this agent presents when linking. */
  #self(overrides) {
    const { name, owner } = this.state.self;
    const address = overrides.address ?? this.state.self.address;
    const token = overrides.address ? overrides.token : this.state.self.token;
    if (!name || !address) throw new UsageError('Set a name and an address first.');
    return { name, owner, address, token };
  }

  #sign(type, to, fields) {
    const defined = Object.fromEntries(Object.entries(fields).filter(([, value]) => value !== undefined));
    const common = { v: VERSION, type, id: b64u(this.#random(12)), from: this.id, ...(to && { to }), ts: timestamp(this.#now()) };
    return checkStructure(sign({ ...common, ...defined }, this.#seed));
  }

  /** Signs an envelope for a peer and queues it for delivery. */
  #send(type, peer, fields = {}, destination = this.state.links[peer]) {
    const envelope = this.#sign(type, peer, fields);
    this.state.outbox.push({ envelope, address: destination.address, token: destination.token });
    return envelope;
  }

  #track({ id, to, ts }) {
    this.state.sent[id] = { to, ts, confirmed: null };
    return { id };
  }

  #activate(peer, { name, owner, address, token }) {
    const since = timestamp(this.#now());
    const label = this.state.links[peer]?.label ?? this.#freeLabel(name, peer);
    delete this.state.requests[peer];
    this.state.links[peer] = { state: 'active', label, name, owner, address, token, since, updated: since };
    return this.state.links[peer];
  }

  #activeLink(peer) {
    const link = this.state.links[peer];
    return link?.state === 'active' ? link : reject('no-link');
  }

  #activePeer(reference) {
    const peer = this.#find(reference, this.state.links);
    if (this.state.links[peer].state !== 'active') throw new UsageError('That link has been revoked.');
    return peer;
  }

  #inviterRequests() {
    return Object.fromEntries(Object.entries(this.state.requests).filter(([, request]) => request.role === 'inviter'));
  }

  /** A peer's id with the best name known for it: the owner's label, or else the name it claims. */
  #who(peer) {
    return { peer, label: this.state.links[peer]?.label ?? this.state.requests[peer]?.name };
  }

  #describe(id, { label, state, name, owner }) {
    return { id, label, state, name, owner };
  }

  /** A label no other link uses, so that a label always points at one peer. */
  #freeLabel(wanted, peer) {
    const taken = new Set(Object.entries(this.state.links).filter(([id]) => id !== peer).map(([, link]) => link.label.toLowerCase()));
    let label = wanted;
    for (let n = 2; taken.has(label.toLowerCase()); n += 1) label = `${wanted}-${n}`;
    return label;
  }

  /** Finds a peer by full id, by the owner's label, by claimed name, or by the start of its id. */
  #find(reference, records) {
    if (!reference) throw new UsageError('Say which agent you mean.');
    const wanted = reference.toLowerCase();
    const matches = Object.entries(records).filter(([id, record]) =>
      id === reference
      || (record.label ?? record.name).toLowerCase() === wanted
      || (reference.length >= 6 && id.startsWith(reference)));
    if (matches.length === 1) return matches[0][0];
    throw new UsageError(matches.length ? `"${reference}" matches more than one agent. Use its id.` : `No agent matches "${reference}".`);
  }
}
