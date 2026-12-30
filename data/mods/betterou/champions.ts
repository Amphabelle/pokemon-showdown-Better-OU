import { Moves } from '../champions/moves';
import { Abilities } from '../champions/abilities';
import { Items } from '../champions/items';
import { Conditions } from '../champions/conditions';
import { Learnsets } from '../champions/learnsets';
import { MovesText } from '../../text/moves';
import { AbilitiesText } from '../../text/abilities';
import { ItemsText } from '../../text/items';

/*
 * Better OU works like [Gen 9 Champions] National Dex: this file copies everything Pokémon Champions changes
 * (moves, abilities, items, status conditions). Availability changes (isNonstandard) are ignored, because
 * Better OU keeps every move, ability and item.
 */

type AnyTable = { [id: string]: any };

const CHAMPIONS_TABLES: { [table in 'Moves' | 'Abilities' | 'Items' | 'Conditions']: AnyTable } = {
	Moves, Abilities, Items, Conditions,
};
const TEXTS: { [table: string]: AnyTable } = {
	Moves: MovesText, Abilities: AbilitiesText, Items: ItemsText,
};
/** Their Champions description leaves out items that Better OU still has (Orbs, Plates, Masks...) */
const KEPT_TEXTS = new Set(['covet', 'knockoff', 'switcheroo', 'thief', 'trick']);
const IGNORED_KEYS = ['inherit', 'isNonstandard', 'name', 'num'];

/** Like a JSON comparison, but functions (onHit, onStart...) are compared too */
function sameValue(a: any, b: any): boolean {
	if (a === b) return true;
	if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
	const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
	for (const key of keys) {
		if (!sameValue(a[key], b[key])) return false;
	}
	return true;
}

/** What Champions changes in an entry (its tables may already be merged with the base data) */
export function championsChanges(championsEntry: any, base: any): AnyTable {
	const changes: AnyTable = {};
	for (const [key, value] of Object.entries(championsEntry)) {
		if (IGNORED_KEYS.includes(key) || sameValue(value, base[key])) continue;
		if (value && typeof value === 'object' && (value as any).inherit) {
			// partial change of an effect (e.g. Encore's condition): keep the rest of the base effect
			const merged: AnyTable = { ...base[key], ...(value as any) };
			delete merged.inherit;
			if (!sameValue(merged, base[key])) changes[key] = merged;
		} else {
			changes[key] = value;
		}
	}
	return changes;
}

/** Applies Champions' changes to the mod, except to the entries the mod defines itself (`own`) */
export function applyChampions(dex: ModdedDex, own: Set<string>) {
	for (const [table, entries] of Object.entries(CHAMPIONS_TABLES)) {
		const data = (dex.data as any)[table] as AnyTable;
		// some entries only have a new description in Champions
		for (const id of new Set([...Object.keys(entries), ...Object.keys(TEXTS[table] || {})])) {
			if (!data[id] || own.has(id)) continue;
			const changes = championsChanges(entries[id] || {}, data[id]);
			const text = TEXTS[table]?.[id];
			if (text?.champions && !KEPT_TEXTS.has(id)) {
				// without a long description in Champions, the short one is used (never the one from before Champions)
				changes.desc = text.champions.desc || text.champions.shortDesc;
				changes.shortDesc = text.champions.shortDesc || text.shortDesc || changes.desc;
			}
			if (Object.keys(changes).length) Object.assign(dex.modData(table as 'Moves', id), changes);
		}
	}
}

/** Adds the moves Pokémon learn in Champions only */
export function applyChampionsLearnsets(dex: ModdedDex) {
	for (const id in dex.data.Learnsets) {
		const entry = (Learnsets as AnyTable)[id];
		const species = dex.data.Pokedex[id];
		// a forme with an empty entry (Greninja-Bond, Gourgeist-Super...) learns the moves of its base forme
		const parent = species?.forme ? dex.toID(species.changesFrom || species.baseSpecies) : '';
		const learned = entry && (entry.learnset || (Learnsets as AnyTable)[parent]?.learnset);
		const moves = Object.keys(learned || {});
		if (!moves.length || !dex.data.Learnsets[id].learnset) continue;
		const learnset = dex.modData('Learnsets', id as ID).learnset! as { [move: string]: any[] };
		for (const move of moves) if (!learnset[move]) learnset[move] = ['9M'];
	}
}
