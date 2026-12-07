// Called by the ESP32: POST { type: "started" | "finished" | "ping", ts: <epoch seconds> }
// Requires the header  X-Event-Token: <EVENT_TOKEN>

const { loadState, saveState, postGroupMe, formatTime, pad, siteOrigin } = require('../lib/store');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const expected = process.env.EVENT_TOKEN;
  if (!expected || req.headers['x-event-token'] !== expected) {
    return res.status(401).json({ error: 'Bad token' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const now = Date.now();
  // Trust the board's timestamp only if it is close to the server's clock.
  let ts = Number(body.ts) * 1000;
  if (!Number.isFinite(ts) || Math.abs(ts - now) > 24 * 60 * 60 * 1000) ts = now;

  try {
    const state = await loadState();
    state.lastSeen = now;

    if (body.type === 'started') {
      const open = state.loads.find((l) => !l.finishedAt);

      // The board retries if a request seemed to fail. Don't log the same start twice.
      if (open && Math.abs(open.startedAt - ts) < 2 * 60 * 1000) {
        await saveState(state);
        return res.status(200).json({ ok: true, load: open.id, duplicate: true });
      }

      // If a previous load never reported finishing, close it out.
      if (open) open.finishedAt = ts;

      const load = { id: state.nextLoad, startedAt: ts, finishedAt: null, claim: null };
      state.nextLoad += 1;
      state.loads.push(load);
      state.running = true;
      state.runningSince = ts;
      await saveState(state);

      const posted = await postGroupMe(
        `Washer load #${pad(load.id)} began at ${formatTime(ts)}. ` +
          `Claim the load as yours here: ${siteOrigin(req)}/?load=${load.id}`
      );
      return res.status(200).json({ ok: true, load: load.id, groupme: posted });
    }

    if (body.type === 'finished') {
      const open = [...state.loads].reverse().find((l) => !l.finishedAt);
      state.running = false;
      state.runningSince = null;
      if (open) open.finishedAt = ts;
      await saveState(state);

      let posted = null;
      if (open && process.env.ANNOUNCE_FINISH !== 'false') {
        const mins = Math.max(1, Math.round((ts - open.startedAt) / 60000));
        posted = await postGroupMe(
          `Washer load #${pad(open.id)} finished at ${formatTime(ts)} (ran about ${mins} min).`
        );
      }
      return res.status(200).json({ ok: true, groupme: posted });
    }

    // Anything else (including "ping") just records that the sensor is alive.
    await saveState(state);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
};
