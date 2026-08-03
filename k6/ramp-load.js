/**
 * RAMP LOAD TEST
 * Morning rush hour simulate karta hai — traffic slowly badhta hai phir ghatta hai
 */
import http from "k6/http";
import { check, sleep } from "k6";

export const options = {
  stages: [
    { duration: "10s", target: 10 }, // 0 se 10 users
    { duration: "20s", target: 50 }, // 10 se 50 users
    { duration: "10s", target: 0 }, // 50 se 0 users
  ],
};

export default function () {
  const res = http.get("http://localhost:3000/api/ping", {
    headers: { "X-User-Id": `user-${__VU}` }, // har virtual user alag ID
  });

  check(res, {
    "status is 200 or 429": (r) => r.status === 200 || r.status === 429,
  });

  sleep(0.1);
}
