// Shared helpers: database access (Upstash Redis over HTTPS), GroupMe posting, formatting.

const DB_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const DB_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const KEY = 'washer:state';
const MAX_LOADS = 200;
const TIMEZONE = process.env.TIMEZONE || 'America/New_York';

async function redis(command) {
  if (!DB_URL || !DB_TOKEN) {
    throw new Error('Database environment variables are missing.');
  }
  const res = await fetch(DB_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${DB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(json.error || 'Database error');
  return json.result;
}

function emptyState() {
  return { running: false, runningSince: null, lastSeen: null, nextLoad: 1, loads: [] };
}

async function loadState() {
  const raw = await redis(['GET', KEY]);
  return raw ? JSON.parse(raw) : emptyState();
}

async function saveState(state) {
  if (state.loads.length > MAX_LOADS) state.loads = state.loads.slice(-MAX_LOADS);
  await redis(['SET', KEY, JSON.stringify(state)]);
}

// Returns true if GroupMe accepted the message. Problems are written to the Vercel logs.
async function postGroupMe(text) {
  const botId = process.env.GROUPME_BOT_ID;
  if (!botId) {
    console.error('GROUPME_BOT_ID is not set, so no GroupMe message was sent.');
    return false;
  }
  try {
    const res = await fetch('https://api.groupme.com/v3/bots/post', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bot_id: botId, text }),
    });
    if (!res.ok) {
      console.error('GroupMe rejected the message:', res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error('GroupMe post failed:', err);
    return false;
  }
}

// 9:53PM style, in the house's time zone.
function formatTime(ms) {
  return new Date(ms)
    .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TIMEZONE })
    .replace(/\s/g, '');
}

function pad(n) {
  return String(n).padStart(4, '0');
}

function siteOrigin(req) {
  return process.env.SITE_URL || `https://${req.headers.host}`;
}

module.exports = { loadState, saveState, postGroupMe, formatTime, pad, siteOrigin };
