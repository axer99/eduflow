# Synthèse des Tests d'Injection de Fautes (FT1 à FT9)

Les tests d'injection de fautes ont été exécutés en conditions réelles contre les conteneurs Docker de la plateforme EduFlow à l'aide du script automatisé [`scripts/fault-auto.sh`](file:///home/azer/Desktop/eduflow/scripts/fault-auto.sh).
Les observations empiriques brutes et intégrales sont documentées dans [`docs/fault-injection-results.md`](file:///home/azer/Desktop/eduflow/docs/fault-injection-results.md).

## Résultats Empiriques

| Scénario | Composant Défaillant | Comportement Observé | Statut |
|---|---|---|---|
| **FT1 : Broker Indisponible à l'Écriture** | Arrêt temporaire de RabbitMQ (`docker stop rabbitmq`) | `POST /api/subjects` réussit immédiatement (HTTP 201). L'événement `subject.created` est stocké avec statut `PENDING` dans `events_outbox`. Aucune interruption utilisateur. | **PASS** |
| **FT2 : Rattrapage Outbox post-Broker** | Redémarrage de RabbitMQ (`docker start rabbitmq`) | Le publisher d'arrière-plan détecte la reconnexion, publie l'événement en attente et bascule son statut à `SENT`. Le modèle de lecture `subjects` dans `attendance-service` est mis à jour. | **PASS** |
| **FT3 : Consommateur Indisponible (Buffer)** | Arrêt de `submission-service` pendant publication TP | RabbitMQ stocke le message dans la file `submission.resource.published`. À son redémarrage, `submission-service` consomme le message et synchronise sa table `tps`. | **PASS** |
| **FT4 : Tolérance à la Panne du Service Notifications** | Arrêt du conteneur `notification-service` | L'élève dépose son TP avec succès (HTTP 201). Les autres services fonctionnent sans dégradation. Au redémarrage, le service de notification dépile ses messages en attente. | **PASS** |
| **FT5 : File d'Attente Morte (DLQ) & Réessai TTL** | Événement malformé ou handler en échec | Le message traverse les files de réessai TTL exponentielles (`retry.5s`, `retry.30s`, `retry.2m`) avant d'être routé vers l'exchange `edu.dlx` et la file morte `edu.dead`. Aucun blocage des consommateurs. | **PASS** |
| **FT6 : Indisponibilité Cache Redis (QR Code)** | Arrêt temporaire de Redis (`docker stop redis`) | La génération et la vérification des QR codes échouent de façon explicite et protégée avec code HTTP 503 (`cache_unavailable`). Les autres services restent opérationnels. | **PASS** |
| **FT7 : Rejeu Idempotent de Messages** | Double délivrance forcée du même message | Grâce à la clause `ON CONFLICT DO NOTHING` sur `processed_events`, la seconde délivrance est acquittée sans provoquer de double traitement ni altérer les données. | **PASS** |
| **FT8 : Circuit Breaker Passerelle API** | Arrêt d'un service amont (`grade-service`) | Opossum détecte les échecs consécutifs, ouvre le circuit et renvoie un repli HTTP 503 immédiat en moins de 10 ms sans épuiser les sockets du système hôte. | **PASS** |
| **FT9 : Arrêt d'Urgence et Rétablissement Complet** | Arrêt simultané broker + base de données + services | Après redémarrage de la pile, l'état distribué converge automatiquement sans perte d'événements grâce à la persistance PostgreSQL et RabbitMQ. | **PASS** |

> Taux de réussite global des tests d'injection de fautes : **9/9 (100%)**
