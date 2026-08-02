/**
 * LEAKY BUCKET ALGORITHM
 *
 * Analogy: Bucket mein paani daalo — neeche se ek fixed rate pe leak hota hai
 * - Burst aaya → bucket fill hoti hai
 * - Output hamesha smooth/steady rehta hai
 * - Bucket full ho gayi → request reject
 *
 * Use case: Downstream services ko protect karna — chahe koi burst bheje,
 * downstream ko hamesha steady traffic milti hai
 * Example: Email sending service — burst aaya par emails ek-ek karke jaayein
 */

const RateLimiterStrategy = require("./RateLimiterStrategy");

const LEAKY_BUCKET_SCRIPT = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local leak_rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])

-- Current state nikalo
local bucket = redis.call('HMGET', key, 'water', 'last_leak')
local water = tonumber(bucket[1]) or 0
local last_leak = tonumber(bucket[2]) or now

-- Kitna paani leak hua ab tak?
local elapsed = now - last_leak
local leaked = elapsed * leak_rate
water = math.max(0, water - leaked)
last_leak = now

-- Bucket mein jagah hai?
local allowed = 0
local remaining = 0

if water < capacity then
  water = water + 1
  allowed = 1
  remaining = math.floor(capacity - water)
end

-- Updated state save karo
redis.call('HMSET', key, 'water', water, 'last_leak', last_leak)
redis.call('EXPIRE', key, 3600)

return {allowed, remaining}
`;

class LeakyBucketLimiter extends RateLimiterStrategy {
  constructor(redisClient, config) {
    super(redisClient, config);
    this.scriptSha = null;
  }

  async loadScript() {
    if (!this.scriptSha) {
      this.scriptSha = await this.redis.script("LOAD", LEAKY_BUCKET_SCRIPT);
    }
  }

  async isAllowed(userId) {
    await this.loadScript();

    const key = `rate:leaky_bucket:${userId}`;
    const capacity = this.config.capacity; // bucket size
    const leakRate = this.config.leakRate; // requests per second jo leak hote hain
    const now = Date.now() / 1000;

    const result = await this.redis.evalsha(
      this.scriptSha,
      1,
      key,
      capacity,
      leakRate,
      now,
    );

    return {
      allowed: result[0] === 1,
      remaining: result[1],
    };
  }
}

module.exports = LeakyBucketLimiter;
