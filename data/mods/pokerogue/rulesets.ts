/**
 * The Pokerogue passive ability of a species (set by scripts.ts from data.ts);
 * a forme without its own passive uses its base species'
 */
function passiveOf(battle: Battle, species: Species): ID | undefined {
	let passive: string | undefined = (species as any).pokeroguePassive;
	if (!passive) {
		const base = battle.dex.species.get(species.changesFrom || species.baseSpecies);
		passive = (base as any).pokeroguePassive;
	}
	return passive ? battle.toID(passive) : undefined;
}

function removePassives(pokemon: Pokemon) {
	for (const volatile of Object.keys(pokemon.volatiles)) {
		if (volatile.startsWith('ability:')) pokemon.removeVolatile(volatile);
	}
}

/**
 * Gives a Pokémon the passive ability of its current forme (works like the innate abilities of Pokébilities).
 * `start`: the Pokémon is already on the field, so the passive starts now (Mega Evolution, Gigantamax...)
 */
export function updatePassive(battle: Battle, pokemon: Pokemon, species: Species, start: boolean) {
	const passive = passiveOf(battle, species);
	const innates = passive && passive !== pokemon.ability ? [passive] : undefined;
	if (pokemon.m.innates?.join() === innates?.join() && (!innates || pokemon.volatiles['ability:' + innates[0]])) {
		return;
	}
	removePassives(pokemon);
	pokemon.m.innates = innates;
	if (!innates) return;
	for (const innate of innates) {
		if (pokemon.hasAbility(innate)) continue;
		const effect = 'ability:' + innate;
		if (start) {
			pokemon.addVolatile(effect);
		} else {
			pokemon.volatiles[effect] = battle.initEffectState({ id: effect, target: pokemon });
		}
	}
}

export const Rulesets: import('../../../sim/dex-formats').ModdedFormatDataTable = {
	levelclausemod: {
		effectType: 'Rule',
		name: 'Level Clause Mod',
		desc: "Changes stat calculation to depend on the Pok&eacute;mon's level, which need not be 50.",
		onBegin() {
			this.add('rule', "Level Clause Mod: Pokémon levels are not fixed at 50, with stats calculated accordingly.");
		},
		// Implemented in the Champions statModify (mods/champions/scripts.ts)
	},
	pokeroguepassives: {
		effectType: 'Rule',
		name: 'Pokerogue Passives',
		desc: "Each Pok&eacute;mon also has its Pokerogue passive ability, always active.",
		onValidateSet(set) {
			// a passive that is banned as an ability (Arena Trap, Shadow Tag...) bans the Pokémon,
			// including the passive of its Mega Evolution or G-Max forme
			const species = this.dex.species.get(set.species);
			const item = this.dex.items.get(set.item);
			const formes = [species];
			const megaForme = item.megaStone?.[species.name];
			if (megaForme) formes.push(this.dex.species.get(megaForme));
			for (const forme of formes) {
				const passive = this.dex.abilities.get((forme as any).pokeroguePassive ||
					(this.dex.species.get(forme.changesFrom || forme.baseSpecies) as any).pokeroguePassive);
				if (!passive.exists) continue;
				// Wonder Guard is allowed as an ability (Shedinja) but not as a passive
				const banReason = passive.id === 'wonderguard' ? 'banned' : this.ruleTable.check('ability:' + passive.id);
				if (banReason) return [`${forme.name}'s passive ${passive.name} is ${banReason}.`];
			}
		},
		onBegin() {
			this.add('rule', 'Pokerogue Passives: Each Pokémon also has its Pokerogue passive ability');
		},
		onBeforeSwitchIn(pokemon) {
			updatePassive(this, pokemon, pokemon.species, false);
		},
		onSwitchOut(pokemon) {
			removePassives(pokemon);
		},
		onFaint(pokemon) {
			for (const volatile of Object.keys(pokemon.volatiles)) {
				if (!volatile.startsWith('ability:')) continue;
				this.singleEvent('End', this.dex.conditions.get(volatile) as Effect, null, pokemon);
			}
		},
		onAfterMega(pokemon) {
			updatePassive(this, pokemon, pokemon.species, true);
		},
	},
	pokeroguedynamaxband: {
		effectType: 'ValidatorRule',
		name: 'Pokerogue Dynamax Band',
		desc: "Only Pok&eacute;mon with a G-Max forme can hold the Dynamax Band; a G-Max forme in the teambuilder holds it.",
		onChangeSet(set) {
			// a G-Max forme in the teambuilder means "holds the Dynamax Band", like a Mega Evolution
			if (!set.gigantamax) return;
			set.gigantamax = false;
			const item = this.dex.items.get(set.item);
			if (!item.megaStone?.[this.dex.species.get(set.species).name] || item.id !== 'dynamaxband') {
				return [`${set.name || set.species} needs to hold the Dynamax Band to be in its G-Max forme.`];
			}
		},
		onValidateSet(set) {
			const item = this.dex.items.get(set.item);
			if (item.id === 'dynamaxband' && !item.megaStone?.[this.dex.species.get(set.species).name]) {
				return [`${set.name || set.species} can't hold the Dynamax Band: only Pokémon with a G-Max forme can.`];
			}
		},
	},
};
