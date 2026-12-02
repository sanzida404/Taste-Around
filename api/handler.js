// Vercel rewrites send the existing API and auth URLs through this stable function route.
const { vercelHandler } = require('../server.js');

module.exports = (req, res) => {
  const requestUrl = new URL(req.url, 'https://taste-around.invalid');
  const route = requestUrl.searchParams.get('route');
  if (route) {
    requestUrl.searchParams.delete('route');
    const pathname = route.startsWith('/') ? route : `/${route}`;
    req.url = `${pathname}${requestUrl.search}`;
  }
  return vercelHandler(req, res);
};
