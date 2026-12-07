"""Loopback-only Valhalla protocol fixture. Not a real road-routing provider."""
import json
import math
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if 'test' not in os.environ.get('TEST_DATABASE_URL', '').rsplit('/', 1)[-1].split('?', 1)[0].lower():
    raise SystemExit('An isolated TEST_DATABASE_URL is required')

class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path != '/route':
            self.send_error(404); return
        request = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        points = request['locations']; km = 0
        for a, b in zip(points, points[1:]):
            lat1, lat2 = math.radians(a['lat']), math.radians(b['lat'])
            dlat = lat2 - lat1; dlng = math.radians(b['lon'] - a['lon'])
            km += 6371 * 2 * math.asin(math.sqrt(math.sin(dlat / 2)**2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlng / 2)**2)) * 1.25
        # Deterministic geometry and timing exercise server signing and validation.
        result = {'trip': {'summary': {'length': round(km, 3), 'time': km / 50 * 3600}, 'legs': [
            {'shape': {'type': 'LineString', 'coordinates': [[p['lon'], p['lat']] for p in points]}}]}}
        body = json.dumps(result).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(body))); self.end_headers(); self.wfile.write(body)

ThreadingHTTPServer(('127.0.0.1', int(os.environ.get('TAMP_E2E_ROUTING_PORT', '5518'))), Handler).serve_forever()
