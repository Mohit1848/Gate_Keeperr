/**
 * RATE LIMIT FILTER — Express Middleware
 *
 * Har request pe pehle yahan aata hai — controller se pehle
 * Controller ko pata bhi nahi chalta ki rate limiting ho rahi hai
 *
 */

function createRateLimitFilter(factory) {
  return async function rateLimitFilter(req, res, next) {
    // X-User-Id header se user identify karo
    const userId = req.headers["x-user-id"];

    // Header missing? Bad Request
    if (!userId) {
      return res.status(400).json({
        error: "Missing X-User-Id header",
        message: "Har request mein X-User-Id header hona chahiye",
      });
    }

    try {
      // Factory se active strategy lo aur check karo
      const strategy = factory.getStrategy();
      const result = await strategy.isAllowed(userId);
      // console.log("RateLimit Result:", result);

      // Rate limit headers add karo (standard practice)
      res.setHeader("X-RateLimit-Remaining", result.remaining);
      res.setHeader("X-RateLimit-Strategy", factory.activeStrategy);

      if (result.allowed) {
        // Allow — aage bhejo
        next();
      } else {
        // Reject — 429 Too Many Requests
        return res.status(429).json({
          error: "Too Many Requests",
          message: "Rate limit exceed ho gaya — thodi der baad try karo",
          remaining: 0,
        });
      }
    } catch (err) {
      console.error("[RateLimitFilter] Error:", err);
      // Redis down? Fail open (allow karo) — production decision
      next();
    }
  };
}

module.exports = createRateLimitFilter;
