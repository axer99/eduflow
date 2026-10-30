# Écarts et Précisions entre l'Implémentation et le Rapport Écrit (Chapitres 1 à 3)

Ce document répertorie de manière transparente et exhaustive toutes les nuances, ajustements techniques et compléments apportés lors de l'implémentation par rapport aux spécifications initiales des chapitres 1 à 3 du rapport académique de projet (ISLAIB Béja).

---

### 1. Port Hôte PostgreSQL (`POSTGRES_PORT=5433`)
- **Spécification initiale (Rapport)** : Suppose que PostgreSQL s'exécute sur le port standard de l'hôte `5432:5432`.
- **Réalité de l'implémentation** : Afin d'éviter un conflit de port fatal si un service PostgreSQL tourne déjà sur la machine hôte (`address already in use`), le port hôte exposé est configurable via la variable `.env` `POSTGRES_PORT=5433`. Les microservices communiquent entre eux à l'intérieur du réseau Docker sur `postgres:5432`.
- **Action recommandée pour le rapport** : Mentionner dans le chapitre 3 (Déploiement) l'usage de la variable d'environnement `POSTGRES_PORT` pour la portabilité.

---

### 2. Image Docker MinIO (`cgr.dev/chainguard/minio:latest`)
- **Spécification initiale (Rapport)** : Référençait l'image officielle Docker Hub `minio/minio:latest`.
- **Réalité de l'implémentation** : Docker Hub appliquant désormais des restrictions strictes de quotas et des erreurs d'accès sur `minio/minio`, l'image a été remplacée par l'image sécurisée Chainguard `cgr.dev/chainguard/minio:latest`.
- **Action recommandée pour le rapport** : Mettre à jour la directive d'image dans la documentation de déploiement.

---

### 3. Introduction de l'Événement `subject.created`
- **Spécification initiale (Rapport)** : Les chapitres 1 et 2 mentionnaient `roster.updated` mais ne précisaient pas comment les services `resource-service` et `attendance-service` connaissaient l'enseignant responsable d'une matière pour vérifier les droits.
- **Réalité de l'implémentation** : Pour respecter rigoureusement l'**Invariant 2** (aucun appel HTTP direct entre services métier) et l'**Invariant 1** (pas de jointures SQL inter-bases), `course-service` émet un événement `subject.created` lors de la création d'une matière. `resource-service` et `attendance-service` maintiennent une table locale `subjects (id, teacher_id, name)` et peuvent ainsi vérifier immédiatement la propriété (HTTP 403 `not_subject_owner`).
- **Action recommandée pour le rapport** : Intégrer `subject.created` dans le catalogue des événements du chapitre 2.

---

### 4. Récupération de la Séance Active (`GET /api/attendance/sessions/active`)
- **Spécification initiale (Rapport)** : Seul l'endpoint `POST /api/attendance/sessions` était décrit, renvoyant HTTP 409 si une séance est déjà ouverte.
- **Réalité de l'implémentation** : Si l'enseignant rafraîchit son navigateur en plein cours, `POST /api/attendance/sessions` échouait avec un conflit 409 sans lui redonner l'identifiant de la séance en cours. L'endpoint `GET /api/attendance/sessions/active?subjectId=` a été ajouté pour permettre à l'interface enseignant de reprendre automatiquement la projection du QR code existant.
- **Action recommandée pour le rapport** : Ajouter cet endpoint dans la table des routes HTTP du chapitre 2.

---

### 5. Harmonisation de la Propriété de Note (`value` vs `grade`)
- **Spécification initiale (Rapport)** : Le rapport alternait entre le mot `grade` et `value`.
- **Réalité de l'implémentation** : L'API et l'événement `grade.published` utilisent uniformément `value` (nombre flottant de 0 à 20) pour la note individuelle, et `average` pour la moyenne générale de l'étudiant.
- **Action recommandée pour le rapport** : Unifier le vocabulaire du rapport sur `value` pour être rigoureusement conforme aux schémas JSON et OpenAPI.

---

### 6. Seuil du Limiteur de Requêtes Passerelle (`RATE_LIMIT_MAX`)
- **Spécification initiale (Rapport)** : Mentionnait un rate limiter de sécurité contre les attaques par déni de service.
- **Réalité de l'implémentation** : Le seuil par défaut fixé à 600 requêtes/minute bloquait les tests de charge simulant 50 étudiants simultanés générant 80 req/s. Le paramètre `RATE_LIMIT_MAX` (20 000 req/min) a été introduit pour concilier protection anti-bruteforce sur `/api/auth/login` (limité à 20 req/min) et absorption des pics d'échéance.
- **Action recommandée pour le rapport** : Documenter la double stratégie de rate-limiting (stricte sur l'authentification, élastique sur les routes de consultation).

---

### 7. Double Moteur du Service de Risque (`RISK_MODE=rules|ml`)
- **Spécification initiale (Rapport)** : Décrivait un système heuristique explicable.
- **Réalité de l'implémentation** : Le système heuristique basé sur des règles déterministes a été conservé comme référence explicable (`app/scoring.py`). Un mode apprentissage automatique (`app/ml_scoring.py`) basé sur une régression logistique Scikit-Learn entraînée sur un jeu de données synthétique (`risk-service/data/synthetic_students.csv`) a été ajouté, piloté par la variable `RISK_MODE`.
- **Action recommandée pour le rapport** : Mettre en valeur cette comparaison heuristique vs ML dans le chapitre 3 comme preuve de conception modulaire.
