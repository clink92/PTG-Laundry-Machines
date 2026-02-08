export default function handler(req, res) {
  // Allow CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    const configuredPin = (process.env.MANAGEMENT_PIN || '').trim();
    if (!configuredPin) {
      return res.status(503).json({ success: false, error: 'Management PIN is not configured on the server' });
    }

    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    if (!pin) {
      return res.status(400).json({ success: false, error: 'PIN is required' });
    }
    
    if (pin === configuredPin) {
      return res.status(200).json({ success: true });
    } else {
      return res.status(401).json({ success: false, error: 'Invalid PIN' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
