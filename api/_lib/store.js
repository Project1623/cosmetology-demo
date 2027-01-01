/* Сховище зайнятості слотів і rate-limit для serverless-функцій.
   За замовчуванням — in-memory (живе лише в межах одного інстансу функції).
   Якщо задані змінні Vercel KV / Upstash Redis REST (BOOKING_KV_URL + BOOKING_KV_TOKEN
   або KV_REST_API_URL + KV_REST_API_TOKEN, або UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN),
   використовується спільне сховище з атомарним резервуванням слота через Lua-скрипт.
   Персональні дані у сховищі не зберігаються — лише id, час початку й завершення. */

const MEMORY_KEY = '__cutzyBookingMemory__';
const DEFAULT_TTL_SECONDS = 90 * 24 * 60 * 60;

function getMemory() {
  if (!globalThis[MEMORY_KEY]) {
    globalThis[MEMORY_KEY] = {
      bookings: new Map(), // "site|date" -> Map(id -> { start, end })
      buckets: new Map(), // "key" -> { count, resetAt }
    };
  }
  return globalThis[MEMORY_KEY];
}

function resetMemoryState() {
  const memory = getMemory();
  memory.bookings.clear();
  memory.buckets.clear();
}

function dayKey(site, date) {
  return `booking:${site}:${date}`;
}

function rateKey(key) {
  return `ratelimit:${key}`;
}

function readKvConfig() {
  const env = process.env;
  const pairs = [
    ['BOOKING_KV_URL', 'BOOKING_KV_TOKEN'],
    ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
    ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
  ];
  for (const [urlKey, tokenKey] of pairs) {
    const url = env[urlKey];
    const token = env[tokenKey];
    if (url && token) return { url: String(url).replace(/\/+$/, ''), token: String(token), urlKey, tokenKey };
  }
  return null;
}

function getClientIp(req) {
  const headers = (req && req.headers) || {};
  const forwarded = headers['x-forwarded-for'] || headers['X-Forwarded-For'];
  let ip = '';
  if (Array.isArray(forwarded)) ip = forwarded[0] || '';
  else if (typeof forwarded === 'string') ip = forwarded.split(',')[0];
  if (!ip) ip = headers['x-real-ip'] || headers['X-Real-Ip'] || (req && req.ip) || '';
  ip = String(ip || '').trim().slice(0, 64);
  return ip || 'unknown';
}

function createMemoryStore() {
  const memory = getMemory();

  function dayMap(site, date) {
    const key = dayKey(site, date);
    let map = memory.bookings.get(key);
    if (!map) {
      map = new Map();
      memory.bookings.set(key, map);
    }
    return map;
  }

  return {
    kind: 'memory',
    async getDayBookings(site, date) {
      const map = memory.bookings.get(dayKey(site, date));
      if (!map) return [];
      return Array.from(map.values()).map((b) => ({ start: b.start, end: b.end }));
    },
    async reserve({ site, date, start, end, id }) {
      const map = dayMap(site, date);
      for (const b of map.values()) {
        if (start < b.end && end > b.start) return { ok: false, reason: 'busy' };
      }
      map.set(id, { start, end });
      return { ok: true };
    },
    async release({ site, date, id }) {
      const map = memory.bookings.get(dayKey(site, date));
      if (map) {
        map.delete(id);
        if (!map.size) memory.bookings.delete(dayKey(site, date));
      }
    },
    async rateLimit(key, limit, windowMs, now) {
      const current = typeof now === 'number' ? now : Date.now();
      const bucketKey = `${key}|${windowMs}`;
      let bucket = memory.buckets.get(bucketKey);
      if (!bucket || bucket.resetAt <= current) {
        bucket = { count: 0, resetAt: current + windowMs };
        memory.buckets.set(bucketKey, bucket);
      }
      bucket.count += 1;
      if (bucket.count > limit) {
        return { allowed: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - current) / 1000)) };
      }
      if (memory.buckets.size > 5000) {
        for (const [k, v] of memory.buckets) {
          if (v.resetAt <= current) memory.buckets.delete(k);
        }
      }
      return { allowed: true, remaining: Math.max(0, limit - bucket.count), retryAfter: 0 };
    },
  };
}

const RESERVE_LUA = [
  "local all = redis.call('HGETALL', KEYS[1])",
  'for i=1,#all,2 do',
  "  local ok, v = pcall(cjson.decode, all[i+1])",
  '  if ok and type(v) == "table" then',
  '    local s = tonumber(v.s)',
  '    local e = tonumber(v.e)',
  '    if s and e and tonumber(ARGV[1]) < e and tonumber(ARGV[2]) > s then',
  '      return 0',
  '    end',
  '  end',
  'end',
  "redis.call('HSET', KEYS[1], ARGV[3], ARGV[4])",
  "redis.call('EXPIRE', KEYS[1], tonumber(ARGV[5]))",
  'return 1',
].join('\n');

const RATE_LUA = [
  "local c = redis.call('INCR', KEYS[1])",
  'if c == 1 then redis.call(\'PEXPIRE\', KEYS[1], ARGV[1]) end',
  'return c',
].join('\n');

function createRedisStore(config) {
  async function command(cmd) {
    const res = await fetch(config.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(cmd),
    });
    let data = null;
    try {
      data = await res.json();
    } catch (err) {
      data = null;
    }
    if (!res.ok || !data || data.error) {
      const reason = (data && data.error) || `HTTP ${res.status}`;
      throw new Error(`KV command failed: ${reason}`);
    }
    return data.result;
  }

  function parseHash(result) {
    const items = [];
    if (Array.isArray(result)) {
      for (let i = 0; i + 1 < result.length; i += 2) items.push(result[i + 1]);
    } else if (result && typeof result === 'object') {
      for (const value of Object.values(result)) items.push(value);
    }
    const bookings = [];
    for (const raw of items) {
      try {
        const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
        const start = Number(v && v.s);
        const end = Number(v && v.e);
        if (Number.isFinite(start) && Number.isFinite(end) && end > start) bookings.push({ start, end });
      } catch (err) {
        // Пошкоджений запис не блокує весь день.
      }
    }
    return bookings;
  }

  return {
    kind: 'redis',
    async getDayBookings(site, date) {
      const result = await command(['HGETALL', dayKey(site, date)]);
      return parseHash(result);
    },
    async reserve({ site, date, start, end, id, ttlSeconds }) {
      const result = await command([
        'EVAL',
        RESERVE_LUA,
        '1',
        dayKey(site, date),
        String(start),
        String(end),
        String(id),
        JSON.stringify({ s: start, e: end }),
        String(ttlSeconds || DEFAULT_TTL_SECONDS),
      ]);
      const ok = result === 1 || result === '1' || result === true;
      return ok ? { ok: true } : { ok: false, reason: 'busy' };
    },
    async release({ site, date, id }) {
      await command(['HDEL', dayKey(site, date), String(id)]);
    },
    async rateLimit(key, limit, windowMs) {
      const count = Number(await command(['EVAL', RATE_LUA, '1', rateKey(key), String(windowMs)]));
      if (!Number.isFinite(count)) throw new Error('KV rate limit failed');
      if (count > limit) {
        return { allowed: false, remaining: 0, retryAfter: Math.max(1, Math.ceil(windowMs / 1000)) };
      }
      return { allowed: true, remaining: Math.max(0, limit - count), retryAfter: 0 };
    },
  };
}

function createStore() {
  const kv = readKvConfig();
  return kv ? createRedisStore(kv) : createMemoryStore();
}

module.exports = {
  createStore,
  getClientIp,
  resetMemoryState,
  DEFAULT_TTL_SECONDS,
};
