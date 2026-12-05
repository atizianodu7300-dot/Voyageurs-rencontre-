# Voyageurs Rencontres

Site de rencontre sérieux pour les gens du voyage, utilisable depuis le téléphone.

## Ce que fait le site

- Inscription gratuite, réservée aux 18 ans et plus (vérifié à l'inscription et par la base de données)
- Profil : prénom, âge, genre, genre recherché, région, ville, présentation, jusqu'à 4 photos
- Découvrir : profils compatibles, filtres par genre, âge et région
- Coups de cœur, avec « Match » quand c'est réciproque
- Messagerie en temps réel, compteur de messages non lus, conseils de sécurité
- Bloquer et signaler un membre ; page de modération pour l'administrateur (suspendre, classer)
- Masquer son profil, supprimer son compte (profil, photos et messages effacés)
- Abonnement prêt côté base : quand `paywall_enabled` est activé, écrire en premier demande l'abonnement, répondre reste gratuit (gratuit pendant le lancement)

## Technique

- `index.html`, `style.css`, `app.js` : application web, sans compilation
- `config.js` : adresse et clé publique du projet Supabase « Voyageurs Rencontres » (région Paris)
- Sécurité : règles RLS (profils visibles seulement par les membres connectés, blocages respectés, messages privés), photos dans un stockage privé avec liens temporaires
- `cgu.html`, `confidentialite.html` : pages légales (adresse, SIRET et médiateur à compléter)

## Mise en ligne

1. GitHub > Settings > Pages : branche `site-complet`, dossier `/ (root)`
2. Supabase > Authentication > URL Configuration : mettre l'adresse du site dans Site URL et Redirect URLs
