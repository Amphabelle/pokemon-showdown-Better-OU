/**
 * Better OU: commands for password-protected names
 * (see server/better-ou-accounts.ts).
 *
 * Only active when the server runs without the official login server
 * (Config.noguestsecurity, i.e. --no-security).
 */
import { Utils } from '../../lib';
import * as Accounts from '../better-ou-accounts';

function checkEnabled() {
	if (!Config.noguestsecurity) {
		throw new Chat.ErrorMessage(`Ce serveur utilise la connexion officielle de Pokémon Showdown.`);
	}
}

export const commands: Chat.ChatCommands = {
	bouregister: 'register',
	register(target, room, user) {
		checkEnabled();
		if (!target) return this.parse('/help register');
		if (!user.named || user.id.startsWith('guest')) {
			throw new Chat.ErrorMessage(`Choisissez d'abord un pseudo (bouton "Choose name" en haut à droite).`);
		}
		if (Accounts.isRegistered(user.id)) {
			throw new Chat.ErrorMessage(`Le pseudo ${user.name} a déjà un mot de passe. Pour le changer : /changepassword ancien, nouveau`);
		}
		const problem = Accounts.passwordProblem(target);
		if (problem) throw new Chat.ErrorMessage(problem);
		const name = user.name;
		void Accounts.setPassword(user.id, name, target).then(() => {
			if (user.id === toID(name)) {
				user.forceRename(name, true);
				user.send(Accounts.createSession(user.id));
			}
			user.popup(
				`Le pseudo ${name} est maintenant protégé.\n\n` +
				`À la prochaine connexion, le site demandera ce mot de passe quand vous choisirez ce pseudo. ` +
				`Notez-le bien : un admin peut le réinitialiser avec /resetpassword si vous l'oubliez.`
			);
		}, err => {
			Monitor.crashlog(err, 'Better OU /register');
			user.popup(`Le mot de passe n'a pas pu être enregistré, réessayez plus tard.`);
		});
	},
	registerhelp: [
		`/register [mot de passe] - Protège votre pseudo actuel par un mot de passe (6 caractères minimum).`,
	],

	changepass: 'changepassword',
	changepassword(target, room, user) {
		checkEnabled();
		if (!Accounts.isRegistered(user.id)) {
			throw new Chat.ErrorMessage(`Votre pseudo n'a pas de mot de passe. Utilisez /register [mot de passe].`);
		}
		if (!user.registered) {
			throw new Chat.ErrorMessage(`Connectez-vous d'abord avec votre mot de passe.`);
		}
		const [oldPassword, newPassword] = Utils.splitFirst(target, ',').map(part => part.trim());
		if (!oldPassword || !newPassword) return this.parse('/help changepassword');
		const problem = Accounts.passwordProblem(newPassword);
		if (problem) throw new Chat.ErrorMessage(problem);
		const userid = user.id;
		void Accounts.checkPassword(userid, oldPassword).then(async ok => {
			if (!ok) return user.popup(`L'ancien mot de passe est incorrect.`);
			await Accounts.setPassword(userid, user.name, newPassword);
			if (user.id === userid) user.send(Accounts.createSession(userid));
			user.popup(`Mot de passe changé. Les autres appareils devront le retaper.`);
		}).catch(err => {
			Monitor.crashlog(err, 'Better OU /changepassword');
			user.popup(`Le mot de passe n'a pas pu être changé, réessayez plus tard.`);
		});
	},
	changepasswordhelp: [
		`/changepassword [ancien], [nouveau] - Change le mot de passe de votre pseudo.`,
	],

	// sent by the client when clicking "Log out": forget this device
	bouforget(target, room, user) {
		const [userid, key] = Utils.splitFirst(target, ',').map(part => part.trim());
		if (!userid || !key || !Config.noguestsecurity) return;
		try {
			Accounts.removeSession(toID(userid), key);
		} catch {}
	},

	unregister: 'resetpassword',
	resetpassword(target, room, user) {
		checkEnabled();
		this.checkCan('bypassall');
		const userid = toID(target);
		if (!userid) return this.parse('/help resetpassword');
		if (!Accounts.removeAccount(userid)) {
			throw new Chat.ErrorMessage(`${userid} n'a pas de mot de passe.`);
		}
		this.globalModlog('BOU RESETPASSWORD', userid);
		this.sendReply(`Le mot de passe de ${userid} a été supprimé : la personne peut refaire /register.`);
	},
	resetpasswordhelp: [
		`/resetpassword [pseudo] - Supprime le mot de passe d'un pseudo (il redevient libre). Requires: ~`,
	],
};
