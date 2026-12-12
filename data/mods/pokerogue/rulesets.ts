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

/** The species a Pokémon will be once it's on the field (the Dynamax Band Gigantamaxes it on switch-in) */
function upcomingSpecies(battle: Battle, pokemon: Pokemon): Species {
	const gmax = pokemon.getItem().id === 'dynamaxband' &&
		pokemon.getItem().megaStone?.[pokemon.baseSpecies.name];
	return gmax ? battle.dex.species.get(gmax) : pokemon.species;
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
	pokeroguepassives: {
		effectType: 'Rule',
		name: 'Pokerogue Passives',
		desc: "Each Pok&eacute;mon also has its Pokerogue passive ability, always active.",
		onBegin() {
			this.add('rule', 'Pokerogue Passives: Each Pokémon also has its Pokerogue passive ability');
		},
		onBeforeSwitchIn(pokemon) {
			updatePassive(this, pokemon, upcomingSpecies(this, pokemon), false);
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
};
