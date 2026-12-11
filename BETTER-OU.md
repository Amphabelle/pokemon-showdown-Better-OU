# Better OU (B.O.U.)

Ce fork ajoute le format **[Gen 9] Better OU** (et ses tiers inférieurs Better UU, RU, NU, PU et ZU) : National Dex où chaque Pokémon reçoit de nouveaux talents et capacités, d'après le [B.O.U. File](https://docs.google.com/spreadsheets/d/1rWDL59Ha99FaNdQn5bL03-ba23OsB8NYL_87PiFStp8/edit).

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
| Teambuilder qui affiche les changements | `client/` (patch de l'interface) |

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

La banlist n'est pas synchronisée automatiquement : modifie la liste dans `config/formats.ts` (format « [Gen 9] Better OU »).

## Héberger le serveur gratuitement (Oracle Cloud Always Free)

1. Crée un compte sur https://www.oracle.com/cloud/free/ (une carte bancaire est demandée pour vérifier l'identité ; rien n'est débité tant qu'on reste sur les ressources « Always Free »).
2. Crée une instance **Ampere A1** (shape `VM.Standard.A1.Flex`, 1 OCPU / 6 Go suffisent) sous **Ubuntu**, et télécharge la clé SSH.
3. Dans *Networking > Virtual Cloud Network > Security List*, ajoute une règle d'entrée TCP sur le port **8000** (source `0.0.0.0/0`).
4. Connecte-toi en SSH puis :
   ```
   sudo iptables -I INPUT -p tcp --dport 8000 -j ACCEPT && sudo netfilter-persistent save
   curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt-get install -y nodejs git
   git clone https://github.com/Amphabelle/pokemon-showdown-Better-OU.git && cd pokemon-showdown-Better-OU
   npm install && node build
   sudo npm install -g pm2 && pm2 start pokemon-showdown --name showdown -- start 8000 && pm2 save && pm2 startup
   ```
5. Ouvre `http://IP_DU_SERVEUR:8000` : le client Showdown se connecte à ton serveur, le format est dans la section « Better OU ».
6. Pour te donner les droits d'admin, crée `config/usergroups.csv` avec la ligne `tonpseudo,&` puis `pm2 restart showdown`.

Mettre à jour le serveur : `git pull && node build && pm2 restart showdown`.

Note : Oracle peut récupérer une instance gratuite jugée inactive (CPU, réseau et mémoire sous 20 % pendant 7 jours).
