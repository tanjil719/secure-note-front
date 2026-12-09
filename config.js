// Backend base URL (no trailing slash). Overwritten at deploy time by build-config.sh
// when the API_BASE_URL environment variable is set on Vercel.
window.APP_CONFIG = { API_BASE_URL: 'http://localhost:3000' };
