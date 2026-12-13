"""Outbound connections to model providers: try IPv4 first, then whatever the system would use.

On a network where IPv6 is advertised but does not work, each IPv6 address hangs for about 20 s before
IPv4 is tried, and httpx does not race the two. That delay was paid on every new connection.
"""
from __future__ import annotations

from urllib.request import getproxies

import httpx

# httpx drops idle connections after 5 s; people take longer than that between questions.
LIMITS = httpx.Limits(max_connections=20, max_keepalive_connections=10, keepalive_expiry=60)


class IPv4First(httpx.BaseTransport):
    def __init__(self, ipv4: httpx.BaseTransport | None = None, fallback: httpx.BaseTransport | None = None):
        self._ipv4 = ipv4 or httpx.HTTPTransport(local_address="0.0.0.0", limits=LIMITS)
        self._fallback = fallback or httpx.HTTPTransport(limits=LIMITS)

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        try:
            return self._ipv4.handle_request(request)
        except (httpx.ConnectError, httpx.ConnectTimeout):   # nothing was sent, so sending again is safe
            return self._fallback.handle_request(request)

    def close(self) -> None:
        self._ipv4.close()
        self._fallback.close()


def provider_transport() -> httpx.BaseTransport | None:
    """None keeps httpx's defaults, which is needed for a configured proxy to be used."""
    return None if getproxies() else IPv4First()
