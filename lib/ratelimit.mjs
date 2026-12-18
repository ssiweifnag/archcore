// In-memory fixed-window rate limiter (per IP + bucket).

const buckets = new Map();

export function rateLimit(ip, bucket, max, windowMs) {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now > entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  entry.count += 1;
  if (entry.count > max) {
    return false;
  }
  return true;
}

// Periodically drop stale entries so the map does not grow unbounded.
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of buckets) {
    if (now > v.resetAt) buckets.delete(k);
  }
}, 60_000).unref();
