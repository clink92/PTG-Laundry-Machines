const ISSUE_LABELS = {
  will_not_start: "Will not start",
  shuts_off_mid_cycle: "Shuts off mid-cycle",
  not_draining: "Not draining",
  leaking: "Leaking",
  door_wont_lock: "Door won't lock",
  vibration: "Vibration/banging",
  electrical: "Electrical issue",
  other: "Other"
};

const REPORTER_LABELS = {
  shareholder: "Shareholder",
  management: "Management"
};

const API_URL = '/api/reports';

function isDownReport(report) {
  return report.reporterType === 'management' && (report.isDown === true || report.isDown === undefined);
}

function getDurationString(startDate) {
  const start = new Date(startDate);
  const now = new Date();
  const diffMs = now - start;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);
  
  if (diffDays > 0) {
    return `${diffDays} day${diffDays > 1 ? 's' : ''} ${diffHours % 24} hr${diffHours % 24 !== 1 ? 's' : ''}`;
  } else if (diffHours > 0) {
    return `${diffHours} hr${diffHours > 1 ? 's' : ''} ${diffMins % 60} min`;
  } else {
    return `${diffMins} min`;
  }
}

function getDurationSince(dateStr) {
  return getDurationString(dateStr);
}

async function fetchReports() {
  try {
    const response = await fetch(API_URL);
    const data = await response.json();
    return data.reports || [];
  } catch (err) {
    console.error('Failed to fetch reports:', err);
    return [];
  }
}
