// Vercel Serverless Function for storing feedback
// Uses Vercel KV (Upstash) for persistent storage

const FEEDBACK_KEY = 'laundry_feedback';
import { kv } from '@vercel/kv';

const HAS_KV = process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN;
const MANAGEMENT_PIN = process.env.MANAGEMENT_PIN || '5678';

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
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  try {
    if (req.method === 'GET') {
      // Get all feedback (for management dashboard)
      let feedback = [];
      if (HAS_KV) {
        const data = await kvGet(FEEDBACK_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        feedback = data;
      } else {
        feedback = memoryStore;
      }
      return res.status(200).json({ success: true, feedback, storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'POST') {
      // Submit new feedback
      const feedback = req.body;
      
      if (!feedback || !feedback.feedbackType || !feedback.message) {
        return res.status(400).json({ success: false, error: 'Missing required fields' });
      }

      // Add timestamp and ID if not present
      feedback.id = feedback.id || `fb-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      feedback.submittedAt = feedback.submittedAt || new Date().toISOString();
      feedback.read = false;

      let allFeedback = [];
      if (HAS_KV) {
        const data = await kvGet(FEEDBACK_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        allFeedback = data;
        allFeedback.push(feedback);
        const saved = await kvSet(FEEDBACK_KEY, allFeedback);
        if (!saved) {
          return res.status(500).json({ success: false, error: 'KV write failed' });
        }
      } else {
        memoryStore.push(feedback);
        allFeedback = memoryStore;
      }

      return res.status(201).json({ success: true, feedback, totalFeedback: allFeedback.length, storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'PUT') {
      // Mark feedback as read or update it
      const { id, pin, read } = req.body;
      
      if (!id) {
        return res.status(400).json({ success: false, error: 'Missing feedback ID' });
      }

      // PIN required for management actions
      if (pin !== MANAGEMENT_PIN) {
        return res.status(401).json({ success: false, error: 'Invalid management PIN' });
      }

      let allFeedback = [];
      if (HAS_KV) {
        const data = await kvGet(FEEDBACK_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        allFeedback = data;
      } else {
        allFeedback = memoryStore;
      }

      const index = allFeedback.findIndex(f => f.id === id);
      if (index === -1) {
        return res.status(404).json({ success: false, error: 'Feedback not found' });
      }

      // Update read status
      if (typeof read === 'boolean') {
        allFeedback[index].read = read;
      }

      if (HAS_KV) {
        const saved = await kvSet(FEEDBACK_KEY, allFeedback);
        if (!saved) {
          return res.status(500).json({ success: false, error: 'KV write failed' });
        }
      } else {
        memoryStore = allFeedback;
      }

      return res.status(200).json({ success: true, feedback: allFeedback[index], storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'DELETE') {
      const { id, pin } = req.body || {};
      
      // PIN required
      if (pin !== MANAGEMENT_PIN) {
        return res.status(401).json({ success: false, error: 'Invalid management PIN' });
      }

      let allFeedback = [];
      if (HAS_KV) {
        const data = await kvGet(FEEDBACK_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        allFeedback = data;
      } else {
        allFeedback = memoryStore;
      }

      if (id) {
        // Delete single feedback
        const index = allFeedback.findIndex(f => f.id === id);
        if (index === -1) {
          return res.status(404).json({ success: false, error: 'Feedback not found' });
        }
        allFeedback.splice(index, 1);
      } else {
        // Clear all feedback
        allFeedback = [];
      }

      if (HAS_KV) {
        const saved = await kvSet(FEEDBACK_KEY, allFeedback);
        if (!saved) {
          return res.status(500).json({ success: false, error: 'KV write failed' });
        }
      } else {
        memoryStore = allFeedback;
      }

      return res.status(200).json({ success: true, message: id ? 'Feedback deleted' : 'All feedback cleared' });
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });

  } catch (error) {
    console.error('API Error:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error' });
  }
}
