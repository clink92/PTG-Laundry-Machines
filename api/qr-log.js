// Vercel Serverless Function for QR code log
// Uses Vercel KV (Upstash) for persistent storage

const QR_LOG_KEY = 'qr_codes_log';
import { kv } from '@vercel/kv';

const HAS_KV = process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN;

async function kvGet(key) {
  if (!HAS_KV) return null;
  try {
    const data = await kv.get(key);
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error('KV GET error:', e);
    return null;
  }
}

async function kvSet(key, value) {
  if (!HAS_KV) return false;
  try {
    await kv.set(key, value);
    return true;
  } catch (e) {
    console.error('KV SET error:', e);
    return false;
  }
}

// In-memory fallback
let memoryStore = [];

export default async function handler(req, res) {
  // Enable CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    if (req.method === 'GET') {
      let qrCodes = [];
      if (HAS_KV) {
        const data = await kvGet(QR_LOG_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        qrCodes = data;
      } else {
        qrCodes = memoryStore;
      }
      return res.status(200).json({ success: true, qrCodes, storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'POST') {
      const entry = req.body;
      
      if (!entry || !entry.building || !entry.machine) {
        return res.status(400).json({ success: false, error: 'Missing required fields' });
      }

      entry.id = entry.id || `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      entry.createdAt = entry.createdAt || new Date().toISOString();

      let qrCodes = [];
      if (HAS_KV) {
        const data = await kvGet(QR_LOG_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        qrCodes = data;
        
        // Check for duplicate
        const exists = qrCodes.some(qr => qr.building === entry.building && qr.machine === entry.machine);
        if (exists) {
          return res.status(409).json({ success: false, error: 'QR code already exists for this machine' });
        }
        
        qrCodes.push(entry);
        const saved = await kvSet(QR_LOG_KEY, qrCodes);
        if (!saved) {
          return res.status(500).json({ success: false, error: 'KV write failed' });
        }
      } else {
        const exists = memoryStore.some(qr => qr.building === entry.building && qr.machine === entry.machine);
        if (exists) {
          return res.status(409).json({ success: false, error: 'QR code already exists for this machine' });
        }
        memoryStore.push(entry);
        qrCodes = memoryStore;
      }

      return res.status(201).json({ success: true, entry, totalQRCodes: qrCodes.length, storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'DELETE') {
      // Check if deleting single item or all
      const { id } = req.query;
      
      if (id) {
        // Delete single QR code
        let qrCodes = [];
        if (HAS_KV) {
          const data = await kvGet(QR_LOG_KEY);
          if (data === null) {
            return res.status(500).json({ success: false, error: 'KV read failed' });
          }
          qrCodes = data;
          qrCodes = qrCodes.filter(qr => qr.id !== id);
          const saved = await kvSet(QR_LOG_KEY, qrCodes);
          if (!saved) {
            return res.status(500).json({ success: false, error: 'KV write failed' });
          }
        } else {
          memoryStore = memoryStore.filter(qr => qr.id !== id);
          qrCodes = memoryStore;
        }
        return res.status(200).json({ success: true, message: 'QR code deleted', remaining: qrCodes.length });
      } else {
        // Delete all
        if (HAS_KV) {
          const saved = await kvSet(QR_LOG_KEY, []);
          if (!saved) {
            return res.status(500).json({ success: false, error: 'KV write failed' });
          }
        } else {
          memoryStore = [];
        }
        return res.status(200).json({ success: true, message: 'QR log cleared' });
      }
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });

  } catch (error) {
    console.error('API Error:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error' });
  }
}
