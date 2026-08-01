# GateKeeper

A rate limiter built from scratch in Node.js — no off-the-shelf library, no shortcuts. Three classic algorithms (Token Bucket, Sliding Window, Leaky Bucket), each backed by an atomic Redis Lua script, swappable through a single environment variable, and load-tested with k6 so the trade-offs aren't theoretical.

## Why this exists

Every production API has rate limiting somewhere, and almost everyone who's used one has never actually built one. I wanted to understand what's really happening underneath — how you avoid race conditions when two requests from the same user land in the same millisecond, why some algorithms allow bursts and others don't, and what that actually costs in memory and throughput. So instead of pulling in a library, I implemented the algorithms myself in JavaScript, made them interchangeable using the Strategy Pattern, and benchmarked each one with real traffic patterns.

## What it does

Every incoming request carries an `X-User-Id` header. An Express middleware intercepts that request, checks that user's quota against Redis — atomically, so concurrent requests can never both slip through on the last token — and either lets the request continue or returns a `429`. Which algorithm runs underneath is controlled by one environment variable, with zero code changes needed to switch.

```bash
curl -i http://localhost:3000/api/ping -H "X-User-Id: user-1"
# HTTP/1.1 200 OK
# X-RateLimit-Remaining: 9
# X-RateLimit-Strategy: token-bucket
```

---

## System Architecture

```mermaid
flowchart TD
    A[Client / k6 load test] --> B[RateLimitFilter - Express Middleware]
    B --> C[RateLimiterFactory]
    C --> D{Active Strategy}
    D -->|token-bucket| E1[TokenBucketLimiter]
    D -->|sliding-window| E2[SlidingWindowLimiter]
    D -->|leaky-bucket| E3[LeakyBucketLimiter]
    E1 --> F[(Redis + Lua Script)]
    E2 --> F
    E3 --> F
    F -->|allowed| G[Express Route Handler]
    F -->|rejected| H[429 Too Many Requests]
```

The middleware never knows which concrete algorithm is running — it only talks to the `RateLimiterStrategy` base class interface. The factory resolves the active implementation from a config value at startup. Every algorithm does its read-check-write cycle as a single Lua script executed inside Redis, so it is impossible for two concurrent requests to both read "one token left" and both get allowed.

---

## Request Sequence

```mermaid
sequenceDiagram
    participant C as Client
    participant F as RateLimitFilter
    participant Fa as RateLimiterFactory
    participant S as Strategy (e.g. TokenBucket)
    participant R as Redis (Lua script)
    participant H as Route Handler

    C->>F: GET /api/ping (X-User-Id: user-1)
    F->>Fa: getStrategy()
    Fa-->>F: active strategy instance
    F->>S: isAllowed(userId)
    S->>R: EVALSHA script (atomic read + compute + write)
    R-->>S: {allowed, remaining}
    S-->>F: {allowed, remaining}
    alt allowed
        F->>H: next() — forward request
        H-->>C: 200 OK + X-RateLimit-Remaining header
    else rejected
        F-->>C: 429 Too Many Requests
    end
```

---

## Tech Stack

| Layer            | Tech                            | Why                                                         |
| ---------------- | ------------------------------- | ----------------------------------------------------------- |
| Runtime          | Node.js 18                      | JavaScript — same language as my other projects             |
| Framework        | Express.js                      | Minimal, middleware-first — perfect for this use case       |
| Storage          | Redis 7                         | Single shared source of truth across multiple app instances |
| Atomicity        | Redis Lua scripting (`EVALSHA`) | Read-check-write happens as one uninterruptible step        |
| Load Testing     | k6                              | Scriptable, supports steady/burst/ramp traffic patterns     |
| Containerization | Docker + Docker Compose         | One-command setup, no local Redis install needed            |

Everything here is free and open-source — no paid services required to run or demo this project.

---

## Project Structure

```
gatekeeper-node/
├── src/
│   ├── strategies/
│   │   ├── RateLimiterStrategy.js     Abstract base class — all algorithms extend this
│   │   ├── TokenBucketLimiter.js      Allows bursts up to capacity, refills continuously
│   │   ├── SlidingWindowLimiter.js    Most accurate — stores every request timestamp
│   │   └── LeakyBucketLimiter.js      Smooths bursts into a steady outflow
│   ├── RateLimiterFactory.js          Picks the active algorithm from config at startup
│   ├── RateLimitFilter.js             Express middleware — runs before every request
│   └── server.js                      Entry point — wires everything together
├── k6/
│   ├── steady-load.js                 Constant 5 req/sec for 30s — normal traffic
│   ├── burst-load.js                  Flat 50 req/sec for 10s — sudden spike
│   └── ramp-load.js                   Gradual 0 → 50 → 0 over 40s — organic growth
├── Dockerfile                         Slim Node.js image
├── docker-compose.yml                 Spins up Redis and the app together
├── package.json
└── README.md
```

---

## Algorithms

### Token Bucket

**Analogy:** A bucket that holds tokens. Each request consumes one token. The bucket refills at a fixed rate. If the bucket has tokens — allow. If empty — reject.

**Key property:** Burst traffic is allowed up to the bucket capacity. Good for APIs where occasional spikes are acceptable.

```
Capacity = 10 | Refill = 1 token/sec

Request 1-10:  ✅ allowed (tokens consumed)
Request 11:    ❌ 429 — bucket empty
After 1 sec:   ✅ 1 token refilled — next request allowed
```

### Sliding Window

**Analogy:** Count every request in the last N seconds exactly.

**Key property:** Most accurate algorithm. No burst allowed. Uses more memory since every request timestamp is stored.

```
Window = 60s | Limit = 10

Stores timestamps of last 10 requests in a Redis Sorted Set.
On each request — remove expired timestamps, count remaining, allow or reject.
```

### Leaky Bucket

**Analogy:** Water poured into a bucket leaks at a fixed rate from the bottom. Input can burst — output is always smooth.

**Key property:** Downstream services always receive steady traffic regardless of input bursts.

```
Capacity = 10 | Leak rate = 1/sec

Burst of 10 requests → bucket fills up
Output to downstream → always 1 req/sec steady
Request 11 → ❌ 429 — bucket full
```

---

## Getting Started

### Prerequisites

- Node.js 18+
- Docker Desktop
- [k6](https://k6.io/docs/get-started/installation/) (only for load testing)

### Option 1 — Docker (Recommended)

```bash
git clone https://github.com/Ujjwal092/GateKeeper.git
cd RateForge

# Start Redis + App together
docker-compose up --build
```

App runs at `http://localhost:3000`.

### Option 2 — Local

```bash
npm install

# Start Redis only via Docker
docker run -d -p 6379:6379 redis:7-alpine

# Run app
npm start

# Switch algorithm
RATE_LIMIT_STRATEGY=sliding-window npm start
```

---

## Switching Algorithms

Set the environment variable before starting:

```bash
# Token Bucket (default)
RATE_LIMIT_STRATEGY=token-bucket npm start

# Sliding Window
RATE_LIMIT_STRATEGY=sliding-window npm start

# Leaky Bucket
RATE_LIMIT_STRATEGY=leaky-bucket npm start
```

Or edit `docker-compose.yml`:

```yaml
environment:
  - RATE_LIMIT_STRATEGY=sliding-window
```

No code changes needed — `RateLimiterFactory` resolves the correct class from a `Map` at startup.

---

## Verifying It Actually Works

A single successful request is not proof the rate limiter works. Here is how to confirm the logic is correct.

**Health check**

```bash
curl http://localhost:3000/health
# {"status":"UP","redis":"connected","strategy":"token-bucket"}
```

**Exhaust the limit and confirm rejections kick in**

```bash
for i in {1..15}; do
  curl -s -o /dev/null -w "Request $i: %{http_code}\n" \
    http://localhost:3000/api/ping -H "X-User-Id: test-user"
done
# expect: first 10 return 200, rest return 429
```

**Confirm different users are isolated**

```bash
curl -i http://localhost:3000/api/ping -H "X-User-Id: brand-new-user"
# expect: 200 — even if test-user above is exhausted
```

**Confirm atomicity under real concurrency** — this proves the Lua script is working:

```bash
seq 1 30 | xargs -P 30 -I {} curl -s -o /dev/null -w "%{http_code}\n" \
  http://localhost:3000/api/ping -H "X-User-Id: concurrent-test" | sort | uniq -c
# expect: exactly `capacity` count of 200s — never more, even with 30 parallel requests
```

If that last test ever returns more `200`s than the configured capacity, there is a race condition and the atomicity guarantee is broken.

---

## Load Testing

```bash
k6 run k6/steady-load.js    # normal traffic — 5 req/sec for 30s
k6 run k6/burst-load.js     # sudden spike — 50 req/sec for 10s
k6 run k6/ramp-load.js      # gradual growth — 0 → 50 → 0 over 40s
```

Run all three against each algorithm and compare `http_req_failed` (rejection rate) and `http_req_duration` (latency per request) to see the actual trade-offs, not just read about them.

---

## Design Notes

**Why Lua scripts instead of separate Redis calls?**
Every algorithm needs a "read state → compute → write state" sequence. Done as separate `GET`/`SET` calls, two concurrent requests could both read the same "1 token left" state before either writes back — both get allowed, and the limit is silently violated. A Lua script runs the whole sequence as one atomic step on the Redis server, closing that race condition entirely. `EVALSHA` is used instead of `EVAL` for efficiency — the script is loaded once at startup and referenced by its SHA hash on every request.

**Why middleware instead of logic inside each route handler?**
The rate limiter has nothing to do with what `/api/ping` (or any future endpoint) actually does. Putting it in an Express middleware means every route under `/api` is protected automatically, and the route handlers stay completely unaware that rate limiting exists. This is the same principle as a Servlet Filter in Java — cross-cutting concerns belong outside business logic.

**Why a `Map` in RateLimiterFactory instead of if/else?**
The Map is built once at construction time with all three strategy instances. Looking up the active one at request time is `O(1)`. Adding a fourth algorithm later means writing one new class and adding one line to the Map — no existing code changes. This is the Open/Closed Principle from SOLID.

**Why fail-open when Redis is unreachable?**
If the Redis connection drops, requests are allowed through (fail-open) rather than rejected (fail-closed). The rate limiter is a supporting system — its unavailability should not take down the primary service. For financial or security-critical APIs, fail-closed would be the right default instead.

---

## Possible Extensions

- Per-endpoint limits instead of one global limit per user
- Configurable fail-open vs fail-closed behaviour when Redis is unreachable
- A Grafana dashboard on top of exposed metrics
- Distributed rate limiting across multiple data centres using Redis Cluster
- A sliding window counter variant to reduce memory usage vs the full timestamp approach
