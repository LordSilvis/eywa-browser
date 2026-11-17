"""only eywa.lol may use this search server.

every request needs the header  X-Eywa-Key: <EYWA_SEARCH_KEY>  (the same secret is set on vercel).
without it the answer is 403, so nobody else can burn through the engines' patience with our server.
/healthz is open, so the host can see the server is alive.
"""
import hmac
import os

from searx.webapp import app as searx_app

KEY = os.environ.get("EYWA_SEARCH_KEY", "").encode()


def app(environ, start_response):
    if environ.get("PATH_INFO") == "/healthz":
        start_response("200 OK", [("Content-Type", "text/plain")])
        return [b"ok"]
    given = environ.get("HTTP_X_EYWA_KEY", "").encode()
    if not KEY or not hmac.compare_digest(given, KEY):
        start_response("403 Forbidden", [("Content-Type", "text/plain")])
        return [b"forbidden"]
    return searx_app(environ, start_response)
