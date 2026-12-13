import httpx
import pytest

from app.services import net
from app.services.net import IPv4First


def transport(result):
    calls = []

    def handler(request):
        calls.append(request.url.host)
        if isinstance(result, Exception):
            raise result
        return httpx.Response(200, text=result)

    return httpx.MockTransport(handler), calls


def get(t):
    with httpx.Client(transport=t) as c:
        return c.get("https://provider.example/models").text


def test_ipv4_is_used_when_it_connects():
    v4, _ = transport("v4")
    other, other_calls = transport("other")
    assert get(IPv4First(v4, other)) == "v4"
    assert other_calls == []


@pytest.mark.parametrize("error", [httpx.ConnectError("no route"), httpx.ConnectTimeout("hung")])
def test_falls_back_when_ipv4_cannot_connect(error):
    v4, _ = transport(error)
    other, _ = transport("other")
    assert get(IPv4First(v4, other)) == "other"


def test_a_request_that_may_have_been_sent_is_not_repeated():
    v4, _ = transport(httpx.ReadTimeout("slow answer"))
    other, other_calls = transport("other")
    with pytest.raises(httpx.ReadTimeout):
        get(IPv4First(v4, other))
    assert other_calls == []


def test_a_configured_proxy_keeps_the_default_transport(monkeypatch):
    monkeypatch.setattr(net, "getproxies", lambda: {"https": "http://proxy.local:3128"})
    assert net.provider_transport() is None
