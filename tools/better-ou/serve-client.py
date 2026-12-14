#!/usr/bin/env python3
"""Serves the Better OU client (play.pokemonshowdown.com build folder).

Opening http://HOST/ redirects to the test client connected to the
Better OU server on the same host (port 8000 by default).

Replays: the official replay site (replay.pokemonshowdown.com, next to the
client build) is served at /replays/, with its API (/api/replays/..., /ID.json)
answered from logs/replays.db (see replay_db.py).

Usage: serve-client.py <client build dir> [http port] [server port] [bind address]
"""
import functools
import http.server
import json
import os
import re
import sys
import urllib.parse

from replay_db import ReplayDB

root = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 80
server_port = sys.argv[3] if len(sys.argv) > 3 else '8000'
bind = sys.argv[4] if len(sys.argv) > 4 else '0.0.0.0'
# replays saved by the server (server/rooms.ts uploadReplay), shown at /replays/ID
logs_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'logs')
os.makedirs(os.path.join(logs_dir, 'replays'), exist_ok=True)
replay_db = ReplayDB(logs_dir)
# the official replay site, built next to the client (replay.pokemonshowdown.com)
replay_site = os.path.join(os.path.abspath(root), '..', 'replay.pokemonshowdown.com')


class Handler(http.server.SimpleHTTPRequestHandler):
	def do_GET(self):
		if self.path in ('/', '/index.html'):
			host = (self.headers.get('Host') or 'localhost').split(':')[0]
			self.send_response(302)
			self.send_header('Location', f'/testclient-old.html?~~{host}:{server_port}')
			self.end_headers()
			return
		path, _, query = self.path.partition('?')
		params = {k: v[-1] for k, v in urllib.parse.parse_qs(query).items()}
		if path == '/replays':
			return self.redirect('/replays/' + ('?' + query if query else ''))
		# raw replay data, like replay.pokemonshowdown.com/ID.log (also under /replays/ID.log)
		match = re.fullmatch(r'(?:/replays)?/([a-z0-9]+-[a-z0-9-]+)\.(json|log|inputlog)', path)
		if match:
			replay = replay_db.get(match.group(1), count_view='countview' in params)
			if not replay:
				return self.send_text('Replay not found\n', 'text/plain; charset=utf-8', 404)
			if match.group(2) == 'json':
				return self.send_json(replay)
			text = (replay['log'] if match.group(2) == 'log' else replay['inputlog']) or ''
			return self.send_text(text, 'text/plain; charset=utf-8')
		if path.startswith('/replays/'):
			# the replay site: the page is the same for the search and every replay (the URL says what to show)
			return self.send_file(os.path.join(replay_site, 'betterou.html'), 'text/html; charset=utf-8')
		if path.startswith('/replays-js/') and re.fullmatch(r'/replays-js/[\w.-]+\.js', path):
			return self.send_file(os.path.join(replay_site, 'js', path[12:]), 'application/javascript')
		if path.startswith('/api/replays/'):
			return self.replay_api(path[13:], params)
		if path == '/search.json':
			return self.send_json(self.search(params))
		if path == '/js/replay-embed.js':
			# the replay player loads its scripts and data from this client, not play.pokemonshowdown.com
			return self.send_file(os.path.join(self.directory, 'js', 'replay-embed.js'), 'application/javascript',
				self.local_urls)
		super().do_GET()

	def search(self, params):
		users = params.get('username') or params.get('user') or ''
		user2 = params.get('username2') or params.get('user2')
		if user2:
			users += ',' + user2
		return replay_db.search(users, params.get('format', ''), params.get('page', 1), params.get('sort') == 'rating')

	def replay_api(self, action, params):
		# same answers as the official loginserver (JSON after "]")
		if action == 'recent':
			return self.send_text(']' + json.dumps(replay_db.recent()), 'text/plain; charset=utf-8')
		if action == 'search':
			return self.send_text(']' + json.dumps(self.search(params)), 'text/plain; charset=utf-8')
		if action == 'check-login':
			# no login on this site: private replays are only reachable by their link
			return self.send_text(']', 'text/plain; charset=utf-8')
		if action == 'searchprivate':
			return self.send_text(']' + json.dumps({'actionerror': 'Private replays can only be opened with their link.'}),
				'text/plain; charset=utf-8')
		return self.send_error(404, 'Unknown action')

	def do_POST(self):
		if self.path.split('?')[0] == '/api/replays/edit':
			return self.send_text(']' + json.dumps({'actionerror': 'Replays cannot be edited on this server.'}),
				'text/plain; charset=utf-8')
		self.send_error(405)

	def redirect(self, location):
		self.send_response(302)
		self.send_header('Location', location)
		self.end_headers()

	def send_json(self, data):
		self.send_text(json.dumps(data), 'application/json')

	def send_text(self, text, content_type, status=200):
		data = text.encode('utf-8')
		self.send_response(status)
		self.send_header('Content-Type', content_type)
		# replay data can be read by other sites and tools (like the official replay server)
		self.send_header('Access-Control-Allow-Origin', '*')
		self.send_header('Content-Length', str(len(data)))
		self.end_headers()
		self.wfile.write(data)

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
			self.send_error(404, 'Not found')
			return
		if transform:
			text = transform(text)
		self.send_text(text, content_type)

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
