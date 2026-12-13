/**
 * SERVER — Entry point
 *
 * 1. Redis se connect karo
 * 2. Config load karo
 * 3. Factory banao
 * 4. Filter register karo
 * 5. Routes define karo
 * 6. Server start karo
 */
require("dotenv").config();
// console.log(process.env.RATE_LIMIT_STRATEGY, "strategy loaded from .env");
const express = require("express");
const Redis = require("ioredis");

const RateLimiterFactory = require("./RateLimiterFactory");
const createRateLimitFilter = require("./RateLimitFilter");

// ─── CONFIG ────────────────────────────────────────────────
// .env se ya hardcoded — production mein environment variables use karo
const CONFIG = {
  strategy: process.env.RATE_LIMIT_STRATEGY || "token-bucket",

  // Token Bucket config
  capacity: parseInt(process.env.CAPACITY || "10"),
  refillRate: parseFloat(process.env.REFILL_RATE || "1"),

  // Sliding Window config
  limit: parseInt(process.env.LIMIT || "10"),
  windowSeconds: parseInt(process.env.WINDOW_SECONDS || "60"),

  // Leaky Bucket config
  leakRate: parseFloat(process.env.LEAK_RATE || "1"),
};

const PORT = process.env.PORT || 3000;
const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379"; // Redis connection string

// ─── REDIS CONNECTION ───────────────────────────────────────
const redis = new Redis(REDIS_URL, {
  retryStrategy(times) {
    const delay = Math.min(times * 50, 2000);
    console.log(`[Redis] Reconnecting... attempt ${times}`);
    return delay;
  },
});

redis.on("connect", () => console.log("[Redis] Connected ✅"));
redis.on("error", (err) => console.error("[Redis] Error:", err.message));

// ─── APP SETUP ─────────────────────────────────────────────
const app = express();
app.use(express.json());

// Factory banao — Strategy Pattern
const factory = new RateLimiterFactory(redis, CONFIG);

// Rate limit filter — sab routes pe apply hoga
const rateLimitFilter = createRateLimitFilter(factory);
app.use("/api", rateLimitFilter);

// ─── ROUTES ────────────────────────────────────────────────

// Main endpoint — yeh rate limited hai
app.get("/api/ping", (req, res) => {
  res.json({
    message: "pong",
    userId: req.headers["x-user-id"],
    strategy: factory.activeStrategy,
    timestamp: new Date().toISOString(),
  });
});

// Health check — rate limited nahi hai
app.get("/health", async (req, res) => {
  try {
    await redis.ping();
    res.json({
      status: "UP", //means server is running and healthy
      redis: "connected",
      strategy: factory.activeStrategy,
      uptimeSeconds: Math.floor(process.uptime()),
      config: CONFIG,
    });
  } catch {
    res.status(503).json({ status: "DOWN", redis: "disconnected" });
  }
});

// ─── START ─────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`
 Server:   http://localhost:${PORT}  
 Strategy: ${CONFIG.strategy.padEnd(22)}
 Capacity: ${String(CONFIG.capacity).padEnd(22)} 
  `);
  //padEnd is used to make the output look nice in the console
});

module.exports = app;
