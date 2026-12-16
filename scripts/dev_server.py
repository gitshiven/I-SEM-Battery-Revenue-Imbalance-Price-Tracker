"""Serve the dashboard locally, with /data/ pointing at the local data folder.

    python scripts/dev_server.py            # then open http://localhost:8787
"""

from __future__ import annotations

import http.server
import os
import sys
from functools import partial
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
DATA = ROOT / "data"


class Handler(http.server.SimpleHTTPRequestHandler):
    def translate_path(self, path: str) -> str:
        clean = path.split("?", 1)[0].split("#", 1)[0]
        if clean.startswith("/data/"):
            return str(DATA / clean[len("/data/"):])
        # Match Vercel's cleanUrls, so /dashboard serves dashboard.html.
        rel = clean.strip("/")
        if rel and "." not in rel.rsplit("/", 1)[-1]:
            page = (WEB / f"{rel}.html").resolve()
            if page.is_file() and WEB.resolve() in page.parents:
                return str(page)
        return super().translate_path(path)

    def do_GET(self):
        # Flash runs as a Vercel function. Locally, say so politely; use `npx vercel dev` to try it.
        if self.path.split("?", 1)[0] == "/api/flash":
            body = b'{"error":"local","message":"Flash lives on Vercel. Run npx vercel dev to try it locally."}'
            self.send_response(501)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


def main() -> None:
    port = int(os.environ.get("PORT", sys.argv[1] if len(sys.argv) > 1 else 8787))
    handler = partial(Handler, directory=str(WEB))
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Serving {WEB} on http://localhost:{port} (data from {DATA})")
        httpd.serve_forever()


if __name__ == "__main__":
    main()
