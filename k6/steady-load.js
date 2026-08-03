/**
 * STEADY LOAD TEST
 * Normal traffic simulate karta hai — 5 req/sec for 30 seconds
 * Expected: Kuch requests allow, kuch 429
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  vus: 5,
  duration: "30s",
};

export default function () {
  const res = http.get("http://localhost:3000/api/ping", {
    headers: { "X-User-Id": "user-123" },
  });

  check(res, {
    "status is 200 or 429": (r) => r.status === 200 || r.status === 429,
    "has rate limit header": (r) =>
      r.headers["X-Ratelimit-Remaining"] !== undefined,
  });

  sleep(0.2);
}
