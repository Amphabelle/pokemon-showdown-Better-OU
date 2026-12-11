#!/usr/bin/env python3
"""Serves the Better OU client (play.pokemonshowdown.com build folder).

Opening http://HOST/ redirects to the test client connected to the
Better OU server on the same host (port 8000 by default).

Usage: serve-client.py <client build dir> [http port] [server port]
"""
import functools
import http.server
import sys

root = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 80
server_port = sys.argv[3] if len(sys.argv) > 3 else '8000'


class Handler(http.server.SimpleHTTPRequestHandler):
	def do_GET(self):
		if self.path in ('/', '/index.html'):
			host = (self.headers.get('Host') or 'localhost').split(':')[0]
			self.send_response(302)
			self.send_header('Location', f'/testclient-old.html?~~{host}:{server_port}')
			self.end_headers()
			return
		super().do_GET()

	def log_message(self, *args):
		pass


http.server.ThreadingHTTPServer(
	('0.0.0.0', port), functools.partial(Handler, directory=root)
).serve_forever()
