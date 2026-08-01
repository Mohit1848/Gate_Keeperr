/**
 * RateLimiterStrategy — Interface concept in JavaScript
 *
 * JavaScript mein interface nahi hoti — par hum ek base class bana ke
 * OOP concept implement kar sakte hain.
 *
 * Har algorithm is class ko extend karega aur isAllowed() implement karega.
 */

class RateLimiterStrategy {
  constructor(redisClient, config) {
    if (new.target === RateLimiterStrategy) {
      throw new Error(
        "RateLimiterStrategy is abstract — directly instantiate mat karo",
      );
    }
    this.redis = redisClient;
    this.config = config;
  }

  /**
   * @param {string} userId - X-User-Id header se aata hai
   * @returns {Promise<{allowed: boolean, remaining: number}>}
   */
  async isAllowed(userId) {
    throw new Error("isAllowed() must be implemented by subclass");
  }
}

module.exports = RateLimiterStrategy;
