# EduFlow — Architecture Vérifiée du Système Réparti

Ce document présente l'architecture distribuée d'EduFlow telle qu'implémentée et validée dans le code source.

## 1. Topologie Globale des Composants

```mermaid
graph TD
  User((Utilisateur / Navigateur)) -->|HTTP / SPA| Frontend[Frontend React + Nginx :5173]
  User -->|HTTP & WebSocket| Gateway[API Gateway Express :8080]
  Frontend -->|Reverse Proxy /api| Gateway

  subgraph "Périmètre Microservices"
    Gateway -->|HTTP Proxy| Auth[auth-service :3001]
    Gateway -->|HTTP Proxy| Course[course-service :3002]
    Gateway -->|HTTP Proxy| Resource[resource-service :3003]
    Gateway -->|HTTP Proxy| Attendance[attendance-service :3004]
    Gateway -->|HTTP Proxy| Submission[submission-service :3005]
    Gateway -->|HTTP Proxy| Grade[grade-service :3006]
    Gateway -->|HTTP & WS| Notification[notification-service :3007]
    Gateway -->|HTTP Proxy| Risk[risk-service FastAPI :8000]
  end

  subgraph "Stockage & Infrastructure Répartie"
    Auth --> DB_Auth[(PostgreSQL auth_db)]
    Course --> DB_Course[(PostgreSQL course_db)]
    Resource --> DB_Resource[(PostgreSQL resource_db)]
    Attendance --> DB_Attendance[(PostgreSQL attendance_db)]
    Attendance --> Redis[(Redis qr_cache :6379)]
    Submission --> DB_Submission[(PostgreSQL submission_db)]
    Grade --> DB_Grade[(PostgreSQL grade_db)]
    Notification --> DB_Notification[(PostgreSQL notification_db)]
    Risk --> DB_Risk[(PostgreSQL risk_db)]
    
    Resource --> MinIO[(MinIO S3 :9000)]
    Submission --> MinIO
    
    Broker{{RabbitMQ Broker :5672<br/>Exchange: edu.events}}
  end

  subgraph "Observabilité"
    Prometheus[Prometheus :9090] -->|Scrape /metrics 5s| Gateway
    Prometheus -->|Scrape /metrics 5s| Auth
    Prometheus -->|Scrape /metrics 5s| Course
    Prometheus -->|Scrape /metrics 5s| Resource
    Prometheus -->|Scrape /metrics 5s| Attendance
    Prometheus -->|Scrape /metrics 5s| Submission
    Prometheus -->|Scrape /metrics 5s| Grade
    Prometheus -->|Scrape /metrics 5s| Notification
    Prometheus -->|Scrape /metrics 5s| Risk
    Grafana[Grafana :3000] -->|Query| Prometheus
  end

  %% Événements Asynchrones
  Course -.->|roster.updated, subject.created| Broker
  Resource -.->|resource.published| Broker
  Attendance -.->|attendance.recorded, attendance.absent| Broker
  Submission -.->|submission.created| Broker
  Grade -.->|grade.published| Broker
  Broker -.->|Consommation Asynchrone Idempotente| Resource
  Broker -.->|Consommation Asynchrone Idempotente| Attendance
  Broker -.->|Consommation Asynchrone Idempotente| Submission
  Broker -.->|Consommation Asynchrone Idempotente| Grade
  Broker -.->|Consommation Asynchrone Idempotente| Notification
  Broker -.->|Consommation Asynchrone Idempotente| Risk
```

## 2. Respect des Invariants d'Architecture Répartie

1. **Une base PostgreSQL par service** :
   - Strictement respecté. Chaque service dispose de sa propre base (`auth_db`, `course_db`, `resource_db`, `attendance_db`, `submission_db`, `grade_db`, `notification_db`, `risk_db`).
   - Aucune requête cross-database, aucun lien direct SQL, aucune clé étrangère inter-bases.

2. **Aucun appel HTTP synchrone direct entre microservices métier** :
   - Tous les flux inter-services passent exclusivement par des événements asynchrones RabbitMQ (exchange `edu.events`, type `topic`).
   - Les services maintiennent des **modèles de lecture locaux** (`rosters`, `subjects`, `tps`, `resources_local`, `submissions_local`).

3. **Transactional Outbox** :
   - Chaque événement est inséré dans `events_outbox` *dans la même transaction SQL* que l'effet métier (`addEvent(client, type, data)`).
   - Un processus d'arrière-plan dédié (`startOutboxPublisher`) lit les enregistrements `PENDING`, les publie à RabbitMQ avec accusé de confirmation, et les marque `SENT`.

4. **Consommateurs Idempotents (`processOnce`)** :
   - Chaque message entrant passe par la table `processed_events` au sein de la transaction SQL locale.
   - En cas de redélivrance ou de duplicate RabbitMQ, le message est acquitté immédiatement sans ré-exécuter l'effet métier.

5. **Indépendance des écritures HTTP vis-à-vis du Broker** :
   - Si RabbitMQ est arrêté, les requêtes HTTP d'écriture (création de matière, publication de TP, scan de présence, dépôt de devoir, notation) réussissent sans aucune erreur HTTP 500, et les événements s'accumulent de manière durable dans `events_outbox`.
