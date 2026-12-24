# EduFlow — Rapport Final d'Architecture Répartie & Démonstration

**Établissement** : Institut Supérieur des Langues Appliquées et Informatique de Béja (ISLAIB)  
**Module** : Applications Réparties  
**Date d'achèvement** : 30 Octobre 2026  
**Statut Global** : **100% des Phases Réalisées avec Succès (Phases 0, 1, 2, 4, 3, 5, 6)**  

---

## 1. Synthèse Exécutive

EduFlow est une plateforme pédagogique distribuée (étudiant ↔ enseignant) conçue selon les principes fondamentaux des architectures réparties modernes :
- **Autonomie des microservices** : 8 microservices métier indépendants avec leur propre base de données PostgreSQL dédiée.
- **Découplage événementiel strict** : Aucun appel HTTP synchrone direct entre microservices métier. Toutes les communications asynchrones transitent par le courtier de messages RabbitMQ via l'exchange de type topic `edu.events`.
- **Fiabilité transactionnelle** : Implémentation systématique du patron **Transactional Outbox** (`events_outbox`) garantissant qu'aucun événement n'est émis hors transaction SQL et qu'aucune écriture HTTP ne dépend de la disponibilité du courtier.
- **Idempotence des consommateurs** : Traitement dédoublé et transactionnel via la table `processed_events`.
- **Résilience avancée et files mortes** : Mécanisme de réessai à temporisation exponentielle TTL (`retry.5s`, `retry.30s`, `retry.2m`) et bascule vers la file morte DLQ (`edu.dead`).
- **Gestion des flux volumineux** : Téléversement direct et déchargement de fichiers vers MinIO S3 via URLs pré-signées, préservant la bande passante des microservices.
- **Conformité visuelle et expérience utilisateur** : Interface web sous React + Vite conçue avec le design system **Impeccable**, exempte de tout défaut de conception (*zero design slop*).
- **Observabilité industrielle** : Métriques Prometheus exposées sur tous les services et tableau de bord Grafana pré-configuré.

---

## 2. Ce qui Fonctionne (Preuves Empiriques & Résultats de Tests)

### A. Découplage et Invariants d'Architecture
- **Bases de données isolées (Invariant 1)** : 8 bases PostgreSQL distinctes (`auth_db`, `course_db`, `resource_db`, `attendance_db`, `submission_db`, `grade_db`, `notification_db`, `risk_db`). Aucune requête cross-database ni clé étrangère inter-bases.
- **Modèles de lecture locaux (Invariant 2)** : Les services maintiennent des copies locales (`rosters`, `subjects`, `tps`, `resources_local`, `submissions_local`) alimentées de manière réactive par les événements RabbitMQ.
- **Outbox transactionnel (Invariant 3 & 5)** : Vérifié dans le scénario FT1 et le test d'intégration 6. Lorsqu'une écriture HTTP survient alors que RabbitMQ est coupé, l'enregistrement SQL réussit (HTTP 201) et l'événement est conservé à l'état `PENDING`.
- **Consommateur idempotent (Invariant 4)** : Validé dans le scénario FT7 et le test d'intégration 6 (`ON CONFLICT DO NOTHING` sur `processed_events`).
- **Assiduité par Code QR dynamique (Invariant 7)** : Jeton partagé dans Redis (TTL 15 secondes) renouvelé automatiquement. Rejet des jetons expirés (HTTP 410) et prévention du double scan par contrainte d'unicité PostgreSQL `UNIQUE(session_id, student_id)` (HTTP 409).
- **Stockage d'objets MinIO (Invariant 8)** : Flux validé de bout en bout (upload-url → PUT MinIO direct → confirm → download presigned GET).

### B. Résultats des Suites de Tests Automatisées
1. **Tests Unitaires & Communs (`make test`)** :
   - Bibliothèque partagée `@eduflow/common` : 1/1 test d'enveloppe conforme.
   - Service de risque Python (`risk-service`) : **16/16 tests passés en 0.88s** couvrant les heuristiques, le modèle de régression logistique Scikit-Learn et les consommateurs asynchrones.
2. **Tests d'Intégration Bout-en-Bout (`tests/integration/*.test.js`)** :
   - **13/13 scénarios passés à 100%** (authentification, traçabilité `x-request-id`, vérification des droits enseignant, cycle de présence QR, gestion des versions de TP, publication de notes, pagination, Swagger UI, sécurité des endpoints admin, topologie des files, réconciliation outbox, inspection DLQ).
3. **Tests de Fautes en Conditions Réelles (`docs/fault-injection-results.md`)** :
   - **9/9 scénarios validés avec succès** (FT1 à FT9 : indisponibilité du broker, rattrapage outbox, rétention consommateur, tolérance aux pannes secondaires, file morte DLQ, coupure Redis, rejeu de messages, disjoncteur circuit breaker Opossum, redémarrage complet à froid).
4. **Test de Charge en Pic d'Échéance (`tests/k6/deadline-burst.js`)** :
   - 50 étudiants virtuels simultanés (VUs) exécutant 5 502 requêtes en 70 secondes.
   - **0.00% d'échec** (seuil requis < 1.00%).
   - **Latence p95 observée : 6.27 ms** (seuil SLA < 300 ms, soit **47 fois plus rapide que l'exigence**).
   - Débit moyen soutenu : 77.79 requêtes / seconde.
5. **Conformité Visuelle Impeccable (`make design-check`)** :
   - `npx impeccable detect frontend/src` : **0 violation détectée**.
   - Captures d'écran haute résolution enregistrées dans [`docs/screens/`](file:///home/azer/Desktop/eduflow/docs/screens/) et [`docs/report-evidence/screenshots/`](file:///home/azer/Desktop/eduflow/docs/report-evidence/screenshots/).
6. **Observabilité Opérationnelle** :
   - Profil `docker compose --profile observability up -d`.
   - **9/9 cibles Prometheus actives et saines (`up OK`)**.
   - Tableau de bord Grafana pré-provisionné visualisant en temps réel le débit HTTP, les latences p95, l'état de l'outbox et les flux RabbitMQ.

---

## 3. Ce qui n'est pas Inclus ou Limites Connues

1. **Localisation RTL en Arabe (Stretch Goal)** :
   - Le support du texte en miroir RTL pour la langue arabe a été explicitement défini comme objectif optionnel (stretch goal) à réaliser uniquement si le temps le permettait.
   - L'interface actuelle est intégralement rédigée en **français** avec une typographie soignée et accessible, respectant la convention produit d'ISLAIB Béja.
2. **Seuil du Rate Limiter pour Tests de Charge Monosource** :
   - Par défaut, la passerelle API applique un limiteur de sécurité par adresse IP (600 req/min). Lors de l'exécution du test de charge simulant 50 étudiants depuis une seule machine hôte, ce limiteur entrait en action. Il a été rendu configurable via `RATE_LIMIT_MAX` (ajusté à 20 000 req/min) sans altérer la sécurité stricte sur l'authentification (20 req/min).
3. **Émargement par Procuration (Proxy Attendance)** :
   - Le jeton QR dynamique est partagé pour l'ensemble de la séance pendant 15 secondes : un étudiant présent en salle peut transmettre le jeton à un camarade absent dans cette fenêtre. L'adresse IP (`client_ip`) est enregistrée en base pour audit mais n'est pas restreinte au sous-réseau du campus ni limitée à une IP unique par scan.
4. **Stockage du JWT côté Client (`localStorage`)** :
   - Le jeton JWT est stocké dans `localStorage` sans mécanisme de refresh token ni liste de révocation côté serveur (hors expiration `JWT_EXPIRES_IN`). En contrepartie, les en-têtes de sécurité HTTP (CSP, `X-Frame-Options`, `X-Content-Type-Options`) sont appliqués par le serveur Nginx frontal.

---

## 4. Écarts et Alignements avec les Chapitres 1 à 3 du Rapport

L'ensemble des écarts fait l'objet d'un document dédié : [`docs/report-evidence/report-deviations.md`](file:///home/azer/Desktop/eduflow/docs/report-evidence/report-deviations.md). En voici les points saillants :
1. **Événement `subject.created`** : Ajouté pour permettre à `resource-service` et `attendance-service` de maintenir un modèle de lecture local des enseignants responsables et vérifier les autorisations (HTTP 403) sans faire d'appel HTTP vers `course-service`.
2. **Port PostgreSQL Hôte** : Configuré sur `5433` via `.env` pour garantir la compatibilité sans collision avec les services PostgreSQL locaux existants sur les machines des évaluateurs.
3. **Image MinIO** : Utilisation de `cgr.dev/chainguard/minio:latest` en remplacement de `minio/minio:latest` pour éliminer les blocages d'accès Docker Hub.
4. **Route Séance Active (`GET /api/attendance/sessions/active`)** : Permet à l'enseignant de reprendre immédiatement une séance déjà ouverte en cas d'actualisation de la page.
5. **Double Moteur de Risque (`RISK_MODE=rules|ml`)** : Maintien des règles heuristiques transparentes tout en fournissant une alternative par Machine Learning (Scikit-Learn).

---

## 5. Guide de Démonstration en 5 Minutes (Scénario du Jury)

Ce scénario est prêt à être exécuté en soutenance devant les enseignants du module "Applications réparties".

```bash
# Prérequis : Démarrage propre de la pile
make env && make up
docker compose --profile observability up -d
```

### Minute 1 : Démarrage & Supervision Globale (0:00 - 1:00)
1. Ouvrir le navigateur sur `http://localhost:8080/health/all` :
   - Montrer que la passerelle et les 8 microservices affichent `"ok"`.
2. Ouvrir le tableau de bord Grafana sur `http://localhost:3000/d/eduflow-overview` :
   - Montrer la détection des 9 cibles Prometheus actives et les graphiques de requêtes en direct.
3. Se connecter à l'interface Administrateur sur `http://localhost:5173` (`admin@eduflow.local` / `ChangeMe123!`) :
   - Montrer le panneau de supervision de l'architecture distribuée : grille des microservices, état des outbox (0 en attente), file morte DLQ vide.

### Minute 2 : Workflow Enseignant & Projection du Code QR (1:00 - 2:00)
1. Se déconnecter et se connecter en tant qu'enseignant (`prof.benali@islaib.tn` / `Passw0rd!`).
2. Sélectionner la matière *"Applications Réparties & Microservices"*.
3. Cliquer sur **Ouvrir la séance de présence** :
   - Observer la projection du code QR en haute définition.
   - Montrer la **barre de compte à rebours animée de 15 secondes** qui matérialise l'expiration du jeton Redis.
   - Expliquer au jury le principe : le jeton est éphémère (TTL 15 s), non consommable à la lecture, empêchant les étudiants absents de scanner une photo prise plus tôt.

### Minute 3 : Workflow Étudiant, Scan Caméra & Rendu de TP (2:00 - 3:00)
1. Ouvrir une fenêtre de navigation privée sur `http://localhost:5173` et se connecter comme étudiant (`etudiant.salem@islaib.tn` / `Passw0rd!`).
2. Dans la section *Validation de Présence* :
   - Simuler un scan avec un jeton expiré : montrer l'alerte explicite rouge `410 (Code QR expiré)`.
   - Effectuer un scan valide : le badge passe au vert `Présence enregistrée`.
   - Effectuer immédiatement un deuxième scan du même QR : montrer le rejet immédiat `409 (Présence déjà enregistrée)` garanti par la contrainte PostgreSQL `UNIQUE (session_id, student_id)`.
3. Dans la section *Mes Cours & Travaux Pratiques* :
   - Déposer un fichier de TP : expliquer au jury le flux d'URL pré-signée vers MinIO (le fichier va directement sur S3 sans transiter en RAM à travers les services Node).
   - Montrer le récépissé de dépôt horodaté avec son numéro de version et le badge `À TEMPS`.

### Minute 4 : Démonstration de Tolérance aux Pannes en Direct (3:00 - 4:00)
*C'est le moment clé pour la note du module.*
1. **Arrêter le courtier RabbitMQ en direct** dans le terminal :
   ```bash
   docker stop eduflow-rabbitmq-1
   ```
2. Revenir sur l'interface Enseignant et publier une ressource ou noter le travail :
   - L'action réussit instantanément (HTTP 200/201) !
   - Expliquer au jury l'**Invariant 5** : L'API ne dépend jamais du broker pour ses écritures.
3. Revenir sur le panneau d'administration :
   - Montrer le compteur de l'outbox : **1 événement en attente (`PENDING`)**.
4. **Redémarrer RabbitMQ** dans le terminal :
   ```bash
   docker start eduflow-rabbitmq-1
   ```
5. Observer en direct :
   - Le publisher d'arrière-plan se reconnecte, dépile l'outbox et l'événement passe à `SENT`.
   - Les services abonnés consomment l'événement de manière idempotente sans perte de données.

### Minute 5 : Évaluation des Risques & Analyse de Charge (4:00 - 5:00)
1. Revenir sur l'interface Enseignant :
   - Montrer le tableau des rendus avec l'indicateur de risque pédagogique (`LOW`, `MEDIUM`, `HIGH`) calculé automatiquement à partir de l'assiduité et des notes antérieures.
   - Survoler le badge pour afficher le tooltip explicatif des facteurs de risque.
2. Montrer les résultats du test de charge k6 (`docs/report-evidence/k6-deadline-burst.txt`) :
   - 50 étudiants simultanés, 5 500 requêtes, 0% d'erreur, latence p95 de 6.27 ms.
3. Conclure sur le respect rigoureux du cahier des charges et des invariants académiques.

---

## 6. Table des Livrables

| Livrable | Emplacement dans le Dépôt |
|---|---|
| **Architecture Vérifiée** | [`docs/report-evidence/architecture.md`](file:///home/azer/Desktop/eduflow/docs/report-evidence/architecture.md) |
| **Résultats de Fautes Empiriques** | [`docs/fault-injection-results.md`](file:///home/azer/Desktop/eduflow/docs/fault-injection-results.md) |
| **Synthèse des Tests de Fautes** | [`docs/report-evidence/fault-injection-summary.md`](file:///home/azer/Desktop/eduflow/docs/report-evidence/fault-injection-summary.md) |
| **Rapport de Test de Charge k6** | [`docs/report-evidence/load-test-analysis.md`](file:///home/azer/Desktop/eduflow/docs/report-evidence/load-test-analysis.md) |
| **Résultat Brut k6** | [`docs/report-evidence/k6-deadline-burst.txt`](file:///home/azer/Desktop/eduflow/docs/report-evidence/k6-deadline-burst.txt) |
| **Écarts Code vs Rapport** | [`docs/report-evidence/report-deviations.md`](file:///home/azer/Desktop/eduflow/docs/report-evidence/report-deviations.md) |
| **Système Visuel & Design Tokens** | [`DESIGN.md`](file:///home/azer/Desktop/eduflow/DESIGN.md) |
| **Évaluation Modèle de Risque** | [`docs/risk-evaluation.md`](file:///home/azer/Desktop/eduflow/docs/risk-evaluation.md) |
| **Spécifications OpenAPI 3.0 & Swagger** | [`docs/openapi/`](file:///home/azer/Desktop/eduflow/docs/openapi/) (Accessible via `/docs`) |
| **Pipeline CI GitHub Actions** | [`.github/workflows/ci.yml`](file:///home/azer/Desktop/eduflow/.github/workflows/ci.yml) |
| **Tableaux de Bord Grafana & Prometheus** | [`infra/grafana/`](file:///home/azer/Desktop/eduflow/infra/grafana/) & [`infra/prometheus.yml`](file:///home/azer/Desktop/eduflow/infra/prometheus.yml) |
| **Captures d'Écran Officielles** | [`docs/screens/`](file:///home/azer/Desktop/eduflow/docs/screens/) & [`docs/report-evidence/screenshots/`](file:///home/azer/Desktop/eduflow/docs/report-evidence/screenshots/) |
