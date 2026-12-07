// Called by the status page: POST { loadId, name, note }

const { loadState, saveState, postGroupMe, pad } = require('../lib/store');

function clean(value, max) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const loadId = Number(body.loadId);
  const name = clean(body.name, 40);
  const note = clean(body.note, 200);

  if (!Number.isInteger(loadId)) return res.status(400).json({ error: 'Missing load number.' });
  if (!name) return res.status(400).json({ error: 'Add your name to claim this load.' });

  try {
    const state = await loadState();
    const load = state.loads.find((l) => l.id === loadId);
    if (!load) return res.status(404).json({ error: 'That load is no longer in the log.' });
    if (load.claim) {
      return res.status(409).json({ error: `Already claimed by ${load.claim.name}.` });
    }

    load.claim = { name, note, at: Date.now() };
    await saveState(state);

    const text = note
      ? `${name} claimed Washer load #${pad(load.id)} with the message: "${note}"`
      : `${name} claimed Washer load #${pad(load.id)}.`;
    await postGroupMe(text);

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not save that. Try again.' });
  }
};
