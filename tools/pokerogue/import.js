#!/usr/bin/env node
/**
 * Pokerogue OU: imports the Pokémon of Pokerogue (https://github.com/pagefaultgames/pokerogue)
 * into data/mods/pokerogue/data.ts: stats, types, abilities, movepools (level-up, TMs, egg moves),
 * tiers (OU / NFE / LC) and the G-Max formes.
 *
 *   git clone --depth 1 https://github.com/pagefaultgames/pokerogue.git /tmp/pokerogue
 *   node build && node tools/pokerogue/import.js /tmp/pokerogue
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const POKEROGUE = path.resolve(process.argv[2] || '/tmp/pokerogue');
const OUT = path.join(ROOT, 'data/mods/pokerogue/data.ts');
const esbuild = require(path.join(ROOT, 'node_modules/esbuild'));
const { Dex } = require(path.join(ROOT, 'dist/sim/dex'));
const toID = Dex.toID;

const GENERATIONS = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const SPECIES_DIR = path.join(POKEROGUE, 'src/data/balance/species');

/** Loads Pokerogue's species data: its source files are bundled with stubs for everything but enums */
async function loadPokerogue() {
	const stubNames = new Set();
	for (let g = 1; g <= GENERATIONS.length; g++) {
		const src = fs.readFileSync(path.join(SPECIES_DIR, `generation-0${g}.ts`), 'utf8');
		for (const m of src.matchAll(/import\s+(type\s+)?\{([^}]*)\}\s+from\s+"(#[^"]+)"/g)) {
			if (m[1] || m[3].startsWith('#enums/') || m[3] === '#balance/egg-moves') continue;
			for (const name of m[2].split(',')) if (name.trim() && !name.trim().startsWith('type ')) stubNames.add(name.trim());
		}
	}
	const proxies = ['GrowthRate', 'Gender', 'EvoCondKey', 'EvolutionItem', 'globalScene', 'allMoves'];
	const constants = { EVOLVE_MOVE: 0, RELEARN_MOVE: -1 };
	let stub = '';
	for (const name of stubNames) {
		if (name in constants) stub += `export const ${name} = ${constants[name]};\n`;
		else if (proxies.includes(name)) stub += `export const ${name} = new Proxy({}, { get: (t, k) => String(k) });\n`;
		else if (/^[a-z]/.test(name)) stub += `export function ${name}(...args) { return { args }; }\n`;
		else stub += `export class ${name} { constructor(...a) { if (a.length === 1 && a[0] && typeof a[0] === 'object' && !Array.isArray(a[0])) Object.assign(this, a[0]); else this.args = a; } }\n`;
	}
	const plugin = { name: 'pokerogue', setup(build) {
		build.onResolve({ filter: /^#/ }, args => {
			if (args.path.startsWith('#enums/')) return { path: path.join(POKEROGUE, 'src/enums', args.path.slice(7) + '.ts') };
			if (args.path === '#balance/egg-moves') return { path: path.join(POKEROGUE, 'src/data/balance/moves/egg-moves.ts') };
			return { path: args.path, namespace: 'stub' };
		});
		build.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: stub, loader: 'js' }));
	} };
	const entry = GENERATIONS.map((name, i) =>
		`import { initGeneration${name} as g${i} } from ${JSON.stringify(path.join(SPECIES_DIR, `generation-0${i + 1}.ts`))};`
	).join('\n') + `
import { speciesEggMoves } from '#balance/egg-moves';
import { SpeciesId } from '#enums/species-id';
import { MoveId } from '#enums/move-id';
import { AbilityId } from '#enums/ability-id';
import { PokemonType } from '#enums/pokemon-type';
export const data = { species: Object.assign({}, ${GENERATIONS.map((n, i) => `g${i}()`).join(', ')}),
	speciesEggMoves, SpeciesId, MoveId, AbilityId, PokemonType };
`;
	const result = await esbuild.build({
		stdin: { contents: entry, resolveDir: POKEROGUE, loader: 'ts' },
		bundle: true, platform: 'node', format: 'cjs', write: false, plugins: [plugin], logLevel: 'error',
	});
	const bundle = path.join(require('os').tmpdir(), `pokerogue-data-${process.pid}.js`);
	fs.writeFileSync(bundle, result.outputFiles[0].text);
	try {
		return require(bundle).data;
	} finally {
		fs.unlinkSync(bundle);
	}
}

const REGIONS = { ALOLA: 'alola', GALAR: 'galar', HISUI: 'hisui', PALDEA: 'paldea', BLOODMOON: 'bloodmoon' };
const SPECIES_IDS = {
	HISUI_BASCULIN: 'basculinwhitestriped', BATTLE_BOND_GRENINJA: 'greninjabond',
	ETERNAL_FLOETTE: 'floetteeternal', PALDEA_TAUROS: 'taurospaldeacombat',
};
/** Pokerogue forms -> Showdown formes, when the name doesn't match */
const FORM_IDS = {
	'MEOWSTIC|mega': 'meowsticmmega', 'MEOWSTIC|female': 'meowsticf', 'INDEEDEE|female': 'indeedeef',
	'BASCULEGION|female': 'basculegionf', 'OINKOLOGNE|female': 'oinkolognef',
	// Pokerogue's Partner Pikachu and Eevee are the Let's Go starters (Showdown's Pikachu-Partner is a cap Pikachu)
	'PIKACHU|partner': 'pikachustarter', 'EEVEE|partner': 'eeveestarter',
	'MAGEARNA|mega-original': 'magearnaoriginalmega',
	'TATSUGIRI|mega-curly': 'tatsugiricurlymega', 'TATSUGIRI|mega-droopy': 'tatsugiridroopymega',
	'TATSUGIRI|mega-stretchy': 'tatsugiristretchymega',
	'URSHIFU|gigantamax-single': 'urshifugmax', 'URSHIFU|gigantamax-rapid': 'urshifurapidstrikegmax',
	'OGERPON|wellspring-mask': 'ogerponwellspring', 'OGERPON|hearthflame-mask': 'ogerponhearthflame',
	'OGERPON|cornerstone-mask': 'ogerponcornerstone', 'OGERPON|teal-mask-tera': 'ogerpontealtera',
	'OGERPON|wellspring-mask-tera': 'ogerponwellspringtera', 'OGERPON|hearthflame-mask-tera': 'ogerponhearthflametera',
	'OGERPON|cornerstone-mask-tera': 'ogerponcornerstonetera', 'BATTLE_BOND_GRENINJA|ash': 'greninjaash',
	'PALDEA_TAUROS|blaze': 'taurospaldeablaze', 'PALDEA_TAUROS|aqua': 'taurospaldeaaqua',
	'ETERNAL_FLOETTE|mega': 'floettemega', 'PUMPKABOO|jumbo': 'pumpkaboosuper', 'GOURGEIST|jumbo': 'gourgeistsuper',
};

function exists(id) {
	const species = Dex.species.get(id);
	return species.exists && species.id === id;
}

async function main() {
	const d = await loadPokerogue();
	const names = table => Object.fromEntries(Object.entries(table).filter(([, v]) => typeof v === 'number').map(([k, v]) => [v, k]));
	const speciesNames = names(d.SpeciesId), moveNames = names(d.MoveId), abilityNames = names(d.AbilityId), typeNames = names(d.PokemonType);
	const warnings = [];
	const moveId = num => {
		const move = Dex.moves.get(toID(moveNames[num]));
		if (!move.exists) warnings.push(`unknown move ${moveNames[num]}`);
		return move.exists ? move.id : null;
	};
	const abilityName = num => {
		if (!num) return null;
		const ability = Dex.abilities.get(toID(abilityNames[num]));
		if (!ability.exists) warnings.push(`unknown ability ${abilityNames[num]}`);
		return ability.exists ? ability.name : null;
	};
	const typeName = num => (num === null || num === undefined || num < 0) ? null :
		typeNames[num].charAt(0) + typeNames[num].slice(1).toLowerCase();

	const speciesIdOf = num => {
		const key = speciesNames[num];
		if (SPECIES_IDS[key]) return SPECIES_IDS[key];
		const m = /^(ALOLA|GALAR|HISUI|PALDEA|BLOODMOON)_(.*)$/.exec(key);
		return m ? toID(m[2]) + REGIONS[m[1]] : toID(key);
	};
	const formIdOf = (num, form) => {
		const key = speciesNames[num];
		if (FORM_IDS[`${key}|${form.formKey}`]) return FORM_IDS[`${key}|${form.formKey}`];
		const base = speciesIdOf(num);
		const baseName = toID(Dex.species.get(base).baseSpecies);
		if (form.formKey === 'gigantamax') return base + 'gmax';
		for (const id of [base + toID(form.formKey), base + toID(form.formName), baseName + toID(form.formName)]) {
			if (exists(id)) return id;
		}
		return null;
	};

	// Pokerogue evolutions: who evolves, who has a pre-evolution
	const prevos = new Set(), hasEvo = new Set();
	for (const [num, entry] of Object.entries(d.species)) {
		for (const evo of entry.evolutions || []) {
			if (!d.species[evo.speciesId]) continue;
			hasEvo.add(+num);
			prevos.add(evo.speciesId);
		}
	}

	const species = {};
	const unmapped = [];
	const statsOf = s => ({ hp: s.baseHp, atk: s.baseAtk, def: s.baseDef, spa: s.baseSpatk, spd: s.baseSpdef, spe: s.baseSpd });
	const abilitiesOf = s => {
		const abilities = {};
		const a0 = abilityName(s.ability1), a1 = abilityName(s.ability2), h = abilityName(s.abilityHidden);
		if (a0) abilities[0] = a0;
		if (a1 && a1 !== a0) abilities[1] = a1;
		if (h && h !== a0 && h !== a1) abilities.H = h;
		if (!abilities[0]) abilities[0] = a1 || h || 'No Ability';
		return abilities;
	};
	const typesOf = s => [typeName(s.type1), typeName(s.type2)].filter(Boolean).filter((t, i, a) => a.indexOf(t) === i);

	for (const [numStr, entry] of Object.entries(d.species)) {
		const num = +numStr;
		const id = speciesIdOf(num);
		if (!exists(id)) {
			unmapped.push(speciesNames[num]);
			continue;
		}
		const tier = !hasEvo.has(num) ? 'OU' : prevos.has(num) ? 'NFE' : 'LC';
		// movepool: level-up moves, TMs and the egg moves of its starter (Pokerogue's egg moves)
		const moves = new Map();
		const add = (move, source) => {
			const mid = moveId(move);
			if (mid && !moves.has(mid)) moves.set(mid, source);
		};
		for (const [level, move] of entry.levelMoves || []) add(move, `9L${Math.max(level, 1)}`);
		for (const move of entry.tms || []) add(move, '9M');
		for (const move of d.speciesEggMoves[entry.starter] || []) add(move, '9M');
		const learnsetOf = formKey => {
			const formMoves = new Map(moves);
			for (const [level, move] of entry.formLevelMoves?.[formKey] || []) {
				const mid = moveId(move);
				if (mid && !formMoves.has(mid)) formMoves.set(mid, `9L${Math.max(level, 1)}`);
			}
			for (const move of entry.formTms?.[formKey] || []) {
				const mid = moveId(move);
				if (mid && !formMoves.has(mid)) formMoves.set(mid, '9M');
			}
			return Object.fromEntries([...formMoves].sort((a, b) => a[0].localeCompare(b[0])));
		};

		// passive ability: one for the species, or one per form index
		const passiveOf = i => {
			const p = entry.passives;
			const n = typeof p === 'number' ? p : p?.[i] ?? p?.[0];
			return n ? abilityName(n) : null;
		};
		const forms = entry.species.forms || [];
		const baseForm = forms[0] || entry.species;
		species[id] = {
			types: typesOf(baseForm), baseStats: statsOf(baseForm), abilities: abilitiesOf(baseForm),
			passive: passiveOf(0), tier, learnset: learnsetOf(forms[0]?.formKey || ''),
		};
		forms.forEach((form, i) => {
			if (i === 0 || !form.formKey) return;
			const formId = formIdOf(num, form);
			if (!formId || !exists(formId)) {
				if (!/cosplay|pattern|flower|meteor|plumage|starmobile|cream|-pc|complete|own-tempo|apex|ultimate|zenith/i.test(form.formKey + form.formName)) {
					unmapped.push(`${speciesNames[num]} [${form.formName}]`);
				}
				return;
			}
			if (species[formId]) return;
			const gmax = form.formKey.startsWith('gigantamax');
			const isMega = /mega|primal/.test(form.formKey);
			species[formId] = {
				types: typesOf(form), baseStats: statsOf(form), abilities: abilitiesOf(form),
				passive: passiveOf(i), tier: gmax || isMega ? 'OU' : tier,
			};
			if (gmax) species[formId].gmax = true;
			else if (!isMega && (entry.formLevelMoves?.[form.formKey] || entry.formTms?.[form.formKey])) {
				species[formId].learnset = learnsetOf(form.formKey);
			}
		});
	}

	// Uber / AG: Pokémon that are Uber or AG in National Dex or in [Gen 9 Champions] National Dex
	// (a G-Max forme follows its base forme), plus Eternatus-Eternamax
	const champions = Dex.mod('champions');
	for (const id in species) {
		const base = species[id].gmax ? toID(Dex.species.get(id).changesFrom || Dex.species.get(id).baseSpecies) : id;
		const tiers = [Dex.species.get(base).natDexTier, champions.species.get(base).natDexTier];
		// a passive that is banned in Pokerogue OU (Arena Trap, Shadow Tag, Moody, Wonder Guard) makes it Uber
		const bannedPassive = ['Arena Trap', 'Shadow Tag', 'Moody', 'Wonder Guard'].includes(species[id].passive);
		if (tiers.includes('AG')) species[id].tier = 'AG';
		else if (bannedPassive) species[id].tier = 'Uber';
		else if (tiers.includes('Uber') || id === 'eternatuseternamax') species[id].tier = 'Uber';
	}
	// a Mega / Primal / G-Max forme of an Uber (or AG) Pokémon is Uber (or AG) too
	for (const id in species) {
		const forme = Dex.species.get(id);
		if (!species[id].gmax && !forme.isMega && !forme.isPrimal) continue;
		const base = species[toID(forme.changesFrom || forme.baseSpecies)];
		if (!base) continue;
		if (base.tier === 'AG') species[id].tier = 'AG';
		else if (base.tier === 'Uber' && species[id].tier !== 'AG') species[id].tier = 'Uber';
	}

	const ids = Object.keys(species).sort();
	let out = `/**
 * Pokerogue OU: the Pokémon of Pokerogue (stats, types, abilities, movepools, tiers).
 * DO NOT EDIT: generated by tools/pokerogue/import.js from https://github.com/pagefaultgames/pokerogue
 */

export interface PokerogueSpecies {
	types: string[];
	baseStats: { hp: number, atk: number, def: number, spa: number, spd: number, spe: number };
	abilities: { 0: string, 1?: string, H?: string };
	/** Pokerogue passive ability: always active, in addition to the ability */
	passive?: string;
	tier: 'AG' | 'Uber' | 'OU' | 'NFE' | 'LC';
	/** G-Max forme: gained by holding the Dynamax Band */
	gmax?: boolean;
	/** move id -> source (9L<level> for level-up moves, 9M for TMs and egg moves) */
	learnset?: { [moveid: string]: string };
}

export const PokerogueDex: { [speciesid: string]: PokerogueSpecies } = {
`;
	const key = k => /^[a-z_$][a-z0-9_$]*$/i.test(k) || /^\d+$/.test(k) ? k : JSON.stringify(k);
	const inline = obj => `{ ${Object.entries(obj).map(([k, v]) => `${key(k)}: ${JSON.stringify(v)}`).join(', ')} }`;
	for (const id of ids) {
		const s = species[id];
		out += `\t${id}: {\n`;
		out += `\t\ttypes: [${s.types.map(t => JSON.stringify(t)).join(', ')}],\n`;
		out += `\t\tbaseStats: ${inline(s.baseStats)},\n`;
		out += `\t\tabilities: ${inline(s.abilities)},\n`;
		if (s.passive) out += `\t\tpassive: ${JSON.stringify(s.passive)},\n`;
		out += `\t\ttier: ${JSON.stringify(s.tier)},\n`;
		if (s.gmax) out += `\t\tgmax: true,\n`;
		if (s.learnset) {
			out += `\t\tlearnset: {\n`;
			for (const [move, source] of Object.entries(s.learnset)) out += `\t\t\t${move}: ${JSON.stringify(source)},\n`;
			out += `\t\t},\n`;
		}
		out += `\t},\n`;
	}
	out += '};\n';
	fs.writeFileSync(OUT, out);
	const uniqueWarnings = [...new Set(warnings)];
	console.log(`${ids.length} Pokémon and formes written to ${path.relative(ROOT, OUT)} ` +
		`(${ids.filter(id => species[id].gmax).length} G-Max formes)`);
	if (unmapped.length) console.log(`Not in Showdown (skipped): ${unmapped.join(', ')}`);
	if (uniqueWarnings.length) console.log(`Warnings: ${uniqueWarnings.join(', ')}`);
}

main().catch(err => {
	console.error(err);
	process.exit(1);
});
