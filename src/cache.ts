// Per-server in-memory cache. Only successful, unambiguous records are eligible.
type Entry<T> = { value: T; expiresAt: number; expiry: NodeJS.Timeout };

const TTL_MS = 60_000;
const MAX_RECORDS = 64;

export class RecentMatches<T extends { status: string }> {
  readonly #records = new Map<string, Entry<T>>();
  readonly #pending = new Map<string, Promise<T>>();

  constructor(private readonly now: () => number = () => performance.now()) {}

  #forget(key: string) {
    const entry = this.#records.get(key);
    if (entry) clearTimeout(entry.expiry);
    this.#records.delete(key);
  }

  async get(key: string, read: () => Promise<T>): Promise<T> {
    const now = this.now();
    for (const [id, record] of this.#records) {
      if (record.expiresAt <= now) this.#forget(id);
    }
    const found = this.#records.get(key);
    if (found) return structuredClone(found.value);

    const active = this.#pending.get(key);
    if (active) return structuredClone(await active);

    const job = read();
    this.#pending.set(key, job);
    try {
      const value = await job;
      if (value.status === 'match') {
        if (this.#records.size >= MAX_RECORDS) {
          const oldest = this.#records.keys().next();
          if (!oldest.done) this.#forget(oldest.value);
        }
        const expiry = setTimeout(() => this.#forget(key), TTL_MS);
        expiry.unref();
        this.#records.set(key, {
          value: structuredClone(value),
          expiresAt: this.now() + TTL_MS,
          expiry,
        });
      }
      return value;
    } finally {
      this.#pending.delete(key);
    }
  }
}
