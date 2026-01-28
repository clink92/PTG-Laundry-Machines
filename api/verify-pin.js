export default function handler(req, res) {
  // Allow CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method === 'POST') {
    const { pin } = req.body;
    // Hardcoded for now - in production use process.env.MANAGEMENT_PIN
    const VALID_PIN = process.env.MANAGEMENT_PIN || '5678';
    
    if (pin === VALID_PIN) {
      return res.status(200).json({ success: true });
    } else {
      return res.status(401).json({ success: false, error: 'Invalid PIN' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
