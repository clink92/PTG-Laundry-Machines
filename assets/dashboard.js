let allReports = [];
let currentReports = [];
let currentFilter = 'all';

// Formatter helper
function formatDuration(ms) {
    const minutes = Math.floor(ms / 60000);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) {
        const remainingHours = hours % 24;
        return `${days}d ${remainingHours}h`;
    } else if (hours > 0) {
        const remainingMins = minutes % 60;
        return `${hours}h ${remainingMins}m`;
    } else {
        return `${minutes}m`;
    }
}

function renderFowlerSection(allFowler, pending, completed) {
    const section = document.getElementById('fowlerSection');
    const details = document.getElementById('fowlerDetails');

    if (allFowler.length === 0) {
        section.style.display = 'none';
        return;
    }

    section.style.display = 'block';

    const totalIssues = currentReports.length;
    const escalationRate = totalIssues > 0 ? Math.round((allFowler.length / totalIssues) * 100) : 0;

    const fowlerByType = {};
    completed.forEach(r => {
        const type = r.issueType;
        if (!fowlerByType[type]) fowlerByType[type] = { total: 0, count: 0 };
        fowlerByType[type].total += new Date(r.fowlerClosedAt) - new Date(r.fowlerOpenedAt);
        fowlerByType[type].count++;
    });

    let pendingHtml = '';
    if (pending.length > 0) {
        pendingHtml = `
      <div class="fowler-pending">
        <h3 class="fowler-title">⏳ Currently with Fowler (${pending.length})</h3>
        ${pending.sort((a, b) => new Date(a.fowlerOpenedAt) - new Date(b.fowlerOpenedAt)).map(r => `
          <div class="fowler-card">
            <div class="fowler-card-header">
              <div>
                <div class="fowler-machine">Building ${r.building} · ${r.machine}</div>
                <div class="fowler-issue">${ISSUE_LABELS[r.issueType] || r.issueType}</div>
              </div>
              <div class="fowler-duration-wrap">
                <div class="fowler-duration">${getDurationSince(r.fowlerOpenedAt)}</div>
                <div class="fowler-duration-label">with Fowler</div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
    }

    let typeBreakdownHtml = '';
    if (Object.keys(fowlerByType).length > 0) {
        typeBreakdownHtml = `
      <div class="fowler-breakdown">
        <h3 class="fowler-breakdown-title">📊 Avg Fowler Time by Issue Type</h3>
        <div class="fowler-breakdown-list">
          ${Object.entries(fowlerByType)
                .sort((a, b) => (b[1].total / b[1].count) - (a[1].total / a[1].count))
                .map(([type, data]) => {
                    const avgTime = formatDuration(data.total / data.count);
                    return `
                <div class="fowler-breakdown-item">
                  <span>${ISSUE_LABELS[type] || type}</span>
                  <span class="fowler-avg">${avgTime} <span class="fowler-count">(${data.count} cases)</span></span>
                </div>
              `;
                }).join('')}
        </div>
      </div>
    `;
    }

    details.innerHTML = `
    <div class="fowler-stats">
      <div class="fowler-stat">
        <div class="value accent">${escalationRate}%</div>
        <div class="label">Escalation Rate</div>
      </div>
      <div class="fowler-stat">
        <div class="value warning">${pending.length}</div>
        <div class="label">Pending with Fowler</div>
      </div>
      <div class="fowler-stat">
        <div class="value success">${completed.length}</div>
        <div class="label">Fowler Completed</div>
      </div>
    </div>
    ${pendingHtml}
    ${typeBreakdownHtml}
  `;
}

function renderOpenIssues(openIssues) {
    const section = document.getElementById('openIssuesSection');
    const list = document.getElementById('openIssuesList');
    const downIssues = openIssues.filter(isDownReport);

    if (downIssues.length === 0) {
        section.style.display = 'none';
        return;
    }

    section.style.display = 'block';
    const sorted = downIssues.sort((a, b) => new Date(a.reportedAt) - new Date(b.reportedAt));

    list.innerHTML = sorted.map(issue => `
    <div class="open-issue-row">
      <div>
        <div class="open-issue-machine">Building ${issue.building} · ${issue.machine}</div>
        <div class="open-issue-type">${ISSUE_LABELS[issue.issueType] || issue.issueType}</div>
      </div>
      <div class="open-issue-downtime">
        <div class="open-issue-downtime-value">${getDurationSince(issue.reportedAt)}</div>
        <div class="open-issue-downtime-label">downtime</div>
      </div>
    </div>
  `).join('');
}

async function deleteAllReports() {
    try {
        const response = await fetch(API_URL, { method: 'DELETE' });
        const data = await response.json();
        return data.success;
    } catch (err) {
        console.error('Failed to delete reports:', err);
        return false;
    }
}

function applyFilter() {
    currentFilter = document.getElementById('reporterFilter').value;
    let filtered = allReports;

    if (currentFilter === 'shareholder') {
        filtered = allReports.filter(r => r.reporterType === 'shareholder');
    } else if (currentFilter === 'management') {
        filtered = allReports.filter(r => r.reporterType === 'management');
    }

    const filterCount = document.getElementById('filterCount');
    if (currentFilter === 'all') {
        filterCount.textContent = `Showing all ${allReports.length} reports`;
    } else {
        const label = REPORTER_LABELS[currentFilter] || currentFilter;
        filterCount.textContent = `Showing ${filtered.length} of ${allReports.length} (${label})`;
    }

    renderDashboard(filtered);
    generateAISummary(filtered);
}

function renderDashboard(reports) {
    currentReports = reports;

    document.getElementById("totalReports").textContent = reports.length;

    const openIssues = reports.filter(r => !r.resolvedAt);
    const downIssues = openIssues.filter(isDownReport);
    const resolvedIssues = reports.filter(r => r.resolvedAt);

    document.getElementById("openIssues").textContent = downIssues.length;
    document.getElementById("resolvedIssues").textContent = resolvedIssues.length;

    let avgDowntime = '--';
    if (resolvedIssues.length > 0) {
        const totalDowntimeMs = resolvedIssues.reduce((sum, r) => {
            const reported = new Date(r.reportedAt);
            const resolved = new Date(r.resolvedAt);
            return sum + (resolved - reported);
        }, 0);
        const avgMs = totalDowntimeMs / resolvedIssues.length;
        avgDowntime = formatDuration(avgMs);
    }
    document.getElementById("avgDowntime").textContent = avgDowntime;

    const fowlerEscalated = reports.filter(r => r.fowlerOpenedAt);
    const fowlerCompleted = fowlerEscalated.filter(r => r.fowlerClosedAt);
    const fowlerPending = fowlerEscalated.filter(r => r.fowlerOpenedAt && !r.fowlerClosedAt);

    document.getElementById("fowlerEscalations").textContent = fowlerEscalated.length;

    let avgFowlerTime = '--';
    if (fowlerCompleted.length > 0) {
        const totalFowlerMs = fowlerCompleted.reduce((sum, r) => {
            const opened = new Date(r.fowlerOpenedAt);
            const closed = new Date(r.fowlerClosedAt);
            return sum + (closed - opened);
        }, 0);
        const avgFowlerMs = totalFowlerMs / fowlerCompleted.length;
        avgFowlerTime = formatDuration(avgFowlerMs);
    }
    document.getElementById("avgFowlerTime").textContent = avgFowlerTime;

    renderFowlerSection(fowlerEscalated, fowlerPending, fowlerCompleted);
    renderOpenIssues(openIssues);
    renderTimelineChart(reports);

    if (reports.length === 0) {
        document.getElementById("buildingChart").innerHTML = '<p class="empty-state">No data yet. Reports will appear here.</p>';
        document.getElementById("issueTypeChart").innerHTML = '<p class="empty-state">No data yet.</p>';
        document.getElementById("recentList").innerHTML = '<p class="empty-state">No reports yet.</p>';
        return;
    }

    const issueCounts = {};
    const buildingCounts = {};
    const buildingWasherCounts = {};
    const buildingDryerCounts = {};

    reports.forEach(r => {
        issueCounts[r.issueType] = (issueCounts[r.issueType] || 0) + 1;
        buildingCounts[r.building] = (buildingCounts[r.building] || 0) + 1;
        if (r.machine && r.machine.toLowerCase().includes("washer")) {
            buildingWasherCounts[r.building] = (buildingWasherCounts[r.building] || 0) + 1;
        } else {
            buildingDryerCounts[r.building] = (buildingDryerCounts[r.building] || 0) + 1;
        }
    });

    const maxBuilding = Math.max(...Object.values(buildingCounts));
    const buildingChart = document.getElementById("buildingChart");
    buildingChart.innerHTML = ["A", "B", "C", "D", "E"].map(b => {
        const washerCount = buildingWasherCounts[b] || 0;
        const dryerCount = buildingDryerCounts[b] || 0;
        const total = washerCount + dryerCount;
        const washerPct = maxBuilding > 0 ? (washerCount / maxBuilding * 100) : 0;
        const dryerPct = maxBuilding > 0 ? (dryerCount / maxBuilding * 100) : 0;
        return `
          <div class="bar-row">
            <div class="bar-label">Building ${b}</div>
            <div class="bar-container bar-stack">
              ${washerCount > 0 ? `<div class="bar-fill washer" style="width:${washerPct}%">${washerCount}</div>` : ''}
              ${dryerCount > 0 ? `<div class="bar-fill dryer" style="width:${dryerPct}%">${dryerCount}</div>` : ''}
              ${total === 0 ? '<span class="bar-zero">0</span>' : ''}
            </div>
          </div>
        `;
    }).join("");

    const maxIssue = Math.max(...Object.values(issueCounts));
    const issueTypeChart = document.getElementById("issueTypeChart");
    issueTypeChart.innerHTML = Object.entries(issueCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([type, count]) => {
            const pct = (count / maxIssue * 100);
            return `
            <div class="bar-row">
              <div class="bar-label">${ISSUE_LABELS[type] || type}</div>
              <div class="bar-container">
                <div class="bar-fill" style="width:${pct}%">${count}</div>
              </div>
            </div>
          `;
        }).join("");

    const recentList = document.getElementById("recentList");
    const recent = reports.slice(-10).reverse();
    recentList.innerHTML = recent.map(r => {
        const date = new Date(r.reportedAt);
        const timeStr = date.toLocaleDateString() + " " + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const reporterBadge = r.reporterType === 'management'
            ? '<span class="reporter-badge management">MGT</span>'
            : r.reporterType === 'shareholder'
                ? '<span class="reporter-badge shareholder">SH</span>'
                : '';
        return `
          <div class="recent-item">
            <div class="info">
              <div class="machine">Building ${r.building} · ${r.machine}${reporterBadge}</div>
              <div class="issue">${ISSUE_LABELS[r.issueType] || r.issueType}</div>
            </div>
            <div class="time">${timeStr}</div>
          </div>
        `;
    }).join("");
}

function exportData() {
    const reports = currentReports;
    const blob = new Blob([JSON.stringify(reports, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laundry-reports-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
}

function exportCSV() {
    const reports = currentReports;
    if (reports.length === 0) {
        alert("No data to export.");
        return;
    }
    const headers = ["Building", "Machine", "Reporter Type", "Issue Type", "Description", "Reported At"];
    const rows = reports.map(r => [
        r.building,
        r.machine,
        REPORTER_LABELS[r.reporterType] || r.reporterType || "Unknown",
        ISSUE_LABELS[r.issueType] || r.issueType,
        `"${(r.description || "").replace(/"/g, '""')}"`,
        r.reportedAt
    ]);
    const csv = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `laundry-reports-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
}

async function clearData() {
    if (confirm("Are you sure you want to delete all reports? This cannot be undone.")) {
        const success = await deleteAllReports();
        if (success) {
            allReports = [];
            currentReports = [];
            renderDashboard([]);
            generateAISummary([]);
        } else {
            alert("Failed to clear data. Please try again.");
        }
    }
}

function renderTimelineChart(reports) {
    const chart = document.getElementById("timelineChart");
    const weeks = [];
    const now = new Date();
    const buildings = ['A', 'B', 'C', 'D', 'E'];

    for (let i = 7; i >= 0; i--) {
        const weekStart = new Date(now);
        weekStart.setDate(now.getDate() - (i * 7) - now.getDay());
        weekStart.setHours(0, 0, 0, 0);

        const weekEnd = new Date(weekStart);
        weekEnd.setDate(weekStart.getDate() + 6);
        weekEnd.setHours(23, 59, 59, 999);

        const buildingCounts = {};
        buildings.forEach(b => buildingCounts[b] = 0);

        weeks.push({
            start: weekStart,
            end: weekEnd,
            label: `${weekStart.getMonth() + 1}/${weekStart.getDate()}`,
            count: 0,
            buildings: buildingCounts
        });
    }

    reports.forEach(r => {
        const date = new Date(r.reportedAt);
        weeks.forEach(week => {
            if (date >= week.start && date <= week.end) {
                week.count++;
                if (r.building && week.buildings.hasOwnProperty(r.building)) {
                    week.buildings[r.building]++;
                }
            }
        });
    });

    const maxCount = Math.max(...weeks.map(w => w.count), 1);

    chart.innerHTML = weeks.map(week => {
        const totalHeight = Math.max((week.count / maxCount) * 120, week.count > 0 ? 20 : 4);

        let segments = '';
        if (week.count > 0) {
            buildings.forEach(b => {
                if (week.buildings[b] > 0) {
                    const segmentHeight = (week.buildings[b] / week.count) * totalHeight;
                    segments += `<div class="bar-segment building-${b.toLowerCase()}" style="height: ${segmentHeight}px;" title="Building ${b}: ${week.buildings[b]}"></div>`;
                }
            });
        }

        return `
          <div class="timeline-bar">
            <div class="count">${week.count}</div>
            <div class="stacked-bar ${week.count === 0 ? 'zero' : ''}" style="height: ${totalHeight}px;">
              ${segments}
            </div>
            <div class="label">${week.label}</div>
          </div>
        `;
    }).join('');
}

function generateAISummary(reports) {
    const aiContent = document.getElementById("aiContent");

    if (reports.length === 0) {
        aiContent.innerHTML = `<p>No reports yet. Once issues are submitted, I'll analyze patterns and provide insights here.</p>`;
        return;
    }

    const now = new Date();
    const oneWeekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);

    const recentReports = reports.filter(r => new Date(r.reportedAt) >= oneWeekAgo);
    const todayReports = reports.filter(r => new Date(r.reportedAt) >= oneDayAgo);

    const issueCounts = {};
    const buildingCounts = {};
    const machineCounts = {};

    reports.forEach(r => {
        issueCounts[r.issueType] = (issueCounts[r.issueType] || 0) + 1;
        buildingCounts[r.building] = (buildingCounts[r.building] || 0) + 1;
        const machineKey = `${r.building}-${r.machine}`;
        machineCounts[machineKey] = (machineCounts[machineKey] || 0) + 1;
    });

    const sortedIssues = Object.entries(issueCounts).sort((a, b) => b[1] - a[1]);
    const sortedBuildings = Object.entries(buildingCounts).sort((a, b) => b[1] - a[1]);
    const sortedMachines = Object.entries(machineCounts).sort((a, b) => b[1] - a[1]);

    const topIssue = sortedIssues[0];
    const topBuilding = sortedBuildings[0];
    const problemMachine = sortedMachines[0];

    let summary = [];

    if (reports.length === 1) {
        summary.push(`<p>📋 <strong>First report received!</strong> You have 1 issue logged. Keep tracking to identify patterns over time.</p>`);
    } else {
        summary.push(`<p>📋 <strong>Overview:</strong> ${reports.length} total reports have been logged. ${recentReports.length} occurred in the past week${todayReports.length > 0 ? `, including ${todayReports.length} today` : ''}.</p>`);
    }

    if (topIssue) {
        const issueLabel = ISSUE_LABELS[topIssue[0]] || topIssue[0];
        const percentage = Math.round((topIssue[1] / reports.length) * 100);
        if (percentage >= 40) {
            summary.push(`<p>⚠️ <strong>Pattern detected:</strong> <span class="alert">${issueLabel}</span> accounts for ${percentage}% of all issues (${topIssue[1]} reports). This may indicate a systemic problem requiring vendor attention.</p>`);
        } else {
            summary.push(`<p>🔍 <strong>Most common issue:</strong> <span class="highlight">${issueLabel}</span> with ${topIssue[1]} reports (${percentage}% of total).</p>`);
        }
    }

    if (problemMachine && problemMachine[1] >= 2) {
        const [building, machine] = problemMachine[0].split('-');
        summary.push(`<p>🔧 <strong>Attention needed:</strong> Building ${building} ${machine} has ${problemMachine[1]} reported issues and may need maintenance priority.</p>`);
    }

    if (topBuilding && sortedBuildings.length > 1) {
        const buildingPct = Math.round((topBuilding[1] / reports.length) * 100);
        if (buildingPct >= 50) {
            summary.push(`<p>🏢 <strong>Location hotspot:</strong> Building ${topBuilding[0]} has ${buildingPct}% of all issues. Consider prioritizing inspections there.</p>`);
        }
    }

    if (reports.length >= 3) {
        const washerIssues = reports.filter(r => r.machine?.toLowerCase().includes('washer')).length;
        const dryerIssues = reports.filter(r => r.machine?.toLowerCase().includes('dryer')).length;

        if (washerIssues > dryerIssues * 2) {
            summary.push(`<p>💡 <strong>Recommendation:</strong> Washers are generating ${washerIssues} issues vs ${dryerIssues} for dryers. Consider scheduling a washer-focused maintenance review.</p>`);
        } else if (dryerIssues > washerIssues * 2) {
            summary.push(`<p>💡 <strong>Recommendation:</strong> Dryers are generating ${dryerIssues} issues vs ${washerIssues} for washers. Dryer maintenance should be prioritized.</p>`);
        }
    }

    const fowlerEscalated = reports.filter(r => r.fowlerOpenedAt);
    const fowlerPending = fowlerEscalated.filter(r => !r.fowlerClosedAt);
    const fowlerCompleted = fowlerEscalated.filter(r => r.fowlerClosedAt);

    if (fowlerEscalated.length > 0) {
        const escalationRate = Math.round((fowlerEscalated.length / reports.length) * 100);
        if (escalationRate >= 50) {
            summary.push(`<p>🔧 <strong>Fowler dependency:</strong> <span class="alert">${escalationRate}%</span> of issues have been escalated to Fowler (${fowlerEscalated.length} of ${reports.length}). Consider discussing service contract improvements.</p>`);
        } else if (fowlerEscalated.length > 0) {
            summary.push(`<p>🔧 <strong>Fowler escalations:</strong> <span class="highlight">${fowlerEscalated.length} issues</span> (${escalationRate}%) have required Fowler involvement.</p>`);
        }

        if (fowlerPending.length > 0) {
            const oldest = fowlerPending.sort((a, b) => new Date(a.fowlerOpenedAt) - new Date(b.fowlerOpenedAt))[0];
            const oldestDays = Math.floor((new Date() - new Date(oldest.fowlerOpenedAt)) / (24 * 60 * 60 * 1000));
            if (oldestDays >= 3) {
                summary.push(`<p>⚠️ <strong>Fowler follow-up needed:</strong> ${fowlerPending.length} issue${fowlerPending.length > 1 ? 's' : ''} pending with Fowler. Oldest has been waiting <span class="alert">${oldestDays} days</span>.</p>`);
            }
        }

        if (fowlerCompleted.length >= 2) {
            const totalFowlerMs = fowlerCompleted.reduce((sum, r) => sum + (new Date(r.fowlerClosedAt) - new Date(r.fowlerOpenedAt)), 0);
            const avgFowlerHours = Math.round(totalFowlerMs / fowlerCompleted.length / (60 * 60 * 1000));
            if (avgFowlerHours >= 48) {
                summary.push(`<p>📊 <strong>Fowler response time:</strong> Average of <span class="highlight">${Math.round(avgFowlerHours / 24)} days</span> to complete repairs. Track trends to negotiate better SLAs.</p>`);
            }
        }
    }

    aiContent.innerHTML = summary.join('');
}

async function refreshData() {
    document.getElementById("aiContent").innerHTML = '<p>Loading...</p>';
    allReports = await fetchReports();
    applyFilter();
    loadFeedback();
}

async function init() {
    document.getElementById("aiContent").innerHTML = '<p>Loading reports...</p>';
    
    // Set up event listeners
    const refreshBtn = document.getElementById('refreshBtn');
    if (refreshBtn) refreshBtn.addEventListener('click', refreshData);
    
    const reporterFilter = document.getElementById('reporterFilter');
    if (reporterFilter) reporterFilter.addEventListener('change', applyFilter);
    
    const exportJsonBtn = document.getElementById('exportJsonBtn');
    if (exportJsonBtn) exportJsonBtn.addEventListener('click', exportData);
    
    const exportCsvBtn = document.getElementById('exportCsvBtn');
    if (exportCsvBtn) exportCsvBtn.addEventListener('click', exportCSV);
    
    const clearDataBtn = document.getElementById('clearDataBtn');
    if (clearDataBtn) clearDataBtn.addEventListener('click', clearData);
    
    allReports = await fetchReports();
    applyFilter();
    
    // Load feedback
    loadFeedback();
}

// Feedback functionality
const FEEDBACK_TYPE_LABELS = {
    bug: '🐛 Bug Report',
    feature: '✨ Feature Request',
    usability: '🎯 Usability',
    praise: '👍 Praise',
    other: '💬 Other'
};

async function loadFeedback() {
    try {
        const response = await fetch('/api/feedback');
        const data = await response.json();
        const feedback = data.feedback || [];
        renderFeedback(feedback);
    } catch (err) {
        console.error('Failed to load feedback:', err);
        document.getElementById('feedbackList').innerHTML = '<p class="empty-state compact">Failed to load feedback.</p>';
    }
}

function renderFeedback(feedback) {
    const totalEl = document.getElementById('totalFeedback');
    const unreadEl = document.getElementById('unreadFeedback');
    const listEl = document.getElementById('feedbackList');
    
    totalEl.textContent = feedback.length;
    const unread = feedback.filter(f => !f.read).length;
    unreadEl.textContent = unread;
    
    if (feedback.length === 0) {
        listEl.innerHTML = '<p class="empty-state compact">No feedback submitted yet.</p>';
        return;
    }
    
    // Sort by most recent first
    const sorted = [...feedback].sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt));
    
    listEl.innerHTML = sorted.map(f => {
        const date = new Date(f.submittedAt);
        const dateStr = date.toLocaleDateString();
        const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const typeLabel = FEEDBACK_TYPE_LABELS[f.feedbackType] || f.feedbackType;
        const typeClass = ['bug', 'praise', 'feature', 'usability'].includes(f.feedbackType)
            ? f.feedbackType
            : 'other';
        
        return `
            <div class="feedback-item${f.read ? '' : ' unread'}">
                <div class="feedback-item-header">
                    <span class="feedback-type ${typeClass}">${typeLabel}</span>
                    <span class="feedback-date">${dateStr} ${timeStr}</span>
                </div>
                <p class="feedback-message">${escapeHtml(f.message)}</p>
                <div class="feedback-footer">
                    <span>${f.contact ? escapeHtml(f.contact) : 'Anonymous'}</span>
                    ${!f.read ? '<span class="badge new">New</span>' : ''}
                </div>
            </div>
        `;
    }).join('');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Initial load
document.addEventListener('DOMContentLoaded', init);
