"""Better OU replay database: the official replay site's API, on SQLite.

The Pokémon Showdown server (server/rooms.ts uploadReplay) drops each saved
replay in logs/replays/ID.json; they are moved into logs/replays.db the next
time the replay site is used. The answers mimic the official loginserver API
(/api/replays/search, /api/replays/recent, /ID.json...), so the official
replay site (replay.pokemonshowdown.com, from the client repository) works
unchanged.
"""
import json
import os
import re
import sqlite3
import threading
import time
import html

SCHEMA = """
CREATE TABLE IF NOT EXISTS replays (
	id TEXT PRIMARY KEY,
	format TEXT NOT NULL,
	formatid TEXT NOT NULL,
	players TEXT NOT NULL,
	log TEXT NOT NULL,
	inputlog TEXT,
	uploadtime INTEGER NOT NULL,
	views INTEGER NOT NULL DEFAULT 0,
	rating INTEGER,
	private INTEGER NOT NULL DEFAULT 0,
	password TEXT
);
CREATE INDEX IF NOT EXISTS replays_recent ON replays (private, uploadtime);
CREATE INDEX IF NOT EXISTS replays_format ON replays (private, formatid, uploadtime);
CREATE TABLE IF NOT EXISTS replayplayers (
	playerid TEXT NOT NULL,
	id TEXT NOT NULL,
	PRIMARY KEY (playerid, id)
);
"""

SUMMARY = 'r.uploadtime, r.id, r.format, r.players, r.rating, r.private, r.password'


def to_id(text):
	return re.sub(r'[^a-z0-9]', '', str(text or '').lower())


class ReplayDB:
	def __init__(self, logs_dir):
		self.inbox = os.path.join(logs_dir, 'replays')
		self.path = os.path.join(logs_dir, 'replays.db')
		self.lock = threading.Lock()
		self.inbox_mtime = None
		with self.connect() as db:
			db.executescript(SCHEMA)

	def connect(self):
		db = sqlite3.connect(self.path, timeout=30)
		db.row_factory = sqlite3.Row
		return db

	# ------------------------------------------------------------------
	# new replays from the server

	def ingest(self):
		"""Moves the replays the server saved since last time into the database."""
		try:
			mtime = os.stat(self.inbox).st_mtime_ns
		except OSError:
			return
		with self.lock:
			if mtime == self.inbox_mtime:
				return
			self.inbox_mtime = mtime
			files = sorted(os.listdir(self.inbox))
			if not files:
				return
			with self.connect() as db:
				for name in files:
					file = os.path.join(self.inbox, name)
					try:
						if name.endswith('.json'):
							with open(file, encoding='utf-8') as f:
								replay = json.load(f)
						elif name.endswith('.html'):
							replay = self.parse_old_html(file, name[:-5])
						else:
							continue
						if replay:
							self.add(db, replay)
					except (OSError, ValueError, KeyError) as e:
						print(f'replay {name} skipped: {e}', flush=True)
						continue
					db.commit()
					os.remove(file)

	@staticmethod
	def parse_old_html(file, fullid):
		"""Replay pages written before the database (one HTML file per replay)."""
		with open(file, encoding='utf-8') as f:
			text = f.read()
		log = re.search(r'class="battle-log-data">(.*?)</script>', text, re.S)
		title = re.search(r'<title>(.*?) replay: (.*?) vs\. (.*?)</title>', text)
		if not log or not title:
			return None
		match = re.fullmatch(r'(.+)-([a-z0-9]+)pw', fullid)
		replay_id, password = (match.group(1), match.group(2)) if match else (fullid, None)
		return {
			'id': replay_id, 'password': password, 'private': 1 if password else 0,
			'format': html.unescape(title.group(1)),
			'players': [html.unescape(title.group(2)), html.unescape(title.group(3))],
			'log': log.group(1).replace('\\/', '/'),
			'uploadtime': int(os.path.getmtime(file)),
		}

	@staticmethod
	def add(db, replay):
		players = [str(p) for p in replay['players']]
		old = db.execute('SELECT views FROM replays WHERE id = ?', (replay['id'],)).fetchone()
		db.execute(
			'INSERT OR REPLACE INTO replays (id, format, formatid, players, log, inputlog, uploadtime, views, rating, private, password) '
			'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', (
				replay['id'], replay['format'], to_id(replay['format']), ','.join(players), replay['log'],
				replay.get('inputlog'), int(replay.get('uploadtime') or time.time()), old['views'] if old else 0,
				replay.get('rating') or None, int(replay.get('private') or 0), replay.get('password') or None,
			))
		db.execute('DELETE FROM replayplayers WHERE id = ?', (replay['id'],))
		for player in players:
			db.execute('INSERT OR IGNORE INTO replayplayers (playerid, id) VALUES (?, ?)', (to_id(player.lstrip('!')), replay['id']))

	# ------------------------------------------------------------------
	# API

	@staticmethod
	def summary(row):
		replay = {
			'uploadtime': row['uploadtime'], 'id': row['id'], 'format': row['format'],
			'players': [p.lstrip('!') for p in row['players'].split(',')],
			'rating': row['rating'], 'private': row['private'], 'password': row['password'],
		}
		if replay['private'] == 1 and not replay['password']:
			replay['private'] = 2
		return replay

	def recent(self):
		self.ingest()
		with self.connect() as db:
			rows = db.execute(f'SELECT {SUMMARY} FROM replays r WHERE private = 0 ORDER BY uploadtime DESC LIMIT 50').fetchall()
		return [self.summary(row) for row in rows]

	def search(self, username='', format='', page=1, by_rating=False):
		"""Like the official search: 51 results per page (a 51st one means there is a next page)."""
		self.ingest()
		try:
			page = max(int(page or 1), 1)
		except ValueError:
			page = 1
		if page > 100:
			return []
		users = [to_id(u) for u in str(username or '').split(',') if to_id(u)][:2]
		formatid = to_id(format)
		where, args, joins = ['r.private = 0'], [], ''
		for i, user in enumerate(users):
			joins += f' JOIN replayplayers p{i} ON p{i}.id = r.id AND p{i}.playerid = ?'
			args.append(user)
		if formatid:
			formatids = self.matching_formats(formatid)
			if not formatids:
				return []
			where.append(f'r.formatid IN ({",".join("?" * len(formatids))})')
			args += formatids
		if not users and not formatid:
			return self.recent()
		order = 'r.rating DESC, r.uploadtime DESC' if by_rating else 'r.uploadtime DESC'
		sql = f'SELECT {SUMMARY} FROM replays r{joins} WHERE {" AND ".join(where)} ORDER BY {order} LIMIT 51 OFFSET ?'
		with self.connect() as db:
			rows = db.execute(sql, args + [50 * (page - 1)]).fetchall()
		return [self.summary(row) for row in rows]

	def matching_formats(self, formatid):
		"""The format ids a search means: "bou" or "BOU" finds [Gen 9] BOU (gen9bou), like "ou" finds gen9ou.

		An exact match (with or without the generation) wins; otherwise every format whose id contains it."""
		with self.connect() as db:
			known = [row[0] for row in db.execute('SELECT DISTINCT formatid FROM replays')]
		for candidate in (formatid, 'gen9' + formatid):
			if candidate in known:
				return [candidate]
		return [f for f in known if formatid in f]

	def get(self, fullid, count_view=False):
		"""A replay by its full id (ID, or ID-PASSWORDpw for a private replay); None if not found."""
		self.ingest()
		match = re.fullmatch(r'(.+)-([a-z0-9]+)pw', fullid)
		replay_id, password = (match.group(1), match.group(2)) if match else (fullid, None)
		with self.connect() as db:
			row = db.execute('SELECT * FROM replays WHERE id = ?', (replay_id,)).fetchone()
			if not row and match:
				# an id that happens to end in "pw"
				row = db.execute('SELECT * FROM replays WHERE id = ?', (fullid,)).fetchone()
				password = None
			if not row or row['private'] == 3:
				return None
			if row['password'] and row['password'] != password:
				return None
			if count_view:
				db.execute('UPDATE replays SET views = views + 1 WHERE id = ?', (row['id'],))
		replay = dict(row)
		replay['players'] = [p.lstrip('!') for p in row['players'].split(',')]
		if count_view:
			replay['views'] += 1
		del replay['formatid']
		if replay['private'] == 1 and not replay['password']:
			replay['private'] = 2
		return replay
