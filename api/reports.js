// Vercel Serverless Function for storing reports
// Uses Vercel KV (Upstash) for persistent storage

const REPORTS_KEY = 'laundry_reports';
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

// In-memory fallback - will persist across warm function invocations
// but will reset on cold starts (when Upstash is not configured)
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
      // Get all reports
      let reports = [];
      if (HAS_KV) {
        const data = await kvGet(REPORTS_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        reports = data;
      } else {
        reports = memoryStore;
      }
      return res.status(200).json({ success: true, reports, storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'POST') {
      // Add a new report
      const report = req.body;
      
      if (!report || !report.building || !report.machine || !report.issueType) {
        return res.status(400).json({ success: false, error: 'Missing required fields' });
      }

      const reporterType = report.reporterType === 'management' ? 'management' : 'shareholder';
      report.reporterType = reporterType;

      // Security check for management reports
      if (reporterType === 'management') {
        if (report.pin !== MANAGEMENT_PIN) {
          return res.status(401).json({ success: false, error: 'Invalid management PIN' });
        }
        // Remove PIN before saving
        delete report.pin;
        if (typeof report.isDown === 'undefined') {
          report.isDown = true;
        } else {
          report.isDown = report.isDown === true;
        }
      } else {
        delete report.pin;
        report.isDown = false;
      }

      // Add timestamp and ID if not present
      report.id = report.id || `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      report.reportedAt = report.reportedAt || new Date().toISOString();

      let reports = [];
      if (HAS_KV) {
        const data = await kvGet(REPORTS_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        reports = data;
        reports.push(report);
        const saved = await kvSet(REPORTS_KEY, reports);
        if (!saved) {
          return res.status(500).json({ success: false, error: 'KV write failed' });
        }
      } else {
        memoryStore.push(report);
        reports = memoryStore;
      }

      return res.status(201).json({ success: true, report, totalReports: reports.length, storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'PUT') {
      // Update an existing report (e.g., mark as resolved, escalate to Fowler)
      const { id, pin, action, notes, ticketNumber } = req.body;
      
      if (!id) {
        return res.status(400).json({ success: false, error: 'Missing report ID' });
      }

      // PIN is required for all management actions
      if (pin !== MANAGEMENT_PIN) {
        return res.status(401).json({ success: false, error: 'Invalid management PIN' });
      }

      let reports = [];
      if (HAS_KV) {
        const data = await kvGet(REPORTS_KEY);
        if (data === null) {
          return res.status(500).json({ success: false, error: 'KV read failed' });
        }
        reports = data;
      } else {
        reports = memoryStore;
      }

      const index = reports.findIndex(r => r.id === id);
      if (index === -1) {
        return res.status(404).json({ success: false, error: 'Report not found' });
      }

      // Handle different actions
      const report = reports[index];
      
      if (action === 'resolve') {
        report.resolvedAt = new Date().toISOString();
        if (notes) report.resolutionNotes = notes;
      } else if (action === 'escalate') {
        report.fowlerOpenedAt = new Date().toISOString();
        if (ticketNumber) report.ticketNumber = ticketNumber;
      } else if (action === 'fowler_complete') {
        report.fowlerClosedAt = new Date().toISOString();
        report.resolvedAt = new Date().toISOString();
        if (notes) report.fowlerNotes = notes;
      } else {
        // Generic update - merge fields (backward compatibility)
        Object.assign(report, req.body);
        delete report.pin; // Never store PIN
      }

      reports[index] = report;

      if (HAS_KV) {
        const saved = await kvSet(REPORTS_KEY, reports);
        if (!saved) {
          return res.status(500).json({ success: false, error: 'KV write failed' });
        }
      } else {
        memoryStore = reports;
      }

      return res.status(200).json({ success: true, report: reports[index], storage: HAS_KV ? 'upstash' : 'memory' });
    }

    if (req.method === 'DELETE') {
      const { id, pin } = req.body || {};
      
      // If ID is provided, delete single report; otherwise clear all
      if (id) {
        // Delete single report - requires PIN
        if (pin !== MANAGEMENT_PIN) {
          return res.status(401).json({ success: false, error: 'Invalid management PIN' });
        }

        let reports = [];
        if (HAS_KV) {
          const data = await kvGet(REPORTS_KEY);
          if (data === null) {
            return res.status(500).json({ success: false, error: 'KV read failed' });
          }
          reports = data;
        } else {
          reports = memoryStore;
        }

        const index = reports.findIndex(r => r.id === id);
        if (index === -1) {
          return res.status(404).json({ success: false, error: 'Report not found' });
        }

        reports.splice(index, 1);

        if (HAS_KV) {
          const saved = await kvSet(REPORTS_KEY, reports);
          if (!saved) {
            return res.status(500).json({ success: false, error: 'KV write failed' });
          }
        } else {
          memoryStore = reports;
        }

        return res.status(200).json({ success: true, message: 'Report deleted' });
      } else {
        // Clear all reports (admin function)
        if (HAS_KV) {
          const saved = await kvSet(REPORTS_KEY, []);
          if (!saved) {
            return res.status(500).json({ success: false, error: 'KV write failed' });
          }
        } else {
          memoryStore = [];
        }
        return res.status(200).json({ success: true, message: 'All reports cleared' });
      }
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });

  } catch (error) {
    console.error('API Error:', error);
    return res.status(500).json({ success: false, error: error.message || 'Internal server error' });
  }
}
