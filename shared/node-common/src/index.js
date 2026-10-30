const path = require('path');
module.exports = {
  ...require('./config'), ...require('./logger'), ...require('./db'), ...require('./auth'),
  ...require('./errors'), ...require('./rabbit'), ...require('./outbox'), ...require('./storage'),
  ...require('./roster'), ...require('./bootstrap'), ...require('./metrics'),
  z: require('zod').z,
  ROSTER_SQL: path.join(__dirname, '..', 'sql', 'roster.sql'),
};
