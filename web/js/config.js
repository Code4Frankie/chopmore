// Change the live address with: node scripts/set-api.mjs https://your-api.onrender.com
const LIVE_API = 'https://chopmore.onrender.com';
const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);
export const API = isLocal ? 'http://localhost:4000' : LIVE_API;
