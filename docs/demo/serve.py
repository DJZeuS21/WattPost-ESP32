"""Loopback-only documentation host: unmodified UI + synthetic read-only API."""
import argparse
import json
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from telemetry import END, generate, live_sample, settings, validate

ROOT = Path(__file__).resolve().parents[2]
WEB = ROOT / 'esp32_monitor/web'
VERSION = (ROOT / 'esp32_monitor/VERSION').read_text().strip()
ROWS, LIVE = generate()
LIVE.update(firmware_version=VERSION, web_version=VERSION)
validate(ROWS, LIVE)
# Kyiv snapshots at 13:10 and 16:30. Keep only history up to each reading.
CHARGE_ROWS, IDLE_ROWS = ROWS[:-41], ROWS[:-21]
CHARGE = live_sample(CHARGE_ROWS[-1])
IDLE = live_sample(IDLE_ROWS[-1])
# At 16:30 the load has just disconnected. Keep the preceding ten-minute average.
IDLE['current_a'] = 0.0
for sample in (CHARGE, IDLE):
    sample.update(firmware_version=VERSION, web_version=VERSION)
assert CHARGE['current_a'] > 0 > LIVE['current_a']
assert IDLE['soc'] == 98
SNAPSHOTS = {'charge': (CHARGE_ROWS, CHARGE), 'idle': (IDLE_ROWS, IDLE),
             'discharge': (ROWS, LIVE)}
CONTEXT = 'docs-synthetic-2026-10-24-v2'
SETUP = dict(api_version=1, mode='first_setup', setup_state='wifi_required',
             wifi=dict(configured=False, state='disconnected', ssid='', ip='', internet_state='unknown'),
             bms=dict(configured=False, state='disconnected', name='', model=''),
             firmware=dict(version=VERSION, ota_state='valid', rollback_configured=True,
                           validation_pending=False))


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        url = urlsplit(self.path)
        if url.path.startswith('/api/'):
            snapshot = self.headers.get('X-Demo-Snapshot')
            if snapshot not in SNAPSHOTS and snapshot != 'setup':
                snapshot = 'discharge'
            rows, sample = SNAPSHOTS.get(snapshot, (ROWS, LIVE))
            context = CONTEXT + '-' + snapshot
            if url.path == '/api/live':
                payload = sample
            elif url.path == '/api/settings':
                payload = settings()
            elif url.path == '/api/device/status':
                payload = dict(ok=True, data=SETUP if snapshot == 'setup' else dict(history_context=context))
            elif url.path == '/api/history':
                query = parse_qs(url.query)
                limit = max(1, min(144, int(query.get('limit', ['144'])[0])))
                before = int(query.get('before', [str(END+1)])[0])
                after = int(query.get('after', ['0'])[0])
                matches = [r for r in rows if after < r['t'] < before]
                payload = matches[:limit] if 'after' in query else matches[-limit:]
            else:
                self.send_error(404, 'No demo fixture for this API')
                return
            self.respond(json.dumps(payload).encode(), 'application/json', context=context)
            return
        path = '/index.html' if url.path == '/' else url.path
        if path == '/js/transport.js':
            path = '/js/transports/local-transport.js'
        target = (WEB / path.lstrip('/')).resolve()
        if not target.is_relative_to(WEB) or not target.is_file():
            self.send_error(404)
            return
        body = target.read_bytes()
        if target.suffix == '.html':
            body = body.replace(b'__WATTPOST_WEB_VERSION__', VERSION.encode())
        self.respond(body, mimetypes.guess_type(target)[0] or 'application/octet-stream')

    def respond(self, body, mime, context=False):
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'no-store')
        if context:
            self.send_header('X-WattPost-History-Context', context)
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=8765)
    args = parser.parse_args()
    print(f'DEMO ONLY: http://127.0.0.1:{args.port}', flush=True)
    ThreadingHTTPServer(('127.0.0.1', args.port), Handler).serve_forever()
