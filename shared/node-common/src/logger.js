const pino = require('pino');
const createLogger = (name) => pino({ name, level: process.env.LOG_LEVEL || 'info' });
module.exports = { createLogger };
