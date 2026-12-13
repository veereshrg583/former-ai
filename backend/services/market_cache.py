"""Thread-safe TTL cache and in-flight request deduplication for government mandi feeds."""

from __future__ import annotations

import threading
import time
from typing import Any, Callable


class MarketCache:
    def __init__(self, fresh_ttl_sec: float = 900.0, stale_ttl_sec: float = 86400.0) -> None:
        self.fresh_ttl_sec = fresh_ttl_sec
        self.stale_ttl_sec = stale_ttl_sec
        self._lock = threading.Lock()
        self._entries: dict[str, tuple[float, str, Any]] = {}
        self._in_flight: dict[str, threading.Event] = {}

    def get_or_fetch(
        self,
        key: str,
        fetcher: Callable[[], tuple[str, Any]],
        force_refresh: bool = False,
    ) -> tuple[Any, str, bool]:
        """Return (data, fetched_at_iso, is_cached_fallback).
        Deduplicates concurrent upstream requests for the same key."""
        while True:
            is_owner = False
            with self._lock:
                entry = self._entries.get(key)
                now = time.monotonic()
                if entry and not force_refresh and (now - entry[0]) < self.fresh_ttl_sec:
                    return entry[2], entry[1], False

                ev = self._in_flight.get(key)
                if ev is None:
                    ev = threading.Event()
                    self._in_flight[key] = ev
                    is_owner = True

            if not is_owner:
                ev.wait(timeout=35.0)
                force_refresh = False
                continue

            try:
                fetched_at, payload = fetcher()
                with self._lock:
                    self._entries[key] = (time.monotonic(), fetched_at, payload)
                return payload, fetched_at, False
            except Exception:
                with self._lock:
                    stale = self._entries.get(key)
                    if stale and (time.monotonic() - stale[0]) <= self.stale_ttl_sec:
                        return stale[2], stale[1], True
                raise
            finally:
                with self._lock:
                    done_ev = self._in_flight.pop(key, None)
                    if done_ev:
                        done_ev.set()

    def get_stale_if_available(self, key: str) -> tuple[Any, str] | None:
        with self._lock:
            entry = self._entries.get(key)
            if entry and (time.monotonic() - entry[0]) <= self.stale_ttl_sec:
                return entry[2], entry[1]
            return None
