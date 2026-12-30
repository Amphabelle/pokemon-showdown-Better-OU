'use strict';
/**
 * Better OU sheet sync: formes the sheet doesn't list.
 *
 * The sheet has one row per Pokémon ("Tatsugiri", "Genesect", "Florges", "Tatsugiri-Mega"...), but
 * Showdown has several formes for some of them: colours (Florges-Blue), modules (Genesect-Burn),
 * poses (Tatsugiri-Droopy), Resolute Keldeo, extra Mega Evolutions with the same Mega Stone...
 * These formes get the tier, the abilities and the banned moves/abilities of the row they come from.
 *
 * - A forme with its own row on the sheet is never touched.
 * - Cosmetic formes (colours...) only get the abilities: Showdown treats them as their base Pokémon.
 * - Only formes that look the same (same stats and same types) are copied: Rotom-Wash is not Rotom.
 *   Exception: the sizes of Pumpkaboo and Gourgeist, which only differ by their stats.
 */

const SIZES = ['Pumpkaboo', 'Gourgeist'];
const sameLook = (a, b) => a.types.join('/') === b.types.join('/') &&
	(SIZES.includes(a.baseSpecies) || Object.keys(a.baseStats).every(stat => a.baseStats[stat] === b.baseStats[stat]));

/** Formes that are never chosen on their own, or that Better OU doesn't use */
const isSpecial = forme => forme.isMega || forme.isPrimal || forme.battleOnly ||
	forme.isNonstandard === 'CAP' || /-Gmax$|Totem/.test(forme.name);

/**
 * @param {object} ctx `Dex` and the tables built from the sheet (`tiers`, `abilities`, `moves`,
 *   `bannedMoves`, `bannedAbilities`: speciesid -> list), and `moveTarget(species)` of sync-sheet.js
 * @returns {string[]} the ids of the formes that were added
 */
function propagateSiblings(ctx) {
	const { Dex, tiers, abilities, moves, bannedMoves, bannedAbilities, moveTarget } = ctx;
	const added = [];
	const copy = (from, to) => {
		tiers[to] = tiers[from];
		if (abilities[from]) abilities[to] = [...abilities[from]];
		if (bannedMoves[from]) bannedMoves[to] = [...bannedMoves[from]];
		if (bannedAbilities[from]) bannedAbilities[to] = [...bannedAbilities[from]];
		added.push(to);
	};

	for (const id of Object.keys(tiers)) {
		const species = Dex.species.get(id);
		if (!species.exists || isSpecial(species)) continue;
		// 1. other formes (Genesect-Burn, Keldeo-Resolute...): same tier, abilities and banned moves
		for (const name of species.otherFormes || []) {
			const forme = Dex.species.get(name);
			if (!forme.exists || tiers[forme.id] || isSpecial(forme) || !sameLook(species, forme)) continue;
			copy(id, forme.id);
			// a forme with its own movepool also gets the moves added to its sibling
			const target = moveTarget(forme);
			if (target === forme.id && moves[id] && !moves[target]) moves[target] = [...moves[id]];
		}
		// 2. cosmetic formes (Florges-Blue, Vivillon-Polar...): only the abilities. Showdown validates them as
		// their base Pokémon, so they must not get a tier of their own (it would ban the base twice).
		for (const name of species.cosmeticFormes || []) {
			const forme = Dex.species.get(name);
			if (!forme.exists || abilities[forme.id] || isSpecial(forme) || !sameLook(species, forme)) continue;
			if (abilities[id]) abilities[forme.id] = [...abilities[id]];
		}
	}

	// 3. Mega Evolutions that use the same Mega Stone (Tatsugiri-Mega, -Droopy-Mega, -Stretchy-Mega)
	const megas = Dex.species.all().filter(s => s.isMega && s.requiredItem);
	for (const mega of megas) {
		if (!tiers[mega.id]) continue;
		for (const other of megas) {
			if (tiers[other.id] || other.requiredItem !== mega.requiredItem) continue;
			copy(mega.id, other.id);
		}
	}
	return added;
}

module.exports = { propagateSiblings };
