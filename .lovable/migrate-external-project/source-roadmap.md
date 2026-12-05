# Importation de ylb63

- [x] Inspecter et importer le code, les pages et les fichiers existants sans refonte.
- [x] Installer uniquement les dépendances présentes dans le dépôt et conserver les versions de plateforme.
- [x] Conserver Lovable AI et la clé gérée du projet.
- [x] Vérifier la compilation automatique et le démarrage (écran Aura d’origine, sans erreur).
- [x] Relier le projet de données existant — Supabase YLB connecté, tables et stockage consultés.
- [ ] Vérifier les comptes, données, fichiers et services externes — vérification par l’utilisateur requise, session Supabase externe inaccessible à l’assistant.

## Ajustements Guny

- [x] Aligner le choix Sol de Guny sur GPT-6.1 Sol sans changer les autres applications.
- [x] Exclure explicitement Guny du thème du Laboratoire.
- [x] Vérifier les ajustements et les tests de non-régression — 245 tests réussis, compilation automatique OK ; génération réelle connectée non vérifiable sans session.

## SKY Chuck — Supabase Vault

- [x] Adapter le chiffrement et tous les appels SKY Chuck sans toucher à AgentWebSky ni ajouter de dépendances.
- [x] Vérifier les tests du chiffrement et la compilation automatique — 6 tests réussis, compilation OK, aucun changement AgentWebSky.
- [ ] Restreindre les fonctions chk_* au serveur — correctif SQL à exécuter par l’utilisateur.
- [ ] Vérifier l’enregistrement et l’utilisation d’une connexion réelle — session Supabase externe inaccessible à l’assistant ; essai à faire par l’utilisateur.

## Corrections Calendar et Smart Teams

- [x] Normaliser les dates Calendar en conservant l’heure locale, accepter une date seule à 09:00 et vérifier les entrées invalides.
- [x] Réserver le raisonnement forcé aux modèles Sol, sans le forcer pour Luna ou Astra.
- [x] Dériver le catalogue des agents du Laboratoire et actualiser les modèles de repli Smart Teams.
- [x] Vérifier les régressions ciblées et la compilation automatique — 39 tests réussis, compilation OK.
- [ ] Vérifier Calendar et les agents avec les services connectés — session Supabase externe inaccessible à l’assistant ; essais à faire par l’utilisateur.

## Outils du Laboratoire — phases 1 et 2

- [ ] Ajouter les outils SkyLynk et SKY Chuck, avec validation, cloisonnement et secrets exclusivement serveur.
- [ ] Protéger les écritures du registre partagé, Google et des runners autonomes par une déduplication durable ; ne jamais rejouer une issue incertaine.
- [ ] Renforcer Guny, SkyQRCode, Sendy et les missions Smart Teams sans modifier l’interface ni les signatures existantes.
- [ ] Préparer et appliquer les protections SQL au Supabase connecté lorsque l’accès le permet.
- [ ] Exécuter les tests ciblés et de régression, vérifier la compilation et préciser les vérifications connectées restantes.
