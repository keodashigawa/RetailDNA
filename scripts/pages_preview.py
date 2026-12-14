# Local static server that behaves like GitHub Pages for the demo build.
# usage: python3 scripts/pages_preview.py <root>   (serves <root>/RetailDNA/ on http://127.0.0.1:4180)
# Mimics GitHub Pages: static files under /RetailDNA/, missing paths -> /RetailDNA/404.html with HTTP 404
import http.server, os, sys
ROOT = sys.argv[1]
class H(http.server.SimpleHTTPRequestHandler):
    def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
    def send_error(s, code, message=None, explain=None):
        if code == 404:
            body = open(os.path.join(ROOT, "RetailDNA", "404.html"), "rb").read()
            s.send_response(404); s.send_header("Content-Type", "text/html; charset=utf-8"); s.send_header("Content-Length", str(len(body))); s.end_headers(); s.wfile.write(body)
        else: super().send_error(code, message, explain)
    def log_message(s, *a): pass
http.server.ThreadingHTTPServer(("127.0.0.1", 4180), H).serve_forever()
