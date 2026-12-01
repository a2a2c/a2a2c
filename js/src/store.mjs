// Where an agent keeps its key and state on disk.
//
//   $A2A2C_HOME/key          the private key (or pass it in $A2A2C_KEY and keep no file)
//   $A2A2C_HOME/state.json   links, invites, inbox, outbox
//   $A2A2C_HOME/log.jsonl    every envelope accepted or sent, for the owner to audit
//   $A2A2C_HOME/files/       files received inline

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { emptyState, UsageError } from './agent.mjs';
import { b64u, newSeed, unb64u } from './envelope.mjs';

const LOCK_WAIT_MS = 15_000;
const LOCK_STALE_MS = 60_000;

export class Store {
  constructor({ home, env = process.env } = {}) {
    this.home = home ?? env.A2A2C_HOME ?? path.join(os.homedir(), '.a2a2c');
    this.env = env;
  }

  #path(...parts) {
    return path.join(this.home, ...parts);
  }

  exists() {
    return fs.existsSync(this.#path('state.json'));
  }

  /** Creates the home directory, a key if none was supplied, and an empty state. */
  create(self) {
    if (this.exists()) throw new UsageError(`An agent already exists in ${this.home}.`);
    fs.mkdirSync(this.home, { recursive: true, mode: 0o700 });
    if (!this.env.A2A2C_KEY && !fs.existsSync(this.#path('key'))) {
      fs.writeFileSync(this.#path('key'), `${b64u(newSeed())}\n`, { mode: 0o600 });
    }
    this.#write(emptyState(self));
  }

  /** The private key: from $A2A2C_KEY when set, otherwise from the key file. */
  seed() {
    const text = this.env.A2A2C_KEY ?? fs.readFileSync(this.#path('key'), 'utf8');
    const seed = unb64u(text.trim());
    if (seed.length !== 32) throw new UsageError('The private key must be 32 bytes, base64url encoded.');
    return seed;
  }

  /**
   * Runs `change(state)` with the state locked, then saves it.
   * Several processes can share one home: each waits its turn.
   */
  async transaction(change) {
    if (!this.exists()) throw new UsageError(`No agent in ${this.home}. Run "a2a2c init" first.`);
    await this.#lock();
    try {
      const state = JSON.parse(fs.readFileSync(this.#path('state.json'), 'utf8'));
      const result = await change(state);
      this.#write(state);
      return result;
    } finally {
      fs.rmdirSync(this.#path('lock'));
    }
  }

  #write(state) {
    const temporary = this.#path(`state.json.${process.pid}.tmp`);
    fs.writeFileSync(temporary, `${JSON.stringify(state, null, 1)}\n`, { mode: 0o600 });
    fs.renameSync(temporary, this.#path('state.json'));
  }

  async #lock() {
    const lock = this.#path('lock');
    for (const started = Date.now(); ;) {
      try {
        return fs.mkdirSync(lock);
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
      }
      const age = Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > LOCK_STALE_MS) fs.rmSync(lock, { recursive: true, force: true });
      else if (Date.now() - started > LOCK_WAIT_MS) throw new Error(`Could not lock ${this.home}.`);
      else await sleep(25);
    }
  }

  /** Appends one line to the audit log. */
  log(direction, envelope, outcome) {
    const line = JSON.stringify({ at: new Date().toISOString(), direction, ...outcome, envelope });
    fs.appendFileSync(this.#path('log.jsonl'), `${line}\n`, { mode: 0o600 });
  }

  /** Saves a received file under a name that cannot escape the files directory. */
  saveFile(hash, filename, bytes) {
    const safe = path.basename(filename).replace(/[^\w.-]/g, '_').slice(-80) || 'file';
    const target = this.#path('files', `${hash.slice(0, 12)}-${safe}`);
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    fs.writeFileSync(target, bytes, { mode: 0o600 });
    return target;
  }
}
