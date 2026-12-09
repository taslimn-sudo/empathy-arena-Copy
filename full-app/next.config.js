/** The Empathy Arena page lives in public/arena.html and is served at the site root. */
module.exports = {
  async rewrites() { return { beforeFiles: [{ source: '/', destination: '/arena.html' }] }; },
  async headers() { return [{ source: '/arena.html', headers: [{ key: 'Cache-Control', value: 'no-cache' }] }]; },
};
