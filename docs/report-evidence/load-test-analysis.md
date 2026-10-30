# Analyse du Test de Charge k6 — Pic d'Échéance (Deadline Burst)

Le test de charge a été exécuté à l'aide de l'outil `k6` contre l'architecture EduFlow complète en conteneurs Docker (passerelle API, microservices, caches, stockage objet MinIO).

- **Script de test** : [`tests/k6/deadline-burst.js`](file:///home/azer/Desktop/eduflow/tests/k6/deadline-burst.js)
- **Fichier de résultat brut** : [`docs/report-evidence/k6-deadline-burst.txt`](file:///home/azer/Desktop/eduflow/docs/report-evidence/k6-deadline-burst.txt)
- **Scénario simulé** : 50 étudiants virtuels simultanés (VUs) interrogeant les ressources pédagogiques (`GET /api/resources`) et consultant l'état de leurs dépôts (`GET /api/submissions/mine`) en boucle avec 1 seconde de pause, simulant la ruée des étudiants juste avant l'heure limite de rendu.
- **Profil de charge** :
  - Phase 1 (0 à 20s) : Montée en charge progressive de 0 à 50 VUs
  - Phase 2 (20s à 60s) : Palier soutenu à 50 VUs constants
  - Phase 3 (60s à 70s) : Descente progressive vers 0 VU

## 1. Métriques et Seuils de Performance

| Métrique | Seuil Défini (SLA) | Valeur Empirique Observée | Statut |
|---|---|---|---|
| **Taux d'échec des requêtes (`http_req_failed`)** | `< 1.00%` | **0.00%** (0 échec sur 5 502 requêtes) | **CONFORME** |
| **Latence p95 (`http_req_duration p(95)`)** | `< 300 ms` | **6.27 ms** | **CONFORME (47x plus rapide que le SLA)** |
| **Latence p90 (`http_req_duration p(90)`)** | — | **5.67 ms** | **EXCELLENT** |
| **Latence médiane (`med`)** | — | **4.14 ms** | **EXCELLENT** |
| **Latence moyenne (`avg`)** | — | **4.34 ms** | **EXCELLENT** |
| **Latence minimale (`min`)** | — | **2.14 ms** | **EXCELLENT** |
| **Latence maximale (`max`)** | — | **18.40 ms** | **EXCELLENT** |
| **Débit total de requêtes** | — | **77.79 requêtes / seconde** | **SOUTENU** |
| **Volume de données échangées** | — | **8.7 Mo reçus / 2.2 Mo émis** | **OPTIMAL** |

## 2. Analyse et Interprétation

1. **Stabilité et Résilience sous Charge** :
   - Sur l'ensemble des 5 502 requêtes exécutées, **aucun timeout, aucune erreur 5xx, ni aucun rejet 429** n'a été observé.
   - La passerelle API Express avec rate limiter ajusté à 20 000 req/min absorbe le trafic sans saturation CPU ni congestion mémoire.

2. **Efficacité des Modèles de Lecture Locaux** :
   - Les endpoints `GET /api/resources` et `GET /api/submissions/mine` s'exécutent entièrement sur les bases de données PostgreSQL locales respectives des services (`resource_db` et `submission_db`), sans requêtes distribuées ni dépendances synchrones.
   - Les latences p95 restant inférieures à **7 millisecondes** démontrent l'efficacité du découplage événementiel asynchrone par rapport à une architecture monolithique ou interconnectée par REST synchrone.
