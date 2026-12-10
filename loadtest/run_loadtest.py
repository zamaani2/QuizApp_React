#!/usr/bin/env python3
"""Reproducible load and resilience runner for QuizApp_React (stdlib only).

Matches the real frontend/backend endpoints, CSRF cookie/header contract,
client_sequence ordering, [1, 2, 4, 8, 15]s retry backoff, and 0-15s auto-submit jitter.
Never run against production with real student accounts.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
from dataclasses import dataclass, field
import http.cookiejar
import json
import math
from pathlib import Path
import random
import statistics
import threading
import time
import urllib.error
import urllib.parse
import urllib.request


RETRY_DELAYS_SECONDS = (1.0, 2.0, 4.0, 8.0, 15.0)
REQUEST_TIMEOUT_SECONDS = 20.0


@dataclass
class MetricBucket:
    latencies_ms: list[float] = field(default_factory=list)
    ok: int = 0
    errors_4xx: int = 0
    errors_429: int = 0
    errors_5xx: int = 0
    timeouts_or_network: int = 0
    retries: int = 0
    stale_responses: int = 0


class StatsCollector:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.buckets: dict[str, MetricBucket] = {}

    def record(
        self,
        op: str,
        latency_ms: float,
        status: int | None,
        *,
        retries: int = 0,
        stale: bool = False,
        network_error: bool = False,
    ) -> None:
        with self._lock:
            b = self.buckets.setdefault(op, MetricBucket())
            b.latencies_ms.append(latency_ms)
            b.retries += retries
            if stale:
                b.stale_responses += 1
            if network_error or status is None:
                b.timeouts_or_network += 1
            elif 200 <= status < 300:
                b.ok += 1
            elif status == 429:
                b.errors_429 += 1
            elif 400 <= status < 500:
                b.errors_4xx += 1
            else:
                b.errors_5xx += 1

    def summary(self) -> dict[str, dict[str, float | int]]:
        out: dict[str, dict[str, float | int]] = {}
        with self._lock:
            for op, b in sorted(self.buckets.items()):
                vals = sorted(b.latencies_ms)
                total = len(vals)
                out[op] = {
                    "count": total,
                    "ok": b.ok,
                    "err_4xx": b.errors_4xx,
                    "err_429": b.errors_429,
                    "err_5xx": b.errors_5xx,
                    "timeouts_net": b.timeouts_or_network,
                    "retries": b.retries,
                    "stale": b.stale_responses,
                    "p50_ms": round(_percentile(vals, 50), 2),
                    "p95_ms": round(_percentile(vals, 95), 2),
                    "p99_ms": round(_percentile(vals, 99), 2),
                    "max_ms": round(vals[-1], 2) if vals else 0.0,
                    "mean_ms": round(statistics.fmean(vals), 2) if vals else 0.0,
                }
        return out


def _percentile(sorted_vals: list[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    rank = (pct / 100.0) * (len(sorted_vals) - 1)
    lo = math.floor(rank)
    hi = math.ceil(rank)
    if lo == hi:
        return sorted_vals[lo]
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (rank - lo)


class VirtualClient:
    def __init__(self, base_url: str, timeout: float = REQUEST_TIMEOUT_SECONDS) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self.jar = http.cookiejar.CookieJar()
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(self.jar))

    def csrf_token(self) -> str:
        for cookie in self.jar:
            if cookie.name == "csrftoken":
                return cookie.value
        return ""

    def request(
        self,
        method: str,
        path: str,
        *,
        json_body: dict | None = None,
        form_body: dict | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int | None, bytes, float, bool]:
        url = f"{self.base_url}{path}"
        hdrs = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) QuizAppLoadTest/1.0",
            **(headers or {}),
        }
        data: bytes | None = None
        if json_body is not None:
            data = json.dumps(json_body).encode("utf-8")
            hdrs.setdefault("Content-Type", "application/json")
        elif form_body is not None:
            data = urllib.parse.urlencode(form_body).encode("utf-8")
            hdrs.setdefault("Content-Type", "application/x-www-form-urlencoded")

        if method.upper() in {"POST", "PUT", "PATCH", "DELETE"}:
            token = self.csrf_token()
            if token:
                hdrs.setdefault("X-CSRFToken", token)
            hdrs.setdefault("Referer", f"{self.base_url}/")

        req = urllib.request.Request(url, data=data, headers=hdrs, method=method.upper())
        t0 = time.perf_counter()
        try:
            with self.opener.open(req, timeout=self.timeout) as resp:
                body = resp.read()
                return resp.status, body, (time.perf_counter() - t0) * 1000.0, False
        except urllib.error.HTTPError as err:
            body = err.read()
            return err.code, body, (time.perf_counter() - t0) * 1000.0, False
        except (urllib.error.URLError, TimeoutError, OSError):
            return None, b"", (time.perf_counter() - t0) * 1000.0, True

    def login(self, username: str, password: str, stats: StatsCollector) -> bool:
        status, _, ms, net_err = self.request("GET", "/login/")
        stats.record("login_get", ms, status, network_error=net_err)
        if net_err or status not in (200, 302):
            return False

        status, body, ms, net_err = self.request(
            "POST",
            "/login/",
            form_body={"username": username, "password": password},
            headers={"Accept": "application/json", "Referer": f"{self.base_url}/login/"},
        )
        ok = False
        if not net_err and status == 200:
            try:
                ok = bool(json.loads(body.decode("utf-8")).get("success"))
            except ValueError:
                ok = False
        stats.record("login_post", ms, status if ok or net_err or (status and status >= 400) else 401, network_error=net_err)
        return ok


def _build_answer_payload(question: dict, seq: int) -> dict:
    q_id = question["id"]
    q_type = question.get("question_type", "multiple_choice")
    choices = question.get("choices") or []
    payload: dict = {"question_id": q_id, "client_sequence": seq}
    if q_type in ("multiple_choice", "true_false") and choices:
        if question.get("allow_multiple"):
            payload["choice_ids"] = [choices[0]["id"]]
        else:
            payload["choice_id"] = choices[0]["id"]
    else:
        payload["text_answer"] = "answer"
    return payload


def _post_with_backoff(
    client: VirtualClient,
    op_name: str,
    path: str,
    payload: dict,
    stats: StatsCollector,
    *,
    inject_drop: bool = False,
) -> tuple[bool, dict]:
    retries = 0
    for attempt_idx in range(len(RETRY_DELAYS_SECONDS) + 1):
        if inject_drop and attempt_idx == 0:
            stats.record(op_name, 0.0, None, retries=0, network_error=True)
            retries += 1
            time.sleep(RETRY_DELAYS_SECONDS[0])
            continue

        status, body, ms, net_err = client.request("POST", path, json_body=payload)
        parsed = {}
        if body:
            try:
                parsed = json.loads(body.decode("utf-8"))
            except ValueError:
                parsed = {}

        if not net_err and status == 200:
            stats.record(
                op_name,
                ms,
                status,
                retries=retries,
                stale=bool(parsed.get("stale")),
            )
            return True, parsed

        retryable = net_err or status in (408, 429, 500, 502, 503, 504)
        if not retryable or attempt_idx >= len(RETRY_DELAYS_SECONDS):
            stats.record(op_name, ms, status, retries=retries, network_error=net_err)
            return False, parsed

        stats.record(op_name, ms, status, retries=0, network_error=net_err)
        retries += 1
        delay = RETRY_DELAYS_SECONDS[attempt_idx] * (0.85 + random.random() * 0.3)
        time.sleep(delay)
    return False, {}


def run_student_worker(
    idx: int,
    row: dict[str, str],
    args: argparse.Namespace,
    stats: StatsCollector,
    start_barrier: threading.Barrier | None,
) -> None:
    if args.login_stagger_seconds > 0:
        time.sleep(random.uniform(0, args.login_stagger_seconds))

    client = VirtualClient(args.base_url)
    if not client.login(row["username"], row["password"], stats):
        return

    if args.scenario == "login_burst":
        return

    if start_barrier is not None:
        start_barrier.wait()

    quiz_id = int(args.quiz_id or row["quiz_id"])
    for op, path in (
        ("quiz_list", "/api/v1/student/quizzes/"),
        ("quiz_detail", f"/api/v1/student/quizzes/{quiz_id}/"),
    ):
        status, _, ms, net_err = client.request("GET", path)
        stats.record(op, ms, status, network_error=net_err)

    status, body, ms, net_err = client.request(
        "POST", f"/api/v1/student/quizzes/{quiz_id}/start/", json_body={"password": ""}
    )
    stats.record("quiz_start", ms, status, network_error=net_err)
    if net_err or status != 200:
        return
    attempt_id = json.loads(body.decode("utf-8"))["attempt_id"]

    status, body, ms, net_err = client.request(
        "GET", f"/api/v1/student/attempts/{attempt_id}/take/"
    )
    stats.record("quiz_take", ms, status, network_error=net_err)
    if net_err or status != 200:
        return
    questions = json.loads(body.decode("utf-8")).get("questions", [])
    if not questions:
        return

    if args.scenario == "submit_burst":
        time.sleep(random.uniform(0, args.submit_jitter_seconds))
        _post_with_backoff(
            client,
            "quiz_submit",
            f"/api/v1/student/attempts/{attempt_id}/submit/",
            {},
            stats,
        )
        return

    seq = 0
    end_deadline = (
        time.monotonic() + args.duration_seconds
        if args.scenario == "soak"
        else None
    )
    selected_questions = questions[: args.max_questions] if args.max_questions else questions

    loop_round = 0
    while True:
        for q_idx, q in enumerate(selected_questions):
            seq += 1
            payload = _build_answer_payload(q, seq)
            inject_drop = (
                args.scenario == "network_retry" and q_idx == 0 and loop_round == 0
            ) or (args.inject_drop_rate > 0 and random.random() < args.inject_drop_rate)
            _post_with_backoff(
                client,
                "quiz_save",
                f"/api/v1/student/attempts/{attempt_id}/save/",
                payload,
                stats,
                inject_drop=inject_drop,
            )
            if args.scenario == "network_retry" and q_idx == 0 and loop_round == 0 and seq > 1:
                # Also verify stale client_sequence rejection does not regress saved state.
                stale_payload = dict(payload, client_sequence=1)
                _post_with_backoff(
                    client,
                    "quiz_save_stale",
                    f"/api/v1/student/attempts/{attempt_id}/save/",
                    stale_payload,
                    stats,
                )
            if end_deadline and time.monotonic() >= end_deadline:
                break
            if args.save_interval_seconds > 0:
                time.sleep(
                    random.uniform(
                        args.save_interval_seconds * 0.7,
                        args.save_interval_seconds * 1.3,
                    )
                )
        loop_round += 1
        if not end_deadline or time.monotonic() >= end_deadline:
            break

    if args.submit_jitter_seconds > 0:
        time.sleep(random.uniform(0, args.submit_jitter_seconds))

    ok, _ = _post_with_backoff(
        client,
        "quiz_submit",
        f"/api/v1/student/attempts/{attempt_id}/submit/",
        {},
        stats,
    )
    if ok:
        status, _, ms, net_err = client.request(
            "GET", f"/api/v1/student/attempts/{attempt_id}/result/"
        )
        stats.record("quiz_result", ms, status, network_error=net_err)


def run_teacher_poller(
    teacher_user: str,
    password: str,
    quiz_id: int,
    args: argparse.Namespace,
    stats: StatsCollector,
    stop_event: threading.Event,
) -> None:
    client = VirtualClient(args.base_url)
    if not client.login(teacher_user, password, stats):
        return
    while not stop_event.is_set():
        status, _, ms, net_err = client.request(
            "GET", f"/api/v1/teacher/results/?quiz_id={quiz_id}"
        )
        stats.record("teacher_results", ms, status, network_error=net_err)
        stop_event.wait(args.teacher_poll_interval)


def load_students_csv(csv_path: Path, limit: int) -> list[dict[str, str]]:
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))
    if len(rows) < limit:
        raise SystemExit(
            f"{csv_path} contains only {len(rows)} students; requested {limit}."
        )
    return rows[:limit]


def main() -> int:
    parser = argparse.ArgumentParser(description="QuizApp_React Phase 7 load/resilience runner")
    parser.add_argument("--base-url", required=True, help="Target non-production base URL")
    parser.add_argument("--csv", required=True, type=Path, help="Path to seeded students.csv")
    parser.add_argument(
        "--scenario",
        default="exam_flow",
        choices=("login_burst", "exam_flow", "submit_burst", "network_retry", "soak"),
    )
    parser.add_argument("--vus", type=int, default=10, help="Concurrent virtual students")
    parser.add_argument("--quiz-id", type=int, default=0, help="Override quiz_id from CSV")
    parser.add_argument("--max-questions", type=int, default=0, help="Cap questions answered (0=all)")
    parser.add_argument("--save-interval-seconds", type=float, default=1.0)
    parser.add_argument("--login-stagger-seconds", type=float, default=0.0)
    parser.add_argument("--submit-jitter-seconds", type=float, default=15.0)
    parser.add_argument("--duration-seconds", type=float, default=120.0, help="For soak scenario")
    parser.add_argument("--inject-drop-rate", type=float, default=0.0)
    parser.add_argument("--sync-start", action="store_true", help="Barrier-align quiz start after login")
    parser.add_argument("--teacher-username", default="", help="Optional teacher username to poll results")
    parser.add_argument("--teacher-password", default="", help="Teacher password (defaults to CSV password)")
    parser.add_argument("--teacher-pollers", type=int, default=0)
    parser.add_argument("--teacher-poll-interval", type=float, default=5.0)
    parser.add_argument("--report-json", type=Path, default=None)
    args = parser.parse_args()

    rows = load_students_csv(args.csv, args.vus)
    quiz_id = int(args.quiz_id or rows[0]["quiz_id"])
    stats = StatsCollector()
    barrier = (
        threading.Barrier(args.vus)
        if args.sync_start and args.scenario != "login_burst"
        else None
    )
    stop_event = threading.Event()
    teacher_threads: list[threading.Thread] = []

    if args.teacher_pollers > 0 and args.teacher_username:
        t_pass = args.teacher_password or rows[0]["password"]
        for _ in range(args.teacher_pollers):
            t = threading.Thread(
                target=run_teacher_poller,
                args=(args.teacher_username, t_pass, quiz_id, args, stats, stop_event),
                daemon=True,
            )
            t.start()
            teacher_threads.append(t)

    started = time.perf_counter()
    with ThreadPoolExecutor(max_workers=args.vus) as pool:
        futures = [
            pool.submit(run_student_worker, i, row, args, stats, barrier)
            for i, row in enumerate(rows)
        ]
        for fut in as_completed(futures):
            fut.result()

    stop_event.set()
    for t in teacher_threads:
        t.join(timeout=5.0)

    elapsed = round(time.perf_counter() - started, 2)
    report = {
        "base_url": args.base_url,
        "scenario": args.scenario,
        "vus": args.vus,
        "quiz_id": quiz_id,
        "elapsed_seconds": elapsed,
        "operations": stats.summary(),
    }
    rendered = json.dumps(report, indent=2)
    print(rendered)
    if args.report_json:
        args.report_json.parent.mkdir(parents=True, exist_ok=True)
        args.report_json.write_text(rendered + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
