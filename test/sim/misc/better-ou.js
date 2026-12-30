'use strict';

const assert = require('./../../assert');
const common = require('./../../common');
const { Dex } = require('../../../dist/sim/dex');
const { TeamValidator } = require('../../../dist/sim/team-validator');

let battle;

const bou = (...teams) => common.createBattle({ formatid: 'gen9bou@@@!Team Preview' }, teams);

describe('Better OU', () => {
	afterEach(() => {
		battle?.destroy();
		battle = null;
	});

	it('should take every ability, item and status change of Pokémon Champions', () => {
		const mod = Dex.mod('betterou');
		const champions = Dex.mod('champions');
		assert.equal(mod.data.Abilities.regenerator.onSwitchOut, champions.data.Abilities.regenerator.onSwitchOut);
		assert.equal(mod.data.Abilities.unseenfist.onHitProtect, champions.data.Abilities.unseenfist.onHitProtect);
		assert.equal(mod.data.Items.ejectbutton.onAfterMoveSecondary, champions.data.Items.ejectbutton.onAfterMoveSecondary);
		assert.equal(mod.data.Conditions.slp.onStart, champions.data.Conditions.slp.onStart);
		assert.equal(mod.text.get(mod.abilities.get('stalwart')).desc, champions.text.get(champions.abilities.get('stalwart')).desc);
	});

	it('should show Regenerator when it heals', () => {
		battle = bou([
			{ species: 'slowbro', ability: 'regenerator', moves: ['sleeptalk'] },
			{ species: 'pikachu', moves: ['sleeptalk'] },
		], [{ species: 'snorlax', moves: ['seismictoss'] }]);
		battle.makeChoices();
		battle.makeChoices('switch 2', 'auto');
		assert(battle.log.some(line => line.includes('[from] ability: Regenerator')));
	});

	it('should still allow Terastallization', () => {
		battle = bou([{ species: 'pikachu', moves: ['sleeptalk'], teraType: 'Water' }], [{ species: 'snorlax', moves: ['sleeptalk'] }]);
		battle.makeChoices('move sleeptalk terastallize', 'auto');
		assert.equal(battle.p1.active[0].terastallized, 'Water');
	});

	it('should let any Pokémon use the abilities of Ogerpon, Greninja, Pecharunt and Terapagos', () => {
		battle = bou([
			{ species: 'pikachu', ability: 'embodyaspectteal', moves: ['closecombat'] },
		], [
			{ species: 'blissey', ability: 'terashell', evs: { hp: 32 }, moves: ['sleeptalk'] },
		]);
		assert.statStage(battle.p1.active[0], 'spe', 1);
		battle.makeChoices();
		assert(battle.log.some(line => line.includes('ability: Tera Shell')));
		battle.destroy();

		battle = bou([
			{ species: 'gengar', ability: 'poisonpuppeteer', moves: ['toxic'] },
		], [{ species: 'snorlax', moves: ['sleeptalk'] }]);
		battle.makeChoices();
		assert(battle.p2.active[0].volatiles['confusion']);
		battle.destroy();

		battle = bou([
			{ species: 'pikachu', ability: 'battlebond', moves: ['tackle'] },
		], [{ species: 'caterpie', level: 1, moves: ['sleeptalk'] }, { species: 'snorlax', moves: ['sleeptalk'] }]);
		battle.makeChoices();
		assert.statStage(battle.p1.active[0], 'atk', 1);
		battle.destroy();

		battle = bou([
			{ species: 'pelipper', ability: 'teraformzero', moves: ['raindance', 'sleeptalk'], teraType: 'Water' },
		], [{ species: 'snorlax', moves: ['sleeptalk'] }]);
		battle.makeChoices();
		assert(battle.field.isWeather('raindance'));
		battle.makeChoices('move sleeptalk terastallize', 'auto');
		assert.equal(battle.field.weather, '');
	});

	it('should not mix the movepools of both Meowstic formes', () => {
		const validator = TeamValidator.get('gen9bou');
		const learns = (species, move) => !validator.validateTeam([
			{ species, ability: 'Infiltrator', moves: [move], nature: 'Serious', evs: { hp: 1 }, level: 100 },
		]);
		assert(learns('Meowstic', 'stealthrock'));
		assert.false(learns('Meowstic-F', 'stealthrock'));
		assert(learns('Meowstic-F', 'earthpower'));
		assert.false(learns('Meowstic', 'earthpower'));
	});
});

describe('Better OU: formes with their own row on the sheet', () => {
	const { NewMoves, NewAbilities } = require('../../../dist/data/mods/betterou/boosts');
	const dex = Dex.mod('betterou');
	const validator = TeamValidator.get('gen9bou');
	const learns = (name, move) => {
		const species = dex.species.get(name);
		return !validator.checkCanLearn(dex.moves.get(move), species, validator.allSources(species), { species: species.name, level: 100 });
	};

	it('should not get the moves added on the row of their base forme', () => {
		const official = TeamValidator.get('gen9nationaldex');
		let checked = 0;
		for (const [base, forme] of [
			['hoopa', 'hoopaunbound'], ['landorus', 'landorustherian'], ['rotom', 'rotomwash'], ['silvally', 'silvallyfairy'],
			['oricorio', 'oricoriosensu'], ['ogerpon', 'ogerponwellspring'], ['zygarde', 'zygarde10'], ['darmanitan', 'darmanitanzen'],
		]) {
			for (const move of NewMoves[forme]) assert(learns(forme, move), `${forme} should learn ${move}`);
			const species = official.dex.species.get(forme);
			for (const move of NewMoves[base]) {
				assert(learns(base, move), `${base} should learn ${move}`);
				if (NewMoves[forme].includes(move)) continue;
				if (!official.checkCanLearn(official.dex.moves.get(move), species, official.allSources(species), { species: species.name, level: 100 })) continue;
				assert.false(learns(forme, move), `${forme} should not learn ${move}`);
				checked++;
			}
		}
		assert(checked > 0);
	});

	it('should give the row of Gourgeist to all its sizes', () => {
		for (const size of ['gourgeistsmall', 'gourgeistlarge', 'gourgeistsuper']) {
			for (const move of NewMoves.gourgeist) assert(learns(size, move), `${size} should learn ${move}`);
			const abilities = Object.values(dex.species.get(size).abilities);
			for (const ability of NewAbilities.gourgeist) assert(abilities.includes(ability), `${size} should have ${ability}`);
		}
	});
});

describe('Twin Gambit: tiers and bans of the sheet', () => {
	const { Tiers, Banlist } = require('../../../dist/data/mods/twingambit/tiers');
	const dex = Dex.mod('twingambit');
	const validator = TeamValidator.get('gen9twingambit');
	const validate = (name, item = '') => {
		const species = dex.species.get(name);
		return validator.validateTeam([{
			species: species.name, ability: dex.species.get(species.isMega ? species.baseSpecies : name).abilities[0],
			item: species.requiredItem || item, moves: ['protect'], nature: 'Serious', evs: { hp: 1 }, level: 100,
		}]);
	};

	it('should give the letter of the sheet to its Pokémon, and Uber to the banned ones', () => {
		for (const id in Tiers) assert.equal(dex.species.get(id).tier, Tiers[id], id);
		const banned = Banlist.map(name => dex.species.get(name.replace(/-Base$/, ''))).filter(species => species.exists);
		assert(banned.length > 0);
		for (const species of banned) {
			assert.equal(species.tier, 'Uber', species.name);
			assert.false(species.id in Tiers, species.name);
		}
	});

	it('should allow the Pokémon of the sheet, new Mega Evolutions included, and refuse the banned ones', () => {
		assert.equal(validate('Heatran-Mega'), null);
		assert.equal(validate('Dragonite'), null);
		assert(validate('Mewtwo'));
		assert(validate('Rayquaza'));
	});

	it('should give the moves learned in Pokémon Champions to the formes too', () => {
		for (const format of ['gen9bou', 'gen9twingambit']) {
			assert.equal(TeamValidator.get(format).validateTeam([{
				species: 'Gourgeist-Super', ability: 'Pickup', moves: ['selfdestruct'], nature: 'Serious', evs: { hp: 1 }, level: 100,
			}]), null, format);
		}
	});
});

for (const [name, format, isMulti] of [['Better OU', 'gen9bou', false], ['Twin Gambit', 'gen9twingambit', true]]) {
	describe(`${name}: Pokémon Champions mechanics`, () => {
		afterEach(() => {
			battle?.destroy();
			battle = null;
		});

		const target = isMulti ? ' 1' : '';
		const allies = isMulti ? ['auto', 'auto'] : [];
		const create = (...teams) => {
			// 4 players: the allies do nothing
			if (isMulti) teams.push([{ species: 'magikarp', moves: ['sleeptalk'] }], [{ species: 'magikarp', moves: ['sleeptalk'] }]);
			battle = common.createBattle({ formatid: format }, teams);
			battle.makeChoices(); // team preview
		};

		it('should use Stat Points and the PP of Champions, and allow Terastallization', () => {
			create([
				{ species: 'snorlax', moves: ['tackle'], evs: { atk: 32 }, nature: 'Serious', teraType: 'Fire' },
			], [{ species: 'blissey', moves: ['sleeptalk'] }]);
			const snorlax = battle.p1.active[0];
			assert.equal(snorlax.storedStats.atk, 319); // like 252 EVs
			assert.equal(snorlax.moveSlots[0].maxpp, 20);
			assert(snorlax.canTerastallize);
			const validator = TeamValidator.get(format);
			const set = {
				species: 'Snorlax', ability: 'Immunity', moves: ['tackle'], nature: 'Serious', level: 100, evs: { atk: 32, hp: 32, spd: 2 },
			};
			assert.equal(validator.validateTeam([{ ...set, evs: { ...set.evs } }]), null);
			assert(validator.validateTeam([{ ...set, evs: { atk: 252, hp: 252, spd: 4 } }]));
		});

		it('should have No Full Para Mod', () => {
			create([{ species: 'snorlax', moves: ['sleeptalk'] }], [{ species: 'blissey', moves: ['sleeptalk'] }]);
			battle.p1.active[0].setStatus('par');
			for (let i = 0; i < 30; i++) battle.makeChoices();
			assert.false(battle.log.some(line => line.startsWith('|cant|') && line.endsWith('|par')));
		});

		it('should let a pivoting move switch out when it activates Eject Button', () => {
			create([
				{ species: 'scizor', moves: ['uturn'] }, { species: 'pikachu', moves: ['sleeptalk'] },
			], [
				{ species: 'snorlax', item: 'ejectbutton', moves: ['sleeptalk'] }, { species: 'blissey', moves: ['sleeptalk'] },
			]);
			battle.makeChoices(`move uturn${target}`, 'auto', ...allies);
			assert.equal(battle.p1.requestState, 'switch');
			battle.choose('p1', 'switch 2');
			battle.choose('p2', 'switch 2');
			assert.species(battle.p1.active[0], 'Pikachu');
			assert.species(battle.p2.active[0], 'Blissey');
		});

		for (const move of ['rapidspin', 'knockoff']) {
			it(`should apply ${move} when the user faints to Rocky Helmet`, () => {
				create([
					{ species: 'sandslash', moves: [move] }, { species: 'pikachu', moves: ['sleeptalk'] },
				], [{ species: 'snorlax', item: 'rockyhelmet', moves: ['sleeptalk'] }]);
				battle.p1.active[0].hp = 1;
				battle.p1.addSideCondition('stealthrock', battle.p2.active[0]);
				battle.makeChoices(`move ${move}${target}`, 'auto', ...allies);
				assert.fainted(battle.p1.active[0]);
				if (move === 'rapidspin') assert.false(battle.p1.sideConditions['stealthrock']);
				else assert.false.holdsItem(battle.p2.active[0]);
			});
		}
	});
}
