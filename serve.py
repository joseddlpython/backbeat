"""Local server for Backbeat. Tells the browser never to keep old copies, so a reload always gets the latest code."""
import functools
import http.server
import pathlib

PORT = 5190


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


handler = functools.partial(Handler, directory=pathlib.Path(__file__).parent)
print(f"Backbeat is running. Open http://localhost:{PORT}  (Ctrl+C to stop)", flush=True)
try:
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler).serve_forever()
except KeyboardInterrupt:
    pass
