// Catch-all Vercel Function for the existing /api/* and rewritten /auth/* routes.
const { vercelHandler } = require('../server.js');

module.exports = vercelHandler;
