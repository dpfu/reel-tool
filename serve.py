"""Loopback-only static server. No inference, uploads or write endpoints."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import sys

class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Content-Security-Policy', "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self'; media-src 'self' blob:; img-src 'self' data:; style-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'")
        super().end_headers()

root = Path(__file__).parent / 'demo'
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8791
server = ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=str(root)))
print(f'Reeltool: http://127.0.0.1:{port}/', flush=True)
server.serve_forever()
