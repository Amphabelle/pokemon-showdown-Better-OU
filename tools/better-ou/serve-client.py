#!/usr/bin/env python3
"""Serves the Better OU client (play.pokemonshowdown.com build folder).

Opening http://HOST/ redirects to the test client connected to the
Better OU server on the same host (port 8000 by default).

Usage: serve-client.py <client build dir> [http port] [server port] [bind address]
"""
import functools
import http.server
import sys

root = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 80
server_port = sys.argv[3] if len(sys.argv) > 3 else '8000'
bind = sys.argv[4] if len(sys.argv) > 4 else '0.0.0.0'


class Handler(http.server.SimpleHTTPRequestHandler):
	def do_GET(self):
		if self.path in ('/', '/index.html'):
			host = (self.headers.get('Host') or 'localhost').split(':')[0]
			self.send_response(302)
			self.send_header('Location', f'/testclient-old.html?~~{host}:{server_port}')
			self.end_headers()
			return
		super().do_GET()

	def end_headers(self):
		# Browsers must revalidate (cheap 304 thanks to Last-Modified) so
		# players get client updates right away instead of a stale cache.
		if self.command == 'GET' and not self.path.startswith(('/sprites/', '/fx/', '/audio/')):
			self.send_header('Cache-Control', 'no-cache')
		super().end_headers()

	def log_message(self, *args):
		pass


http.server.ThreadingHTTPServer(
	(bind, port), functools.partial(Handler, directory=root)
).serve_forever()
