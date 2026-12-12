/**
 * Better OU: password-protected names for servers running without the
 * official login server (--no-security).
 *
 * Accounts live in config/better-ou-accounts.json (ignored by git, so
 * updates keep it): { userid: { name, salt, hash, created } }.
 * A password is sent by the client as the /trn token "bou:PASSWORD".
 */
import * as crypto from 'crypto';
import { FS } from '../lib';

const ACCOUNTS_FILE = 'config/better-ou-accounts.json';
export const TOKEN_PREFIX = 'bou:';
/** "remember me" key given to the client after a password login */
export const SESSION_PREFIX = 'bous:';
const SESSION_DURATION = 60 * 24 * 60 * 60 * 1000; // 60 days
const MAX_SESSIONS = 20;
export const MIN_PASSWORD_LENGTH = 6;
const KEY_LENGTH = 64;

interface Account {
	name: string;
	salt: string;
	hash: string;
	created: number;
	/** sha256 of session keys -> expiry */
	sessions?: { [hash: string]: number };
}

let accounts: { [userid: string]: Account } | null = null;

function load() {
	if (accounts) return accounts;
	try {
		accounts = JSON.parse(FS(ACCOUNTS_FILE).readIfExistsSync() || '{}');
	} catch (e) {
		Monitor.crashlog(e as Error, 'Better OU accounts');
		// never overwrite a file we could not read
		throw new Chat.ErrorMessage(`Les comptes sont indisponibles pour le moment (${ACCOUNTS_FILE} illisible).`);
	}
	return accounts!;
}

function save() {
	const data = JSON.stringify(load(), null, '\t') + '\n';
	FS(ACCOUNTS_FILE).writeUpdate(() => data);
}

function hashPassword(password: string, salt: string) {
	return new Promise<string>((resolve, reject) => {
		crypto.scrypt(password, salt, KEY_LENGTH, (err, key) => {
			if (err) reject(err);
			else resolve(key.toString('hex'));
		});
	});
}

export function isRegistered(userid: string) {
	return Object.prototype.hasOwnProperty.call(load(), userid);
}

export async function checkPassword(userid: string, password: string) {
	const account = load()[userid];
	if (!account) return false;
	const hash = await hashPassword(password, account.salt);
	const a = Buffer.from(hash, 'hex');
	const b = Buffer.from(account.hash, 'hex');
	return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function setPassword(userid: string, name: string, password: string) {
	const salt = crypto.randomBytes(16).toString('hex');
	const hash = await hashPassword(password, salt);
	const all = load();
	// a new password logs out every remembered session
	all[userid] = { name, salt, hash, created: all[userid]?.created || Date.now() };
	save();
}

function sessionHash(key: string) {
	return crypto.createHash('sha256').update(key).digest('hex');
}

/** Creates a "remember me" key; returns the message to send to the client. */
export function createSession(userid: string) {
	const account = load()[userid];
	if (!account) return '';
	const key = crypto.randomBytes(32).toString('hex');
	const now = Date.now();
	const sessions = Object.entries(account.sessions || {})
		.filter(([, expiry]) => expiry > now)
		.sort((a, b) => b[1] - a[1])
		.slice(0, MAX_SESSIONS - 1);
	sessions.push([sessionHash(key), now + SESSION_DURATION]);
	account.sessions = Object.fromEntries(sessions);
	save();
	return `|queryresponse|betterousession|${JSON.stringify({ userid, key })}`;
}

function checkSession(userid: string, key: string) {
	const expiry = load()[userid]?.sessions?.[sessionHash(key)];
	return !!expiry && expiry > Date.now();
}

export function removeSession(userid: string, key: string) {
	const account = load()[userid];
	const hash = sessionHash(key);
	if (!account?.sessions?.[hash]) return;
	delete account.sessions[hash];
	save();
}

export function removeAccount(userid: string) {
	const all = load();
	if (!all[userid]) return false;
	delete all[userid];
	save();
	return true;
}

export function passwordProblem(password: string) {
	if (password.length < MIN_PASSWORD_LENGTH) {
		return `Le mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères.`;
	}
	if (password.length > 100) return `Le mot de passe est trop long (100 caractères maximum).`;
	if (/[\n\r]/.test(password)) return `Le mot de passe ne peut pas contenir de retour à la ligne.`;
	return null;
}

/**
 * Called by User#validateToken. Returns undefined when this module has
 * nothing to say (unprotected name, normal behaviour), otherwise the user
 * type to log in with ('2' = registered) or null to refuse the name.
 */
const failures = new Map<string, { count: number, time: number }>();
const MAX_FAILURES = 5;
const FAILURE_WINDOW = 10 * 60 * 1000;

export async function validate(
	token: string, name: string, userid: string, ip: string, send: (msg: string) => void
): Promise<string | null | undefined> {
	const hasSession = token.startsWith(SESSION_PREFIX);
	const hasPassword = token.startsWith(TOKEN_PREFIX);
	if (!hasPassword && !hasSession && token) return undefined;
	let registered;
	try {
		registered = isRegistered(userid);
	} catch {
		send(`|nametaken|${name}|Les comptes sont indisponibles pour le moment, réessayez plus tard.`);
		return null;
	}
	if (!registered) {
		// a password for a free name: just take the name, unregistered
		return (hasPassword || hasSession) ? '1' : undefined;
	}
	if (hasSession) {
		if (checkSession(userid, token.slice(SESSION_PREFIX.length))) return '2';
		send(`|nametaken|${name}|password:Entrez votre mot de passe pour ce pseudo.`);
		return null;
	}
	if (!hasPassword) {
		send(`|nametaken|${name}|password:Ce pseudo est protégé par un mot de passe.`);
		return null;
	}
	const key = `${userid},${ip}`;
	const now = Date.now();
	for (const [k, entry] of failures) {
		if (now - entry.time > FAILURE_WINDOW) failures.delete(k);
	}
	const failed = failures.get(key);
	if (failed && failed.count >= MAX_FAILURES) {
		send(`|nametaken|${name}|password:Trop d'essais ratés. Réessayez dans quelques minutes.`);
		return null;
	}
	if (!(await checkPassword(userid, token.slice(TOKEN_PREFIX.length)))) {
		failures.set(key, { count: (failed?.count || 0) + 1, time: now });
		send(`|nametaken|${name}|password:Mot de passe incorrect.`);
		return null;
	}
	failures.delete(key);
	send(createSession(userid));
	return '2';
}
