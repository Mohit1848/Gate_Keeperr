/**
 * RATE LIMITER FACTORY — Strategy Pattern
 *
 * Config mein jo algorithm likha hai woh return karo
 * Koi if-else nahi — ek Map use karo
 *
 * New algorithm add karna ho? Sirf Map mein add karo — baaki code touch nahi hoga
 * (Open/Closed Principle — OOP ka S.O.L.I.D se C)
 */

const TokenBucketLimiter = require("./strategies/TokenBucketLimiter");
const SlidingWindowLimiter = require("./strategies/SlidingWindowLimiter");
const LeakyBucketLimiter = require("./strategies/LeakyBucketLimiter");

class RateLimiterFactory {
  constructor(redisClient, config) {
    // Saare strategies ek Map mein — naam se dhundho
    this.strategies = new Map([
      ["token-bucket", new TokenBucketLimiter(redisClient, config)],
      ["sliding-window", new SlidingWindowLimiter(redisClient, config)],
      ["leaky-bucket", new LeakyBucketLimiter(redisClient, config)],
    ]);

    this.activeStrategy = config.strategy || "token-bucket";

    // Validate karo — galat naam diya toh turant error
    if (!this.strategies.has(this.activeStrategy)) {
      throw new Error(
        `Unknown strategy: "${this.activeStrategy}". ` +
          `Valid options: ${[...this.strategies.keys()].join(", ")}`,
      );
    }

    console.log(`[RateLimiterFactory] Active strategy: ${this.activeStrategy}`);
  }

  getStrategy() {
    return this.strategies.get(this.activeStrategy);
  }
}

module.exports = RateLimiterFactory;
