/*
 * Abilities that are hardcoded for one Pokémon in the official games (Ogerpon, Greninja, Pecharunt, Terapagos).
 * In Better OU they work on every Pokémon, so they can be given to anyone on the 'Tiering and Boosts' sheet.
 */
export const Abilities: import('../../../sim/dex-abilities').ModdedAbilityDataTable = {
	battlebond: {
		inherit: true,
		desc: "This Pokemon's Attack, Special Attack, and Speed are raised by 1 stage if it attacks and knocks out another Pokemon. This effect can only happen once per battle.",
		shortDesc: "After KOing a Pokemon: raises Attack, Sp. Atk, Speed by 1 stage. Once per battle.",
		onSourceAfterFaint(length, target, source, effect) {
			if (source.bondTriggered) return;
			if (effect?.effectType !== 'Move') return;
			if (source.hp && source.side.foePokemonLeft()) {
				this.boost({ atk: 1, spa: 1, spe: 1 }, source, source, this.effect);
				this.add('-activate', source, 'ability: Battle Bond');
				source.bondTriggered = true;
			}
		},
	},
	// Terastallization isn't needed: like the other Abilities of this kind, they work on every switch-in
	embodyaspectcornerstone: {
		inherit: true,
		shortDesc: "On switch-in, this Pokemon's Defense is raised by 1 stage.",
		onStart(pokemon) {
			if (this.effectState.embodied) return;
			this.effectState.embodied = true;
			this.boost({ def: 1 }, pokemon);
		},
	},
	embodyaspecthearthflame: {
		inherit: true,
		shortDesc: "On switch-in, this Pokemon's Attack is raised by 1 stage.",
		onStart(pokemon) {
			if (this.effectState.embodied) return;
			this.effectState.embodied = true;
			this.boost({ atk: 1 }, pokemon);
		},
	},
	embodyaspectteal: {
		inherit: true,
		shortDesc: "On switch-in, this Pokemon's Speed is raised by 1 stage.",
		onStart(pokemon) {
			if (this.effectState.embodied) return;
			this.effectState.embodied = true;
			this.boost({ spe: 1 }, pokemon);
		},
	},
	embodyaspectwellspring: {
		inherit: true,
		shortDesc: "On switch-in, this Pokemon's Special Defense is raised by 1 stage.",
		onStart(pokemon) {
			if (this.effectState.embodied) return;
			this.effectState.embodied = true;
			this.boost({ spd: 1 }, pokemon);
		},
	},
	poisonpuppeteer: {
		inherit: true,
		desc: "If this Pokemon poisons or badly poisons a target with a move, the target also becomes confused.",
		shortDesc: "If this Pokemon poisons a target, the target also becomes confused.",
		onAnyAfterSetStatus(status, target, source, effect) {
			if (source !== this.effectState.target || target === source || effect.effectType !== 'Move') return;
			if (status.id === 'psn' || status.id === 'tox') {
				target.addVolatile('confusion');
			}
		},
	},
	teraformzero: {
		inherit: true,
		desc: "When this Pokemon Terastallizes, the effects of weather and terrain end. This effect can only happen once per battle.",
		shortDesc: "Terastallizing ends the effects of weather and terrain. Once per battle.",
		onAfterTerastallization(pokemon) {
			if (this.field.weather || this.field.terrain) {
				this.add('-ability', pokemon, 'Teraform Zero');
				this.field.clearWeather();
				this.field.clearTerrain();
			}
		},
	},
	terashell: {
		inherit: true,
		// effectiveness implemented in sim/pokemon.ts:Pokemon#runEffectiveness
		desc: "If this Pokemon is at full HP, the effectiveness of attacks against it is changed to 0.5 unless this Pokemon is immune to the move. Multi-hit moves retain the same effectiveness throughout the attack.",
		shortDesc: "If full HP, attacks taken have 0.5× effectiveness unless naturally immune.",
	},
};
