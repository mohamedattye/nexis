# NEXIS — saisie de courses depuis WhatsApp (prototype isolé)

**Statut : code préparé, NON connecté à WhatsApp et NON déployé en production.**

Ce connecteur reçoit les messages entrants de Twilio WhatsApp (texte ou note vocale), extrait les champs d'une course, puis renvoie un récapitulatif. **Il n'enregistre une course dans `public.trips` qu'après réponse `OUI 123456`** depuis le numéro d'origine. `NON 123456` annule le brouillon. Un message incomplet n'est jamais enregistré.

## Sécurité et isolation
- Service Node.js à héberger séparément de l'application statique NEXIS (jamais mettre les secrets dans `app.js` ou GitHub).
- N'accepter que la signature Twilio correcte ET les numéros expéditeurs explicitement autorisés.
- Stocker les brouillons dans `public.whatsapp_trip_drafts` (RLS activée, aucun droit `anon`/`authenticated`; accès backend service_role seulement).
- Utiliser le jeton de soumission unique déjà présent sur `public.trips` contre les doublons.
- Ne pas réutiliser le module local de suivi de flotte : il n'est pas synchronisé avec Supabase.
- Le moteur de transcription et d'extraction fait des erreurs. Revoir systématiquement les informations avant `OUI`.
- Les notes vocales et le texte transcrit sont envoyés à l'API de reconnaissance/transcription ; informer les personnes concernées des traitements de données.
- Les webhooks renvoient un accusé immédiatement ; le traitement continue dans le processus. Pour des volumes réels, ajouter une file durable et un mécanisme de reprise, et tester les réponses WhatsApp hors fenêtre de conversation (modèles approuvés selon les règles du fournisseur).

## Variables Render à définir **dans le tableau de bord**, jamais ici
- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- `TWILIO_WHATSAPP_FROM` : ex. `whatsapp:+...` (numéro WhatsApp Twilio activé)
- `WHATSAPP_ALLOWED_SENDERS` : liste exacte séparée par virgules (ex. `whatsapp:+221...`)
- `PUBLIC_BASE_URL` : URL HTTPS publique réelle du service Node, sans slash final
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` : secret backend uniquement
- `OPENAI_API_KEY`
- optionnels : `OPENAI_TEXT_MODEL`, `OPENAI_AUDIO_MODEL`, `PORT`

## Mise en place contrôlée (à réaliser après vérification)
1. Conserver la sauvegarde SQL et JSON déjà créée, et vérifier la disponibilité d'un rollback.
2. Déployer sur une **base de TEST** la migration `001_whatsapp_trip_drafts.sql`, jamais directement en production pendant le prototypage.
3. Créer un service **web Node.js** séparé sur Render, avec root directory `integrations/whatsapp`, build command `npm install` et start command `npm start` ; installer un lockfile vérifié avant le déploiement définitif.
4. Entrer les secrets dans le tableau de bord Render de ce service.
5. Configurer dans la Sandbox WhatsApp Twilio le webhook POST `https://<service>/webhooks/twilio/whatsapp`.
6. Tester via un **numéro autorisé** avec une course fictive, un audio, un `NON`, un `OUI`, une répétition de `OUI`, et une personne non autorisée. Vérifier l'absence de doublons.
7. Après tests et approbation de l'utilisateur, pointer le service vers le vrai Supabase NEXIS en conservant la confirmation obligatoire.

## Format de saisie recommandé
« Course du 22 décembre, AB-333-HF, client Kirène, chargement Diamniadio, livraison Dakar, 175000 francs. »

Pour les données non comprises, renvoyer une nouvelle description complète avant de confirmer. Actuellement la correction d'un seul champ par dialogue n'est pas implémentée. La première version est volontairement limitée pour éviter les insertions ambiguës.

## À ne pas faire
Ne pas désactiver la RLS sur `trips`, ne pas exposer la clé `service_role` dans le navigateur, ne pas remplacer le backend ou l'application NEXIS actuelle, ne pas installer une connexion Twilio sur la production sans test isolé.
