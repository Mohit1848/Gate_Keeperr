/**
 * TOKEN BUCKET ALGORITHM
 *
 * Analogy: Ek bucket hai jisme tokens hain (jaise paani).
 * - Har request ek token consume karti hai
 * - Bucket continuously refill hoti rehti hai (ek fixed rate pe)
 * - Agar bucket full hai toh burst allow hota hai
 *
 * Use case: APIs jahan kabhi kabhi burst traffic OK hai
 * Example: Social media "like" button — user ek saath 10 clicks kar sakta hai
 */

const RateLimiterStrategy = require("./RateLimiterStrategy");

// Lua script — Redis pe atomically run hoga
// Race condition impossible kyunki read+check+write ek hi step mein hota hai
const TOKEN_BUCKET_SCRIPT = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill_rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])

-- Redis se current state nikalo
local bucket = redis.call('HMGET', key, 'tokens', 'last_refill')
local tokens = tonumber(bucket[1])
local last_refill = tonumber(bucket[2])

-- Pehli baar aaya toh initialize karo
if tokens == nil then
  tokens = capacity
  last_refill = now
end

-- Kitna time gaya hai? Utne tokens refill karo
local elapsed = now - last_refill
local refill_amount = elapsed * refill_rate
tokens = math.min(capacity, tokens + refill_amount)
last_refill = now

-- Token available hai?
local allowed = 0
local remaining = math.floor(tokens)

if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
  remaining = math.floor(tokens)
end

-- Updated state save karo
redis.call('HMSET', key, 'tokens', tokens, 'last_refill', last_refill)
redis.call('EXPIRE', key, 3600)

return {allowed, remaining}
`;

class TokenBucketLimiter extends RateLimiterStrategy {
  constructor(redisClient, config) {
    super(redisClient, config);
    // Lua script ko Redis mein load karo (ek baar)
    this.scriptSha = null;
  }

  async loadScript() {
    if (!this.scriptSha) {
      this.scriptSha = await this.redis.script("LOAD", TOKEN_BUCKET_SCRIPT);
    }
  }

  async isAllowed(userId) {
    await this.loadScript();

    const key = `rate:token_bucket:${userId}`;
    console.log(
      `[TokenBucketLimiter] Checking rate limit for user: ${userId}, key: ${key}`,
    );
    const capacity = this.config.capacity; // max tokens
    console.log(
      `[TokenBucketLimiter] Capacity: ${capacity}, Refill Rate: ${this.config.refillRate}`,
    );
    const refillRate = this.config.refillRate; // tokens per second
    const now = Date.now() / 1000; // seconds mein

    const result = await this.redis.evalsha(
      this.scriptSha,
      1, // number of keys
      key, // KEYS[1]
      capacity, // ARGV[1]
      refillRate, // ARGV[2]
      now, // ARGV[3]
    );

    console.log(
      `[TokenBucketLimiter] Result for user: ${userId}, allowed: ${result[0] === 1}, remaining: ${result[1]}`,
    );

    return {
      allowed: result[0] === 1,
      remaining: result[1],
    };
  }
}

module.exports = TokenBucketLimiter;
