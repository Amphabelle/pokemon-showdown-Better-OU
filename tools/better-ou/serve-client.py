#!/usr/bin/env python3
"""Serves the Better OU client (play.pokemonshowdown.com build folder).

Opening http://HOST/ redirects to the test client connected to the
Better OU server on the same host (port 8000 by default).

Usage: serve-client.py <client build dir> [http port] [server port] [bind address]
"""
import functools
import http.server
import os
import re
import sys

root = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 80
server_port = sys.argv[3] if len(sys.argv) > 3 else '8000'
bind = sys.argv[4] if len(sys.argv) > 4 else '0.0.0.0'
# replays saved by the server (server/rooms.ts uploadReplay), shown at /replays/ID
replays_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'logs', 'replays')


class Handler(http.server.SimpleHTTPRequestHandler):
	def do_GET(self):
		if self.path in ('/', '/index.html'):
			host = (self.headers.get('Host') or 'localhost').split(':')[0]
			self.send_response(302)
			self.send_header('Location', f'/testclient-old.html?~~{host}:{server_port}')
			self.end_headers()
			return
		path = self.path.split('?')[0]
		match = re.fullmatch(r'/replays/([a-z0-9-]+?)(?:\.html)?', path)
		if match:
			return self.send_file(os.path.join(replays_dir, match.group(1) + '.html'), 'text/html; charset=utf-8')
		if path == '/js/replay-embed.js':
			# the replay player loads its scripts and data from this client, not play.pokemonshowdown.com
			return self.send_file(os.path.join(self.directory, 'js', 'replay-embed.js'), 'application/javascript',
				self.local_urls)
		super().do_GET()

	def local_urls(self, text):
		# files this client has (data/pokedex-mini.js isn't built: keep the official one)
		def local(match):
			exists = os.path.exists(os.path.join(self.directory, match.group(1)))
			return '/' + match.group(1) if exists else match.group(0)
		text = re.sub(r'https://play\.pokemonshowdown\.com/([\w./-]+)', local, text)
		# run the scripts in order (jQuery first) however fast they load
		return text.replace('scriptEl.src=url;', 'scriptEl.async=false;scriptEl.src=url;')

	def send_file(self, file, content_type, transform=None):
		try:
			with open(file, encoding='utf-8') as f:
				text = f.read()
		except OSError:
			self.send_error(404, 'Replay not found')
			return
		if transform:
			text = transform(text)
		data = text.encode('utf-8')
		self.send_response(200)
		self.send_header('Content-Type', content_type)
		self.send_header('Content-Length', str(len(data)))
		self.end_headers()
		self.wfile.write(data)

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
