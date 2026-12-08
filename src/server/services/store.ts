import type { redis } from '@devvit/web/server';

type SDK = Pick<typeof redis, 'get' | 'hGet' | 'hLen' | 'hScan' | 'watch'>;
export type Write = [key: string, value: string | undefined, field?: string];

export interface Store {
  get(key: string): Promise<string | undefined>;
  field(key: string, field: string): Promise<string | undefined>;
  count(key: string): Promise<number>;
  sweep(key: string): AsyncIterable<[string, string]>;
  atomic<T>(keys: string[], read: () => Promise<[T, Write[]]>): Promise<T>;
}

export function redisStore(redis: SDK): Store {
  return {
    get: (key) => redis.get(key),
    field: (key, field) => redis.hGet(key, field),
    count: (key) => redis.hLen(key),
    async *sweep(key) {
      let cursor = 0;
      do {
        const page = await redis.hScan(key, cursor, undefined, 256);
        cursor = page.cursor;
        for (const { field, value } of page.fieldValues) yield [field, value];
      } while (cursor !== 0);
    },
    async atomic(keys, read) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const tx = await redis.watch(...keys);
        let queued = false;
        let executed = false;
        try {
          const [result, writes] = await read();
          if (!writes.length) return result;
          await tx.multi();
          queued = true;
          for (const [key, value, field] of writes) {
            if (value === undefined) {
              if (field === undefined) await tx.del(key);
              else await tx.hDel(key, [field]);
            } else if (field === undefined) await tx.set(key, value);
            else await tx.hSet(key, { [field]: value });
          }
          const response = await tx.exec();
          executed = true;
          if (response?.length === writes.length) return result;
        } finally {
          if (!executed) await (queued ? tx.discard() : tx.unwatch());
        }
        await new Promise((resolve) => setTimeout(resolve, 10 * (attempt + 1)));
      }
      throw new Error('Village state is busy');
    },
  };
}

export function memoryStore(): Store {
  const values = new Map<string, string>();
  const maps = new Map<string, Map<string, string>>();
  let tail = Promise.resolve();
  return {
    get: async (key) => values.get(key),
    field: async (key, field) => maps.get(key)?.get(field),
    count: async (key) => maps.get(key)?.size ?? 0,
    async *sweep(key) { yield* maps.get(key) ?? []; },
    async atomic(_keys, read) {
      const previous = tail;
      let release!: () => void;
      tail = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      try {
        const [result, writes] = await read();
        for (const [key, value, field] of writes) {
          if (value === undefined) {
            if (field === undefined) {
              values.delete(key);
              maps.delete(key);
            }
            else maps.get(key)?.delete(field);
          } else if (field === undefined) values.set(key, value);
          else {
            const fields = maps.get(key) ?? new Map();
            fields.set(field, value);
            maps.set(key, fields);
          }
        }
        return result;
      } finally {
        release();
      }
    },
  };
}
