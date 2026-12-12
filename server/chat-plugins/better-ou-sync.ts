/**
 * Better OU: keeps the server in sync with the B.O.U. spreadsheet.
 *
 * Every few minutes, the 'Tiering & Boosts' tab is downloaded and
 * data/mods/betterou/boosts.ts is regenerated. If something changed, the
 * server is rebuilt and the formats are hotpatched (battles in progress keep
 * running on the old data; new battles and team validation use the new one).
 *
 * Configure it in config/config.js:
 *
 *   exports.betterousync = {
 *     sheet: '1rWDL59Ha99FaNdQn5bL03-ba23OsB8NYL_87PiFStp8', // spreadsheet id or URL
 *     intervalMinutes: 10, // 0 disables the automatic check
 *     clientPath: '/home/ubuntu/pokemon-showdown-client', // optional: rebuild the teambuilder data too
 *   };
 *
 * Admins can also force a check with /betterousync.
 */
import { execFile } from 'child_process';
import { createRequire } from 'module';
import * as path from 'path';
import { FS } from '../../lib';

// the repository root (this file runs from dist/server/chat-plugins)
const ROOT = path.resolve(__dirname, __dirname.includes(`${path.sep}dist${path.sep}`) ? '../../..' : '../..');
const BOOSTS_PATH = path.join(ROOT, 'data/mods/betterou/boosts.ts');

interface BetterOUSyncConfig {
	sheet?: string;
	intervalMinutes?: number;
	clientPath?: string;
}

function getConfig(): BetterOUSyncConfig {
	return (Config as any).betterousync || {};
}

function run(args: string[], cwd = ROOT) {
	return new Promise<string>((resolve, reject) => {
		execFile(process.execPath, args, { cwd, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
			if (err) return reject(new Error(`${args.join(' ')} failed: ${stderr || err.message}`));
			resolve(stdout);
		});
	});
}

/** Same as `/hotpatch formats` */
function hotpatchFormats() {
	for (const filepath in require.cache) {
		if (/[\\/](sim|data|config)[\\/]/.test(filepath) && !filepath.includes('process-manager')) {
			delete require.cache[filepath];
		}
	}
	const reRequire = createRequire(__filename);
	global.Dex = reRequire('../../sim/dex').Dex;
	global.TeamValidator = reRequire('../../sim/team-validator').TeamValidator;
	global.Teams = reRequire('../../sim/teams').Teams;
	Rooms.global.formatList = '';
	// processes set to 0 in Config.subprocesses run in the main process and can't be respawned
	for (const PM of [TeamValidatorAsync.PM, Rooms.PM, Chat.plugins.datasearch?.PM]) {
		if (PM?.processes.length) void PM.respawn();
	}
	Rooms.global.sendAll(Rooms.global.formatListText);
	setTimeout(() => void warmUpValidator(), 10 * 1000);
}

/**
 * The first team validated in a format makes the validator load that format's
 * data, which is slow on a small VM (and slower again once the idle validator
 * has been swapped out). Validating a small team in every BOU format at startup,
 * after each update and every few minutes keeps "Validate" fast.
 */
const WARM_UP_TEAM = `Garchomp||choicescarf|roughskin|earthquake,outrage,stoneedge,firefang|Jolly|,252,,,4,252|||||`;
let warmingUp = false;
async function warmUpValidator() {
	// not while the sheet data is being rebuilt: on a small VM that would only slow both down
	if (warmingUp || currentSync) return;
	warmingUp = true;
	try {
		for (const format of Dex.formats.all()) {
			if (format.mod !== 'betterou' || format.gameType === 'multi') continue;
			await TeamValidatorAsync.get(format.id).validateTeam(WARM_UP_TEAM);
		}
	} catch {} finally {
		warmingUp = false;
	}
}

let currentSync: Promise<string> | null = null;

export function syncBetterOU(): Promise<string> {
	if (currentSync) return Promise.resolve("A Better OU sync is already running.");
	currentSync = doSync().finally(() => {
		currentSync = null;
	});
	return currentSync;
}

async function doSync() {
	const config = getConfig();
	const before = FS(BOOSTS_PATH).readIfExistsSync();
	const report = await run(['tools/better-ou/sync-sheet.js', ...(config.sheet ? ['--sheet', config.sheet] : [])]);
	const after = FS(BOOSTS_PATH).readIfExistsSync();
	if (before === after) return "Better OU: the spreadsheet has not changed.";

	Monitor.notice(`Better OU: the spreadsheet changed, rebuilding...`);
	await run(['tools/better-ou/compile-boosts.js']);
	hotpatchFormats();
	if (config.clientPath) {
		await run(['build-tools/build-betterou'], config.clientPath);
	}
	const message = `Better OU updated from the spreadsheet. ${report.split('\n')[0]}`;
	Monitor.notice(message);
	// players must reload the page to get the new teambuilder data
	const lobby = Rooms.get('lobby');
	if (lobby) {
		lobby.add(
			`|html|<div class="broadcast-blue"><strong>Le BOU a été mis à jour depuis le Sheet.</strong> ` +
			`Rechargez la page (Ctrl+F5) pour voir les changements dans le Teambuilder.</div>`
		).update();
	}
	return message;
}

let timer: NodeJS.Timeout | null = null;
let warmUpTimer: NodeJS.Timeout | null = null;

export function start() {
	if (timer) clearInterval(timer);
	if (warmUpTimer) clearInterval(warmUpTimer);
	setTimeout(() => void warmUpValidator(), 30 * 1000);
	warmUpTimer = setInterval(() => void warmUpValidator(), 5 * 60 * 1000);
	const minutes = getConfig().intervalMinutes ?? 10;
	if (!minutes) return;
	timer = setInterval(() => {
		syncBetterOU().catch(err => Monitor.crashlog(err, 'Better OU sync'));
	}, minutes * 60 * 1000);
}

export function destroy() {
	if (timer) clearInterval(timer);
	if (warmUpTimer) clearInterval(warmUpTimer);
	timer = null;
	warmUpTimer = null;
}

export const commands: Chat.ChatCommands = {
	async betterousync(target, room, user) {
		this.canUseConsole();
		this.sendReply("Checking the Better OU spreadsheet...");
		try {
			this.sendReply(await syncBetterOU());
		} catch (err: any) {
			throw new Chat.ErrorMessage(`Better OU sync failed: ${err.message}`);
		}
	},
	betterousynchelp: [
		`/betterousync - Updates Better OU from the B.O.U. spreadsheet now. Requires: ~`,
	],
};
