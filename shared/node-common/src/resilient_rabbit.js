/**
 * Resilient RabbitMQ Publisher & Dead-Letter Setup
 * Propagates traceparent and correlation IDs into AMQP headers
 */
const amqp = require('amqplib');

async function setupResilientExchanges(channel, mainExchange, dlxExchange = 'eduflow.dlx') {
  // Declare Dead Letter Exchange
  await channel.assertExchange(dlxExchange, 'topic', { durable: true });

  // Main exchange with default dead-letter routing
  await channel.assertExchange(mainExchange, 'topic', {
    durable: true,
    alternateExchange: dlxExchange
  });
}

function publishTracedEvent(channel, exchange, routingKey, payload, context = {}) {
  const headers = {
    'x-correlation-id': context.correlationId || null,
    'traceparent': context.traceparent || null,
    'x-timestamp': new Date().toISOString()
  };

  const buffer = Buffer.from(JSON.stringify(payload));
  return channel.publish(exchange, routingKey, buffer, {
    persistent: true,
    headers
  });
}

module.exports = {
  setupResilientExchanges,
  publishTracedEvent
};
