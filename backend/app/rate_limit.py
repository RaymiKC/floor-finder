from __future__ import annotations

import math
import threading
import time
from collections import defaultdict


class SlidingWindowLimiter:
    """Small in-process limiter for the demo. Use a shared store in production."""

    def __init__(self, max_keys: int = 50_000) -> None:
        self._events: dict[str, list[float]] = defaultdict(list)
        self._lock = threading.Lock()
        self._max_keys = max_keys
        self._last_sweep = 0.0

    def _prune_locked(self, key: str, now: float, window_seconds: int) -> list[float]:
        cutoff = now - window_seconds
        events = [stamp for stamp in self._events.get(key, []) if stamp > cutoff]
        if events:
            self._events[key] = events
        elif key in self._events:
            del self._events[key]
        return events

    def _sweep_locked(self, now: float, window_seconds: int) -> None:
        cutoff = now - window_seconds
        for key in list(self._events):
            events = [stamp for stamp in self._events[key] if stamp > cutoff]
            if events:
                self._events[key] = events
            else:
                del self._events[key]
        self._last_sweep = now

    def _maybe_sweep_locked(self, now: float, window_seconds: int) -> None:
        interval = max(1, min(window_seconds, 60))
        if self._last_sweep == 0.0 or now - self._last_sweep >= interval:
            self._sweep_locked(now, window_seconds)

    def _ensure_capacity_locked(self, key: str) -> None:
        if key in self._events:
            return
        while len(self._events) >= self._max_keys:
            oldest = next(iter(self._events))
            if oldest == key:
                break
            del self._events[oldest]

    def acquire(self, checks: list[tuple[str, int, int]]) -> tuple[bool, int, float | None]:
        """Atomically check and record one attempt against all ``(key, limit, window)`` checks.

        Returns ``(allowed, retry_after, stamp)``. On success pass ``stamp`` to
        :meth:`release` to drop the attempt (for example when a login succeeds).
        """
        now = time.monotonic()
        window = max((item[2] for item in checks), default=60)
        with self._lock:
            self._maybe_sweep_locked(now, window)
            retry_after = 0
            for key, limit, window_seconds in checks:
                events = self._prune_locked(key, now, window_seconds)
                if len(events) >= limit:
                    retry_after = max(
                        retry_after,
                        max(1, math.ceil(events[0] + window_seconds - now)),
                    )
            if retry_after:
                return False, retry_after, None
            for key, _, window_seconds in checks:
                self._ensure_capacity_locked(key)
                events = self._prune_locked(key, now, window_seconds)
                events.append(now)
                self._events[key] = events
            return True, 0, now

    def release(self, keys: list[str], stamp: float) -> None:
        """Remove a previously acquired attempt from the given keys."""
        with self._lock:
            for key in keys:
                events = self._events.get(key)
                if not events:
                    continue
                try:
                    events.remove(stamp)
                except ValueError:
                    continue
                if events:
                    self._events[key] = events
                else:
                    self._events.pop(key, None)

    def retry_after(self, key: str, limit: int, window_seconds: int) -> int:
        """Return seconds until another attempt is allowed, or 0 when allowed."""
        now = time.monotonic()
        with self._lock:
            self._maybe_sweep_locked(now, window_seconds)
            events = self._prune_locked(key, now, window_seconds)
            if len(events) < limit:
                return 0
            return max(1, math.ceil(events[0] + window_seconds - now))

    def record(self, keys: list[str], window_seconds: int) -> None:
        now = time.monotonic()
        with self._lock:
            self._maybe_sweep_locked(now, window_seconds)
            for key in keys:
                self._ensure_capacity_locked(key)
                events = self._prune_locked(key, now, window_seconds)
                events.append(now)
                self._events[key] = events

    def clear(self, keys: list[str]) -> None:
        with self._lock:
            for key in keys:
                self._events.pop(key, None)

    def clear_all(self) -> None:
        with self._lock:
            self._events.clear()
            self._last_sweep = 0.0


login_limiter = SlidingWindowLimiter()
register_limiter = SlidingWindowLimiter()
forgot_limiter = SlidingWindowLimiter()
reset_limiter = SlidingWindowLimiter()
