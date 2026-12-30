#!/usr/bin/env node
/**
 * Twin Gambit sheet sync
 *
 * Reads the "TL Vert" (S/A/B/C/D tiers), "Bans" and "Ruleset" tabs of the Twin Gambit Draft
 * spreadsheet and regenerates data/mods/twingambit/tiers.ts.
 *
 * Usage (from the repository root, after `node build`):
 *   node tools/better-ou/sync-twin-gambit.js [--sheet <id or URL>]
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { propagateSiblings } = require('./sibling-formes');
const { parseCSV } = require('./csv');

const DEFAULT_SHEET_ID = '1PPYzgnqRqY9QNbV_dekVi9Ut6kuTRaVWAkJxkeGmVyk';
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(ROOT, 'data/mods/twingambit/tiers.ts');

async function main() {
	const { Dex } = require(path.join(ROOT, 'dist/sim'));
	const args = process.argv.slice(2);
	const sheet = args.includes('--sheet') ? args[args.indexOf('--sheet') + 1] : DEFAULT_SHEET_ID;
	const sheetId = /\/d\/([\w-]+)/.exec(sheet)?.[1] || sheet;
	const download = async tab => {
		const res = await fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&sheet=${encodeURIComponent(tab)}`);
		if (!res.ok) throw new Error(`Download failed (${tab}): HTTP ${res.status}`);
		return parseCSV(await res.text());
	};
	const [tierRows, banRows, ruleRows] = await Promise.all([download('TL Vert'), download('Bans'), download('Ruleset')]);
	const warnings = [];

	// "TL Vert": tier, points, picks, (sprite), Pokémon, types
	const nameCol = tierRows.find(row => /^[A-Z]$/.test(row[0]))?.findIndex((cell, i) => i > 1 && Dex.species.get(cell).exists);
	if (!nameCol || nameCol < 0) {
		throw new Error("This doesn't look like the 'TL Vert' tab. Is the spreadsheet shared as 'Anyone with the link can view'?");
	}
	const tiers = {}; // speciesid -> tier, in the sheet's order (most expensive first)
	for (const row of tierRows) {
		if (!/^[A-Z]$/.test(row[0]) || !row[nameCol]) continue;
		const species = Dex.species.get(row[nameCol]);
		if (!species.exists) {
			warnings.push(`Unknown Pokémon: ${row[nameCol]}`);
			continue;
		}
		tiers[species.id] = row[0];
	}

	// "Bans": banned Pokémon, then "Other Bans" (items, "X on every Pokémon.", clauses)
	const header = banRows[0] || [];
	const pokeCol = header.findIndex(cell => /^banned pok/i.test(cell.trim()));
	const otherCol = header.findIndex(cell => /^other bans/i.test(cell.trim()));
	if (pokeCol < 0 || otherCol < 0) throw new Error("The Bans tab doesn't have its 'Banned Pokémon' and 'Other Bans' headers.");
	const bannedIds = new Set();
	const otherBans = new Set();
	for (const row of banRows.slice(1)) {
		for (const [col, cell] of row.entries()) {
			const text = cell.trim();
			if (!text || col < pokeCol) continue;
			if (col < otherCol) {
				const species = Dex.species.get(text);
				if (species.exists) bannedIds.add(species.id);
				else warnings.push(`Bans: unknown Pokémon "${text}"`);
				continue;
			}
			if (/clause|\bmod\b|preview/i.test(text)) continue; // rules are set in config/formats.ts
			const name = text.replace(/\s+on every pok[eé]mon\.?$/i, '').replace(/\.$/, '');
			const found = [Dex.items, Dex.abilities, Dex.moves].map(table => table.get(name)).find(entry => entry.exists);
			if (found) otherBans.add(found.name);
			else warnings.push(`Bans: unknown entry "${text}"`);
		}
	}

	// "Ruleset", "Multiple Forms Included": every forme of these Pokémon has the tier of its row
	const cells = ruleRows.flat().map(cell => cell.trim());
	const formsStart = cells.findIndex(cell => /^multiple forms included/i.test(cell));
	const formsEnd = cells.findIndex((cell, i) => i > formsStart && /^unbans/i.test(cell));
	if (formsStart >= 0) {
		for (const cell of cells.slice(formsStart + 1, formsEnd < 0 ? undefined : formsEnd)) {
			const base = cell && Dex.species.get(cell);
			if (!base?.exists || base.name.toLowerCase() !== cell.toLowerCase() || !tiers[base.id]) continue;
			for (const name of base.otherFormes || []) {
				const forme = Dex.species.get(name);
				if (!forme.isMega && !forme.battleOnly && !tiers[forme.id] && !bannedIds.has(forme.id)) tiers[forme.id] = tiers[base.id];
			}
		}
	}
	// a forme that only exists in battle (Terapagos-Terastal) is chosen through its base Pokémon
	for (const id of Object.keys(tiers)) {
		const species = Dex.species.get(id);
		if (typeof species.battleOnly !== 'string' || species.isMega || species.isPrimal) continue;
		const baseId = Dex.toID(species.battleOnly);
		if (!tiers[baseId] && !bannedIds.has(baseId)) tiers[baseId] = tiers[id];
	}
	// formes that look the same (Genesect-Burn...) have the tier of their row, but a banned Pokémon stays banned
	propagateSiblings({
		Dex, tiers, abilities: {}, moves: {}, bannedMoves: {}, bannedAbilities: {}, moveTarget: species => species.id,
	});
	for (const id of bannedIds) {
		if (tiers[id]) warnings.push(`${Dex.species.get(id).name} is both banned and in tier ${tiers[id]}: banned`);
		delete tiers[id];
	}

	// "Dialga" is banned but Dialga-Origin has a tier: only ban the base forme
	const bannedPokemon = [...bannedIds].map(id => {
		const species = Dex.species.get(id);
		const tieredForme = species.name === species.baseSpecies &&
			(species.otherFormes || []).some(name => tiers[Dex.toID(name)]);
		return tieredForme ? `${species.name}-Base` : species.name;
	});
	const byName = (a, b) => a.localeCompare(b);

	const str = v => `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
	fs.writeFileSync(OUT, `// AUTO-GENERATED by tools/better-ou/sync-twin-gambit.js from the Twin Gambit Draft spreadsheet.
// Do not edit by hand: edit the spreadsheet and re-run the script.

/** Banned Pokémon ("-Base": the formes with their own tier stay legal), items, abilities and moves */
export const Banlist: string[] = [\n${[...bannedPokemon.sort(byName), ...[...otherBans].sort(byName)].map(name => `\t${str(name)},\n`).join('')}];

/** Draft tiers, in the order of the spreadsheet (most expensive first) */
export const Tiers: { [speciesid: string]: string } = {\n${Object.entries(tiers).map(([id, tier]) => `\t${id}: ${str(tier)},\n`).join('')}};
`);
	console.log(`Wrote ${path.relative(ROOT, OUT)}: ${Object.keys(tiers).length} Pokémon with a tier, ` +
		`${bannedPokemon.length} banned Pokémon, ${otherBans.size} other bans.`);
	for (const warning of warnings) console.log(`  - ${warning}`);
}

main().catch(err => {
	console.error(err);
	process.exit(1);
});
