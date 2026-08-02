/**
 * SLIDING WINDOW ALGORITHM
 *
 * Analogy: Last 60 seconds ki EXACT requests count karo
 * - Har request ka timestamp store hota hai Redis mein
 * - Jab bhi request aaye — purani timestamps delete karo, baaki count karo
 *
 * Sabse accurate algorithm hai — par memory zyada use karta hai
 * Use case: Payment APIs, critical endpoints
 */

const RateLimiterStrategy = require("./RateLimiterStrategy");

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local window_start = now - window

-- Purane timestamps delete karo (window se bahar wale)
redis.call('ZREMRANGEBYSCORE', key, '-inf', window_start)

-- Abhi kitni requests hain window mein?
local count = redis.call('ZCARD', key)

local allowed = 0
local remaining = 0

if count < limit then
  -- Allow karo — timestamp add karo
  redis.call('ZADD', key, now, now .. '-' .. math.random(100000))
  allowed = 1
  remaining = limit - count - 1
else
  remaining = 0
end

redis.call('EXPIRE', key, window)
return {allowed, remaining}
`;

class SlidingWindowLimiter extends RateLimiterStrategy {
  constructor(redisClient, config) {
    super(redisClient, config);
    this.scriptSha = null;
  }

  async loadScript() {
    if (!this.scriptSha) {
      this.scriptSha = await this.redis.script("LOAD", SLIDING_WINDOW_SCRIPT);
    }
  }

  async isAllowed(userId) {
    await this.loadScript();

    const key = `rate:sliding_window:${userId}`;
    const limit = this.config.limit; // max requests
    const window = this.config.windowSeconds; // window size in seconds
    const now = Date.now() / 1000;

    const result = await this.redis.evalsha(
      this.scriptSha,
      1,
      key,
      limit,
      window,
      now,
    );

    return {
      allowed: result[0] === 1,
      remaining: result[1],
    };
  }
}

module.exports = SlidingWindowLimiter;
