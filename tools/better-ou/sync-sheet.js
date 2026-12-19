#!/usr/bin/env node
/**
 * Better OU sheet sync
 *
 * Reads the "Tiering & Boosts" tab of the B.O.U. spreadsheet (CSV) and
 * regenerates data/mods/betterou/boosts.ts.
 *
 * Usage (from the repository root, after `node build`):
 *   node tools/better-ou/sync-sheet.js                     # downloads the B.O.U. sheet
 *   node tools/better-ou/sync-sheet.js --sheet <id or URL> # downloads another copy of the sheet
 *   node tools/better-ou/sync-sheet.js path/to/file.csv
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { propagateSiblings } = require('./sibling-formes');

const DEFAULT_SHEET_ID = '1rWDL59Ha99FaNdQn5bL03-ba23OsB8NYL_87PiFStp8';
const sheetUrl = (sheet, tab = 'Tiering & Boosts') => {
	const id = /\/d\/([\w-]+)/.exec(sheet)?.[1] || sheet;
	return `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv&sheet=` + encodeURIComponent(tab);
};
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'data/mods/betterou/boosts.ts');

// Column layout of the "Tiering & Boosts" tab
const COL_TIER = 0;
const COL_NAME = [5, 6];
const COL_ABILITIES = [9, 14];
const COL_MOVES = [14, 22];
const COL_LEGACY = [22, 38];

function parseCSV(text) {
	const rows = [];
	let row = [], field = '', inQuotes = false;
	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (inQuotes) {
			if (c === '"') {
				if (text[i + 1] === '"') {
					field += '"';
					i++;
				} else {
					inQuotes = false;
				}
			} else {
				field += c;
			}
		} else if (c === '"') {
			inQuotes = true;
		} else if (c === ',') {
			row.push(field); field = '';
		} else if (c === '\n') {
			row.push(field);
			rows.push(row);
			row = [];
			field = '';
		} else if (c !== '\r') {
			field += c;
		}
	}
	if (field || row.length) { row.push(field); rows.push(row); }
	return rows;
}

async function main() {
	const { Dex } = require(path.join(ROOT, 'dist/sim'));
	const args = process.argv.slice(2);
	const sheetIndex = args.indexOf('--sheet');
	const sheet = sheetIndex >= 0 ? args[sheetIndex + 1] : (process.env.BETTER_OU_SHEET || DEFAULT_SHEET_ID);
	// a local CSV file can be given directly, or as --sheet (useful for tests)
	const file = sheetIndex >= 0 ? (fs.existsSync(sheet) ? sheet : null) : args[0];
	// the Banlist tab can be given as a local file with --banlist
	const banlistIndex = args.indexOf('--banlist');
	const banlistFile = banlistIndex >= 0 ? args[banlistIndex + 1] : null;
	const download = async tab => {
		const res = await fetch(sheetUrl(sheet, tab));
		if (!res.ok) throw new Error(`Download failed (${tab}): HTTP ${res.status}`);
		return res.text();
	};
	let csv, banlistCSV = null, rulesCSV = null;
	if (file) {
		csv = fs.readFileSync(file, 'utf8');
		if (banlistFile) banlistCSV = fs.readFileSync(banlistFile, 'utf8');
	} else {
		csv = await download('Tiering & Boosts');
		banlistCSV = banlistFile ? fs.readFileSync(banlistFile, 'utf8') : await download('Banlist');
		// the mandatory challenge command of the Rules tab also lists bans
		rulesCSV = await download('Rules').catch(() => null);
	}
	const allRows = parseCSV(csv);
	if (allRows[0]?.[COL_TIER] !== 'Tier') {
		throw new Error("This doesn't look like the 'Tiering & Boosts' tab. " +
			"Is the spreadsheet shared as 'Anyone with the link can view'?");
	}
	const rows = allRows.slice(1);

	const learnsetOf = id => Dex.data.Learnsets[id]?.learnset;
	/** Where moves given to `species` must be stored */
	/** Battle-only formes with their own row (Aegislash-Blade, Darmanitan-Zen...) can start the battle as themselves */
	const isPlayableForme = species => !!species.battleOnly && !species.isMega && !species.isPrimal;
	function moveTarget(species) {
		let s = species;
		if (isPlayableForme(s)) return s.id;
		if (s.battleOnly) s = Dex.species.get(Array.isArray(s.battleOnly) ? s.battleOnly[0] : s.battleOnly);
		if (learnsetOf(s.id) || s.changesFrom || !s.forme) return s.id;
		return Dex.species.get(s.baseSpecies).id;
	}

	const abilities = {}; // speciesid -> ability names
	const moves = {}; // speciesid -> move ids
	const bannedMoves = {}; // speciesid -> move ids (❌ entries)
	const bannedAbilities = {}; // speciesid -> ability names (❌ entries)
	const tiers = {}; // speciesid -> tier
	const playableFormes = []; // battle-only formes that become normal, selectable Pokémon
	const warnings = [];
	const add = (obj, key, val) => {
		if (!obj[key]) obj[key] = [];
		if (!obj[key].includes(val)) obj[key].push(val);
	};

	for (const r of rows) {
		const name = (r[COL_NAME[1]] || r[COL_NAME[0]] || '').trim();
		if (!name) continue;
		const species = Dex.species.get(name);
		if (!species.exists) {
			warnings.push(`Unknown Pokémon: ${name}`);
			continue;
		}
		const tier = (r[COL_TIER] || '').trim();
		if (tier) tiers[species.id] = tier;
		const isMegaLike = species.isMega || species.isPrimal;
		if (isPlayableForme(species) && !playableFormes.includes(species.id)) playableFormes.push(species.id);
		const abilityTarget = species.battleOnly && !isPlayableForme(species) ?
			Dex.species.get(Array.isArray(species.battleOnly) ? species.battleOnly[0] : species.battleOnly).id :
			species.id;

		const cells = [
			...r.slice(...COL_ABILITIES).map(v => ['ability', v]),
			...r.slice(...COL_MOVES).map(v => ['move', v]),
			...r.slice(...COL_LEGACY).map(v => ['legacy', v]),
		];
		for (let [kind, raw] of cells) {
			raw = (raw || '').trim();
			if (!raw) continue;
			const banned = raw.startsWith('❌');
			if (banned) raw = raw.replace(/^❌\s*/, '');
			const ability = Dex.abilities.get(raw);
			const move = Dex.moves.get(raw);
			if (kind === 'legacy') kind = ability.exists ? 'ability' : 'move';
			if (banned) {
				if (ability.exists && !move.exists) {
					add(bannedAbilities, species.id, ability.name);
				} else if (move.exists) {
					add(bannedMoves, species.id, move.id);
				} else {
					warnings.push(`${name}: unknown banned entry "${raw}"`);
				}
				continue;
			}
			if (kind === 'ability') {
				if (!ability.exists) { warnings.push(`${name}: unknown ability "${raw}"`); continue; }
				// Megas/Primals keep their own ability: their boosts belong to the base forme
				if (isMegaLike) continue;
				add(abilities, abilityTarget, ability.name);
			} else {
				if (!move.exists) { warnings.push(`${name}: unknown move "${raw}"`); continue; }
				add(moves, moveTarget(species), move.id);
			}
		}
	}

	// formes that the sheet doesn't list get the tier and boosts of the row they come from
	const siblings = propagateSiblings({ Dex, tiers, abilities, moves, bannedMoves, bannedAbilities, moveTarget });
	console.log(`${siblings.length} formes copied from the row of their sibling.`);

	// Mega Evolutions of each tiered Pokémon (used for lower tiers: a Mega can be in a lower tier than its base)
	const megas = {};
	for (const id in tiers) {
		const species = Dex.species.get(id);
		if (!species.isMega || !species.changesFrom) continue;
		const baseId = Dex.species.get(species.changesFrom).id;
		if (!tiers[baseId]) continue;
		add(megas, baseId, species.id);
	}

	const baseBans = {};
	for (const id of playableFormes) {
		const base = Dex.species.get(Dex.species.get(id).baseSpecies);
		if (baseBans[base.id]) continue;
		baseBans[base.id] = [`${base.name}-Base`, ...(base.otherFormes || []).filter(name => {
			const forme = Dex.species.get(name);
			return forme.exists && !forme.battleOnly && !tiers[forme.id];
		})];
	}

	// a base forme whose other formes have their own tier (Arcanine / Arcanine-Hisui):
	// banning "Arcanine" in a lower tier would also ban Arcanine-Hisui
	for (const id in tiers) {
		const base = Dex.species.get(id);
		if (!base.exists || base.name !== base.baseSpecies || baseBans[base.id]) continue;
		const hasTieredForme = (base.otherFormes || []).some(name => {
			const forme = Dex.species.get(name);
			return forme.exists && tiers[forme.id] && !forme.isMega && !forme.isPrimal;
		});
		if (!hasTieredForme) continue;
		baseBans[base.id] = [`${base.name}-Base`, ...(base.otherFormes || []).filter(name => {
			const forme = Dex.species.get(name);
			return forme.exists && !forme.battleOnly && !tiers[forme.id];
		})];
	}

	// Banlist tab: banned Pokémon, then "Other Bans" (items, "X on every Pokémon.", clauses)
	let banlist = null;
	if (banlistCSV) {
		const banRows = parseCSV(banlistCSV);
		const header = banRows[0] || [];
		const pokeCol = header.findIndex(c => /^banned pok/i.test(c.trim()));
		const otherCol = header.findIndex(c => /^other bans/i.test(c.trim()));
		if (pokeCol < 0 || otherCol < 0) {
			throw new Error("The Banlist tab doesn't have its 'Banned Pokémon' and 'Other Bans' headers.");
		}
		const bannedPokemon = [], otherBans = [];
		for (const row of banRows.slice(1)) {
			row.forEach((cell, col) => {
				const text = cell.trim();
				if (!text || col < pokeCol) return;
				if (col < otherCol) {
					const species = Dex.species.get(text);
					if (!species.exists) return warnings.push(`Banlist: unknown Pokémon "${text}"`);
					// "Deoxys" when Deoxys-Speed has its own tier: only ban the base forme
					const tieredForme = species.name === species.baseSpecies &&
						(species.otherFormes || []).some(f => tiers[Dex.toID(f)] && !bannedPokemon.includes(f));
					bannedPokemon.push(tieredForme ? `${species.name}-Base` : species.name);
					return;
				}
				if (/clause/i.test(text)) return; // clauses are rules, set in config/formats.ts
				// "A + B": A and B can't be on the same Pokémon (e.g. Baton Pass + Tidy Up)
				if (/\s\+\s/.test(text)) {
					const parts = text.split(/\s+\+\s+/).map(part => [Dex.species, Dex.items, Dex.abilities, Dex.moves]
						.map(t => t.get(part.replace(/\.$/, ''))).find(e => e.exists));
					if (parts.some(p => !p)) return warnings.push(`Banlist: unknown entry "${text}"`);
					otherBans.push(parts.map(p => p.name).join(' + '));
					return;
				}
				const name = text.replace(/\s+on every pok[eé]mon\.?$/i, '').replace(/\.$/, '');
				const found = [Dex.items, Dex.abilities, Dex.moves].map(t => t.get(name)).find(e => e.exists);
				if (!found) return warnings.push(`Banlist: unknown entry "${text}"`);
				otherBans.push(found.name);
			});
		}
		// "-X" entries of the Rules tab's challenge command (Zippy Zap...). Tags like "-Mega" are
		// skipped: Megas are handled by the tiers and the banned Pokémon list.
		const chall = rulesCSV && /\/chall(?:enge)?\s+\S+\s*@@@([^"\n]*)/i.exec(rulesCSV);
		if (chall) {
			for (const rule of chall[1].split(',').map(r => r.trim())) {
				if (!rule.startsWith('-')) continue;
				const name = rule.slice(1).trim();
				const found = [Dex.species, Dex.items, Dex.abilities, Dex.moves].map(t => t.get(name)).find(e => e.exists);
				if (!found) continue;
				if (found.effectType === 'Pokemon') {
					if (!bannedPokemon.includes(found.name)) bannedPokemon.push(found.name);
				} else if (!otherBans.includes(found.name)) {
					otherBans.push(found.name);
				}
			}
		}
		const byName = (a, b) => a.localeCompare(b);
		banlist = [...new Set([...bannedPokemon.sort(byName), ...otherBans.sort(byName)])];
	} else {
		// no Banlist tab given (local CSV test): keep the current one
		try {
			banlist = require(path.join(ROOT, 'dist/data/mods/betterou/boosts')).Banlist || [];
		} catch {
			banlist = [];
		}
	}

	// Serializes an object in the repository's code style (tabs, trailing commas)
	const str = v => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
	const sortObj = o => {
		const keys = Object.keys(o).sort();
		if (!keys.length) return '{}';
		return '{\n' + keys.map(k => {
			const v = o[k];
			const val = Array.isArray(v) ? `[${v.map(str).join(', ')}]` : str(v);
			return `\t${/^[a-z0-9]+$/.test(k) ? k : str(k)}: ${val},\n`;
		}).join('') + '}';
	};
	const out = `// AUTO-GENERATED by tools/better-ou/sync-sheet.js from the B.O.U. spreadsheet.
// Do not edit by hand: edit the spreadsheet and re-run the script.

/** Abilities added to each Pokémon (by species id) */
export const NewAbilities: { [speciesid: string]: string[] } = ${sortObj(abilities)};

/** Moves added to each Pokémon's learnset (by learnset id) */
export const NewMoves: { [speciesid: string]: string[] } = ${sortObj(moves)};

/** Moves a Pokémon (or Mega) is not allowed to use (❌ entries) */
export const BannedMoves: { [speciesid: string]: string[] } = ${sortObj(bannedMoves)};

/** Abilities removed from a Pokémon (❌ entries) */
export const BannedAbilities: { [speciesid: string]: string[] } = ${sortObj(bannedAbilities)};

/** Mega Evolutions of each tiered Pokémon */
export const Megas: { [speciesid: string]: string[] } = ${sortObj(megas)};

/** Battle-only formes that can start the battle as themselves, with their own abilities and movepool */
export const PlayableFormes: string[] = [\n${playableFormes.sort((a, b) => a.localeCompare(b)).map(id => `\t${str(id)},\n`).join('')}];

/** How to ban a base Pokémon without banning its formes that have their own tier ("Aegislash" would ban Aegislash-Blade, "Arcanine" Arcanine-Hisui) */
export const PlayableFormeBaseBans: { [speciesid: string]: string[] } = ${sortObj(baseBans)};

/** Banlist tab: banned Pokémon ("-Base": the formes with their own tier stay legal), items, abilities and moves */
export const Banlist: string[] = [\n${banlist.map(name => `\t${str(name)},\n`).join('')}];

/** B.O.U. tiers */
export const Tiers: { [speciesid: string]: string } = ${sortObj(tiers)};
`;
	fs.writeFileSync(OUT, out);
	console.log(`Wrote ${path.relative(ROOT, OUT)}: ${Object.keys(abilities).length} Pokémon with new abilities, ` +
		`${Object.keys(moves).length} learnsets changed, ${Object.keys(bannedMoves).length} with banned moves, ${banlist.length} bans.`);
	if (warnings.length) {
		console.log(`\n${warnings.length} entries could not be matched and were skipped:`);
		for (const w of warnings) console.log(`  - ${w}`);
	}
}

main().catch(err => {
	console.error(err);
	process.exit(1);
});
