# Better OU (B.O.U.)

Ce fork ajoute le format **[Gen 9] BOU** (Better OU, avec ses tiers inférieurs BUU, BRU, BNU, BPU et BZU) : National Dex où chaque Pokémon reçoit de nouveaux talents et capacités, d'après le [B.O.U. File](https://docs.google.com/spreadsheets/d/1rWDL59Ha99FaNdQn5bL03-ba23OsB8NYL_87PiFStp8/edit).

## Ce qui est implémenté

| Règle de la feuille | Où |
| --- | --- |
| Nouveaux talents, capacités et « Legacy » de l'onglet *Tiering & Boosts* | `data/mods/betterou/boosts.ts` (généré), appliqué par `data/mods/betterou/scripts.ts` |
| Capacités données à tous (Hidden Power, Return, Frustration, Protect, Rest, Substitute, Toxic, Facade, Sleep Talk, Tera Blast, Natural Gift) | `scripts.ts` |
| Tous les Pokémon qui apprennent Hail apprennent Snowscape | `scripts.ts` |
| Legacy : Pokémon, capacités, talents et objets « Past / Future / Unobtainable / LGPE / Legends » autorisés, incompatibilités d'event supprimées | `scripts.ts` |
| Les Méga gardent leur talent officiel, leurs boosts vont à la forme de base | générateur |
| Cases ❌ : capacité interdite pour ce Pokémon (ou sa Méga si elle tient la Méga-Gemme) | `config/formats.ts` (`onValidateSet`) |
| Dry Pass : Baton Pass ne transmet rien | `data/mods/betterou/moves.ts` |
| Banlist et clauses de l'onglet *Banlist*, unban de l'Eevium Z | `config/formats.ts` |
| Better UU / RU / NU / PU / ZU : mêmes règles, avec les tiers B.O.U. supérieurs (et leurs BL) bannis | `config/formats.ts` |
| Teambuilder qui affiche les changements | dépôt du client [Amphabelle/pokemon-showdown-client-bou](https://github.com/Amphabelle/pokemon-showdown-client-bou) (branche `better-ou`, voir `client/README.md`) |

## Mise à jour automatique depuis la feuille

Le serveur vérifie la feuille toutes les 10 minutes. Si l'onglet *Tiering & Boosts* a changé, il régénère le mod, se recompile et recharge les formats **sans redémarrer** : les combats en cours continuent, les nouveaux utilisent les nouvelles données. Un admin peut forcer la vérification avec `/betterousync`.

Réglages dans `config/config.js` (tous facultatifs) :

```js
exports.betterousync = {
	sheet: 'https://docs.google.com/spreadsheets/d/.../edit', // une autre copie de la feuille (par défaut : celle du B.O.U.)
	intervalMinutes: 10, // 0 pour désactiver
	clientPath: '/home/ubuntu/pokemon-showdown-client', // pour mettre aussi à jour le Teambuilder
};
```

La feuille doit être partagée en « Tous les utilisateurs disposant du lien : Lecteur ».

## Mettre à jour à la main après un changement de la feuille

```
node build
node tools/better-ou/sync-sheet.js
node build
```

Le script télécharge l'onglet *Tiering & Boosts*, régénère `boosts.ts` et liste les cases qu'il n'a pas pu reconnaître.
Si le téléchargement échoue, exporte l'onglet en CSV (Fichier > Télécharger > CSV) et lance `node tools/better-ou/sync-sheet.js chemin/vers/le.csv`.

La banlist (onglet Banlist : Pokémon, objets, « X on every Pokémon ») est synchronisée automatiquement comme le reste. Les « -X » de la Challenge Command (onglet Rules) sont aussi bannis. Les clauses restent réglées dans `config/formats.ts`, alignées sur la Challenge Command.

## Héberger le serveur gratuitement

Les versions sont compilées par GitHub (workflow « Better OU build ») et le serveur télécharge le résultat : les mises à jour prennent une à deux minutes même sur une petite VM. Tout est automatisé par `tools/better-ou/install-server.sh` : swap, Node.js 22, serveur (synchronisé avec la feuille toutes les 10 minutes), Teambuilder Better OU, HTTPS gratuit (Let's Encrypt via Caddy) sur `https://IP-AVEC-TIRETS.sslip.io/`, pare-feu du système, réglages mémoire pour les petites VM, et services qui redémarrent tout seuls. Le script marche sur Ubuntu/Debian, x86 ou ARM, lancé en SSH ou comme script de démarrage de la VM.

Commande (dans le terminal SSH de la VM) :
```
curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/install-server.sh | bash
```
Options : `DOMAIN=bou.mondomaine.fr` pour un vrai nom de domaine, `NO_HTTPS=1` pour rester en http sur le port 80 (à mettre devant `bash`, par ex. `... | DOMAIN=bou.mondomaine.fr bash`).

### Oracle Cloud Always Free (recommandé : plus de mémoire)

1. *Compute > Instances > Create instance* : image **Canonical Ubuntu 24.04**, shape **VM.Standard.A1.Flex** (Ampere, 1 OCPU / 6 Go suffisent), adresse IPv4 publique attribuée, télécharge la clé SSH.
2. Toujours dans le formulaire : *Show advanced options > Management > Initialization script*, choisis *Paste cloud-init script* et colle :
   ```
   #!/bin/bash
   curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/install-server.sh | bash
   ```
3. Crée l'instance, puis dans *Networking > Virtual cloud networks > (ton VCN) > Security Lists > Default Security List*, ajoute deux règles d'entrée : source `0.0.0.0/0`, TCP, ports **80** et **443**.
4. Attends 30 à 60 minutes (journal : `/var/log/better-ou-install.log` sur la VM), puis ouvre `https://IP-AVEC-TIRETS.sslip.io/` (ex. `https://141-147-10-20.sslip.io/`).

### Google Cloud (e2-micro gratuite)

1. VM **e2-micro** dans **us-central1** (ou us-west1 / us-east1), image Ubuntu 24.04 LTS x86/64 ou Debian, **disque persistant standard de 30 Go**, trafic HTTP et HTTPS autorisés. L'estimation de prix affichée n'inclut pas la remise gratuite.
2. Le script peut être collé dans *Gestion > Automatisation > Script de démarrage* à la création, ou lancé ensuite par le bouton **SSH**.
3. Avec 1 Go de RAM, le serveur tourne avec seulement 3 processus (réglé automatiquement).

### Ensuite

- Choisir son pseudo : `/trn TonPseudo,0,` dans le chat.
- Mises à jour automatiques : toutes les 15 minutes, le serveur vérifie la branche `better-ou` des deux dépôts (serveur et [client](https://github.com/Amphabelle/pokemon-showdown-client-bou)) sur GitHub et installe tout seul la nouvelle version, compilée par le workflow « Better OU build » du dépôt qui a changé (`tools/better-ou/build-release.sh`) (timer `better-ou-update`, journal : `journalctl -u better-ou-update`).
- Mise à jour rapide du serveur (sans recompiler l'interface) : `curl -fsSL https://raw.githubusercontent.com/Amphabelle/pokemon-showdown-Better-OU/better-ou/tools/better-ou/update-server.sh | bash`
- Journaux : `journalctl -u better-ou -f`.
- Comme le serveur tourne sans la connexion officielle (`--no-security`), les pseudos ne sont pas protégés : ne donne pas de rang dans `config/usergroups.csv`.
- `tools/better-ou/enable-https.sh` ajoute le HTTPS à une ancienne installation qui ne l'avait pas.

Note : Oracle peut récupérer une instance gratuite jugée inactive (CPU, réseau et mémoire sous 20 % pendant 7 jours).

## Autres formats

- **[Gen 9] National Dex Champions [Tera + ZMoves]** (Tournament Tiers) : National Dex classique, mais la Téracristallisation est autorisée en plus des Méga-Évolutions et des capacités Z. Un Pokémon qui tient une Méga-Gemme ou un Cristal Z ne peut pas téracristalliser.
- **[Gen 9] Twin Gambit** (Tournament Tiers) : 2 contre 2 à 4 joueurs avec les 6 Pokémon de chaque équipe, National Dex avec Téracristallisation, capacités Z et Méga-Évolutions (sans les changements du BOU). Règles : Sleep Moves Clause, Baton Pass Stat Clause, Species Reveal Clause, No Freeze Mod, Tera Type Preview, Terapagos Terastallization Clause ; bannis : ND Uber, ND AG, Berserk Gene, Arena Trap, Booster Energy, Last Respects, Hidden Power, King's Rock, Moody, Shadow Tag, Quick Claw, Shed Tail, Razor Fang, Assist, Dynamic Punch, Zippy Zap, Terrain Extender, Damp Rock, Light Clay. Pour lancer un match : défie un joueur dans ce format, puis dans la salle du combat tape `/addplayer Pseudo, p3` (ton coéquipier) et `/addplayer Pseudo, p4` (le coéquipier adverse).

Dans le BOU (et ses tiers inférieurs), les attaques ont les propriétés de Pokémon Champions (précision, puissance, effets, PP plafonnés à 20), par exemple Make It Rain : 95 % de précision et -2 en Attaque Spéciale.

## Pseudos protégés et admins

Le serveur tourne sans le serveur de connexion officiel (`--no-security`), donc il gère ses propres mots de passe (`server/better-ou-accounts.ts`, stockés hachés dans `config/better-ou-accounts.json`, que les mises à jour ne touchent pas).

- `/register MOTDEPASSE` : protège le pseudo qu'on utilise (6 caractères minimum). Ensuite, choisir ce pseudo ouvre une fenêtre qui demande le mot de passe.
- Le site se souvient de la connexion (une clé gardée 60 jours dans le navigateur, pas le mot de passe lui-même). Cliquer sur *Log out* efface cette clé : le mot de passe sera redemandé.
- `/changepassword ANCIEN, NOUVEAU` : change son mot de passe (les autres appareils devront le retaper).
- `/resetpassword PSEUDO` (admin ~) : supprime le mot de passe d'un pseudo (en cas d'oubli).
- Seuls les pseudos protégés comptent comme « enregistrés » : les rangs globaux (~ & @ % +) ne s'appliquent qu'à eux, et un pseudo du staff sans mot de passe est refusé.

Premier admin, depuis le terminal SSH du serveur (sans redémarrage) :

```
cd ~/pokemon-showdown-Better-OU && bash tools/better-ou/make-admin.sh PSEUDO
```

Ensuite, un admin peut nommer les autres directement sur le site avec `/globalpromote PSEUDO, ~` (ou `&`, `@`, `%`, `+`), toujours pour des pseudos déjà protégés.

## Pokerogue OU

Aussi « [Gen 9] Pokerogue VGC » : mêmes Pokémon et changements (passifs, Dynamax Band, règles « Pokerogue Passives » et « Pokerogue Dynamax Band » de data/mods/pokerogue/rulesets.ts), règles VGC (Flat Rules : doubles, 6 choisis 4, niveau 50, Item Clause), les Restricted Legendary et les Mythiques sont bannis.

Format « [Gen 9] Pokerogue OU » (section Pokerogue, sous Tournament Tiers), mod `data/mods/pokerogue` :

- Seuls les Pokémon de [Pokerogue](https://github.com/pagefaultgames/pokerogue) sont autorisés, avec leurs stats, types, talents et movepools de Pokerogue (attaques par niveau, CT et les 4 attaques œuf de leur starter). Les fusions ne sont pas encore gérées.
- Tiers : Uber (les Uber de National Dex ou de [Gen 9 Champions] National Dex, leurs formes G-Max, et Eternatus-Eternamax ; les AG restent AG), OU (Pokémon complètement évolués ou sans évolution), NFE (stades intermédiaires), LC (bases qui évoluent). Uber et AG sont bannis de Pokerogue OU.
- Objet **Dynamax Band** (sprite de Pokerogue) : un Pokémon qui a une forme Gigamax peut se Gigamaxer avec un bouton « Gigantamax » (le bouton de la Méga, une Méga ou un Gigamax par équipe) et le reste jusqu'à la fin, comme une Méga-Évolution (stats, PV compris, et talent de sa forme G-Max de Pokerogue ; il garde le même pourcentage de PV ; pas d'attaques Max). Le Dynamax n'existe pas.
- Un Pokémon dont le passif (ou celui de sa Méga / forme G-Max) est Arena Trap, Shadow Tag, Moody ou Wonder Guard est classé Uber (donc banni en Pokerogue OU).
- **Talents passifs** de Pokerogue (règle « Pokerogue Passives ») : chaque Pokémon a en plus son talent passif, toujours actif (comme les talents innés de Pokébilities). Il change avec chaque changement de forme (Méga, G-Max, Cherrim, etc.) : par exemple Cherrim (passif Drought en forme de base, Chlorophyll en forme Ensoleillée) qui revient à sa forme de base relance Drought comme à son entrée. Quand Cloud Nine / Air Lock disparaît (Méga-Évolution, sortie), les talents qui dépendent de la météo (Protosynthesis, etc.) réagissent de nouveau. Il est affiché dans le teambuilder (une section « Passive » non sélectionnable sous « Hidden Ability », et entre parenthèses dans la liste des Pokémon ; la recherche par talent trouve aussi les passifs) et dans l'infobulle en combat.
- Comme dans les tiers Champions : attaques modifiées par Pokémon Champions (précision, puissance, effets, descriptions), PP de Champions (20 PP au plus, pas de PP Up) et système de points de stats (66 au total, 32 par stat, IV à 31). Pokerogue OU utilise « Level Clause Mod » (stats selon le niveau, comme [Gen 9 Champions] National Dex), Pokerogue VGC est au niveau 50.
- Dans le teambuilder, on choisit la forme G-Max (ex. Venusaur-Gmax) comme une Méga : ses stats s'affichent, le Dynamax Band est mis automatiquement, et la liste des talents montre ceux de la forme de base avec « Will be X after Gigantamaxing ». Seuls les Pokémon qui ont une forme G-Max peuvent tenir le Dynamax Band, et un Pokémon Gigamaxé ne peut pas Téracristaliser (comme une Méga).
- Règles : celles de [Gen 9 Champions] National Dex (Standard NatDex, Sleep Moves Clause, Z-Move Clause, même banlist), mais la Téracristallisation est autorisée.
- Les données viennent de `data/mods/pokerogue/data.ts`, généré par `tools/pokerogue/import.js` depuis le dépôt de Pokerogue :

```
git clone --depth 1 https://github.com/pagefaultgames/pokerogue.git /tmp/pokerogue
node build && node tools/pokerogue/import.js /tmp/pokerogue
```

## Replays

Comme sur le serveur officiel : le bouton « Upload and share replay » enregistre le replay et donne un lien `https://<site>/replays/<id>`. Le site des replays officiel (`replay.pokemonshowdown.com` du dépôt du client : recherche par joueur(s) et format, tri par classement, replays récents, lecteur) est servi à `/replays/` par `tools/better-ou/serve-client.py`, avec les données de notre client (BOU, Pokerogue).

- Le serveur écrit chaque replay dans `logs/replays/ID.json` ; `tools/better-ou/replay_db.py` les range dans la base SQLite `logs/replays.db` et répond à la même API que le serveur officiel (`/api/replays/search`, `/api/replays/recent`, `/ID.json`, `/ID.log`, `/ID.inputlog`, `/search.json`). Les données brutes sont aussi à `/replays/ID.log` (log complet en `text/plain; charset=utf-8`, sans connexion ; 404 si le replay n'existe pas ; `-MOTDEPASSEpw` à la fin de l'id pour un replay privé).
- Pas de connexion sur le site des replays : un replay privé s'ouvre seulement avec son lien (avec mot de passe), et les replays ne peuvent pas être modifiés depuis le site.
- Activé par défaut quand le serveur tourne en `--no-security` (option `localreplays` dans la config).
