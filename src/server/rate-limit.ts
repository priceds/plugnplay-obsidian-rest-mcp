interface Bucket {
  startedAt: number;
  count: number;
}

export class RateLimiter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs = 60_000,
  ) {}

  allow(key: string): boolean {
    const now = Date.now();
    for (const [id, entry] of this.buckets) {
      if (now - entry.startedAt >= this.windowMs) {
        this.buckets.delete(id);
      }
    }
    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { startedAt: now, count: 0 };
      this.buckets.set(key, bucket);
    }

    bucket.count += 1;
    return bucket.count <= this.limit;
  }
}
