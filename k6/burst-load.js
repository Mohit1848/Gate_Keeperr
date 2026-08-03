/**
 * BURST LOAD TEST
 * Flash sale / viral post simulate karta hai — 50 req/sec for 10 seconds
 * Expected: Pehli kuch requests allow, baaki 429
 */
import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: 50,
  duration: "10s",
};

export default function () {
  const res = http.get("http://localhost:3000/api/ping", {
    headers: { "X-User-Id": "user-burst" },
  });

  check(res, {
    "status is 200 or 429": (r) => r.status === 200 || r.status === 429,
  });
}
