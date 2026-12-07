// Read-only data for the status page.

const { loadState } = require('../lib/store');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const state = await loadState();
    return res.status(200).json({
      running: state.running,
      runningSince: state.runningSince,
      lastSeen: state.lastSeen,
      loads: state.loads.slice(-50),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Could not load the status.' });
  }
};
