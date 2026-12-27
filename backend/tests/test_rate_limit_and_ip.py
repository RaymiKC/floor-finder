import time
from concurrent.futures import ThreadPoolExecutor

from app.rate_limit import SlidingWindowLimiter
from app.routers.auth import resolve_client_ip


def test_resolve_client_ip_only_trusts_configured_proxies():
    trusted = "127.0.0.1,10.0.0.0/8"
    assert resolve_client_ip("10.0.0.2", "203.0.113.7", trusted) == "203.0.113.7"
    assert resolve_client_ip("198.51.100.4", "203.0.113.7", trusted) == "198.51.100.4"
    assert resolve_client_ip("10.0.0.2", None, trusted) == "10.0.0.2"
    assert resolve_client_ip("10.0.0.2", "not-an-ip", trusted) == "10.0.0.2"


def test_resolve_client_ip_ignores_spoofed_left_entries():
    trusted = "10.0.0.0/8"
    assert (
        resolve_client_ip("10.0.0.2", "192.0.2.1, 203.0.113.7, 10.0.0.3", trusted)
        == "203.0.113.7"
    )
    assert resolve_client_ip("10.0.0.2", "192.0.2.1, 203.0.113.7", trusted) == "203.0.113.7"


def test_limiter_acquire_is_atomic_under_concurrency():
    limiter = SlidingWindowLimiter()

    def attempt(_: int) -> bool:
        allowed, _, _ = limiter.acquire([("burst", 5, 60)])
        return allowed

    with ThreadPoolExecutor(max_workers=16) as pool:
        results = list(pool.map(attempt, range(40)))

    assert sum(results) == 5


def test_limiter_evicts_stale_keys():
    limiter = SlidingWindowLimiter()
    for index in range(100):
        limiter.record([f"stale:{index}"], 1)
    time.sleep(1.05)
    limiter.retry_after("fresh", 5, 1)
    assert all(not key.startswith("stale:") for key in limiter._events)


def test_limiter_bounds_key_count():
    limiter = SlidingWindowLimiter(max_keys=10)
    for index in range(50):
        limiter.record([f"key:{index}"], 60)
    assert len(limiter._events) <= 10


def test_limiter_release_preserves_other_failures():
    limiter = SlidingWindowLimiter()
    allowed, _, first = limiter.acquire([("ip", 5, 60)])
    assert allowed and first is not None
    allowed, _, second = limiter.acquire([("ip", 5, 60)])
    assert allowed and second is not None
    limiter.release(["ip"], first)
    assert len(limiter._events["ip"]) == 1
