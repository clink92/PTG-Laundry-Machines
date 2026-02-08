let allReports = [];
let currentReports = [];
let currentFilter = 'all';
let chatInitialized = false;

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

async function deleteAllReports(pin) {
    try {
        const response = await fetch(API_URL, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin })
        });
        const data = await response.json();
        if (!response.ok) {
            return { success: false, error: data.error || 'Failed to clear reports' };
        }
        return { success: !!data.success };
    } catch (err) {
        console.error('Failed to delete reports:', err);
        return { success: false, error: 'Failed to clear reports' };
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
    updateChatScope();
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
        const pin = prompt("Enter management PIN to confirm clearing all reports:");
        if (!pin) {
            return;
        }

        const result = await deleteAllReports(pin.trim());
        if (result.success) {
            allReports = [];
            currentReports = [];
            renderDashboard([]);
            generateAISummary([]);
        } else {
            alert(result.error || "Failed to clear data. Please try again.");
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

function initAIChat() {
    if (chatInitialized) return;
    const form = document.getElementById('aiChatForm');
    const input = document.getElementById('aiChatInput');
    const messages = document.getElementById('aiChatMessages');
    if (!form || !input || !messages) return;

    chatInitialized = true;

    const submitQuestion = (question) => {
        const trimmed = question.trim();
        if (!trimmed) return;
        addChatMessage('user', `<p>${escapeHtml(trimmed)}</p>`);
        const response = buildChatResponse(trimmed);
        addChatMessage('assistant', response);
    };

    form.addEventListener('submit', (event) => {
        event.preventDefault();
        const question = input.value;
        if (!question.trim()) return;
        input.value = '';
        submitQuestion(question);
        input.focus();
    });

    const promptButtons = document.querySelectorAll('#aiChatPrompts [data-prompt]');
    promptButtons.forEach(button => {
        button.addEventListener('click', () => {
            const prompt = button.getAttribute('data-prompt');
            if (!prompt) return;
            input.value = '';
            submitQuestion(prompt);
            input.focus();
        });
    });

    const stats = getReportStats(currentReports);
    const intro = stats.total === 0
        ? 'No reports are available in this view yet. Once issues arrive, ask me about trends or downtime.'
        : 'Ask me about open issues, building hotspots, issue types, or recent reports.';
    addChatMessage('assistant', `<p>${intro}</p>`);
    updateChatScope();
}

function updateChatScope() {
    const scope = document.getElementById('aiChatScope');
    if (!scope) return;
    const label = getFilterLabel();
    scope.textContent = `Scope: ${label} (${currentReports.length})`;
}

function addChatMessage(role, html) {
    const messages = document.getElementById('aiChatMessages');
    if (!messages) return;
    const message = document.createElement('div');
    message.className = `ai-chat-message ${role}`;

    if (role === 'assistant') {
        const avatar = document.createElement('div');
        avatar.className = 'ai-chat-avatar';
        avatar.textContent = 'AI';
        message.appendChild(avatar);
    }

    const bubble = document.createElement('div');
    bubble.className = 'ai-chat-bubble';
    bubble.innerHTML = html;
    message.appendChild(bubble);

    messages.appendChild(message);
    messages.scrollTop = messages.scrollHeight;
}

function buildChatResponse(question) {
    const q = question.toLowerCase().trim();
    const stats = getReportStats(currentReports);

    if (stats.total === 0) {
        return '<p>No reports found in the current filter yet. Try switching filters or check back after new issues are submitted.</p>';
    }

    if (/\bhelp\b|what can you do|examples|suggest/.test(q)) {
        return `
      <p>Try asking:</p>
      <ul>
        <li>How many open issues are there?</li>
        <li>Which building has the most issues?</li>
        <li>What is the most common issue type?</li>
        <li>Any Fowler escalations pending?</li>
        <li>Show the most recent reports.</li>
      </ul>
    `;
    }

    const wantsCount = /how many|count|number|total|any/.test(q);
    const wantsList = /list|show|which|what are|recent/.test(q);
    const hasOpen = /\bopen\b/.test(q);
    const hasDown = /\bdown\b/.test(q) || /out of service/.test(q);

    if ((hasOpen || hasDown) && wantsList) {
        const listSource = hasDown ? stats.downIssues : stats.openIssues;
        const label = hasDown ? 'down machines' : 'open issues';
        if (listSource.length === 0) {
            return `<p>No ${label} in this view right now.</p>`;
        }
        const sorted = [...listSource].sort((a, b) => new Date(b.reportedAt) - new Date(a.reportedAt));
        const items = sorted.slice(0, 5).map(formatReportInline);
        const intro = listSource.length > 5
            ? `Here are the 5 most recent ${label} (${listSource.length} total):`
            : `Here are the ${label}:`;
        return `<p>${intro}</p>${buildHtmlList(items)}`;
    }

    if (hasOpen || hasDown || /open issues|down machines/.test(q)) {
        if (stats.openIssues.length === 0) {
            return '<p>Good news — there are no open issues in this view right now.</p>';
        }
        return `<p>Open issues: <strong>${stats.openIssues.length}</strong>. Machines marked down: <strong>${stats.downIssues.length}</strong>.</p>`;
    }

    if (/resolved|closed/.test(q)) {
        if (stats.resolvedIssues.length === 0) {
            return '<p>No resolved issues yet in this view.</p>';
        }
        if (/downtime|average|avg/.test(q)) {
            return `<p>Resolved issues: <strong>${stats.resolvedIssues.length}</strong>. Average downtime is <strong>${stats.avgDowntime}</strong>.</p>`;
        }
        return `<p>Resolved issues: <strong>${stats.resolvedIssues.length}</strong>. Average downtime is <strong>${stats.avgDowntime}</strong>.</p>`;
    }

    if (/downtime/.test(q) && /average|avg|mean/.test(q)) {
        if (stats.resolvedIssues.length === 0) {
            return '<p>Average downtime is not available yet because there are no resolved issues in this view.</p>';
        }
        return `<p>Average downtime is <strong>${stats.avgDowntime}</strong> based on ${stats.resolvedIssues.length} resolved issues.</p>`;
    }

    if ((/oldest|longest/.test(q) && (hasOpen || hasDown)) || /longest downtime/.test(q)) {
        if (!stats.oldestOpen) {
            return '<p>There are no open issues right now.</p>';
        }
        const duration = getDurationSince(stats.oldestOpen.reportedAt);
        return `<p>The oldest open issue is ${formatReportInline(stats.oldestOpen)}. It has been open for <strong>${duration}</strong>.</p>`;
    }

    if (/fowler/.test(q)) {
        if (stats.fowlerEscalated.length === 0) {
            return '<p>No Fowler escalations in this view yet.</p>';
        }
        if (/pending|open/.test(q)) {
            if (stats.fowlerPending.length === 0) {
                return '<p>No issues are currently pending with Fowler.</p>';
            }
            const oldestPending = stats.fowlerPending
                .slice()
                .sort((a, b) => new Date(a.fowlerOpenedAt) - new Date(b.fowlerOpenedAt))[0];
            const wait = oldestPending ? getDurationSince(oldestPending.fowlerOpenedAt) : '--';
            return `<p>${stats.fowlerPending.length} issue${stats.fowlerPending.length > 1 ? 's' : ''} pending with Fowler. Oldest has been open for <strong>${wait}</strong>.</p>`;
        }
        if (/average|avg|time/.test(q)) {
            if (stats.fowlerCompleted.length === 0) {
                return '<p>No completed Fowler cases yet, so average time is not available.</p>';
            }
            return `<p>Average Fowler completion time is <strong>${stats.avgFowlerTime}</strong> (${stats.fowlerCompleted.length} completed cases).</p>`;
        }
        return `<p>Fowler escalations: <strong>${stats.fowlerEscalated.length}</strong> total (${stats.fowlerPending.length} pending, ${stats.fowlerCompleted.length} completed).</p>`;
    }

    if (/reporter|shareholder|management/.test(q) && wantsCount) {
        const shareholder = stats.reporterCounts.shareholder || 0;
        const management = stats.reporterCounts.management || 0;
        return `<p>Shareholder reports: <strong>${shareholder}</strong>. Management reports: <strong>${management}</strong>.</p>`;
    }

    const buildingMatch = q.match(/\bbuilding\s*([a-e])\b/) || q.match(/\bbldg\s*([a-e])\b/);
    if (buildingMatch) {
        const building = buildingMatch[1].toUpperCase();
        const buildingStats = getBuildingStats(currentReports, building);
        if (buildingStats.total === 0) {
            return `<p>No reports for Building ${building} in this view.</p>`;
        }
        let response = `<p>Building ${building} has <strong>${buildingStats.total}</strong> reports (${buildingStats.openCount} open, ${buildingStats.downCount} down).</p>`;
        response += `<p>Washers: ${buildingStats.washers}, Dryers: ${buildingStats.dryers}.</p>`;
        if (buildingStats.topIssue) {
            response += `<p>Most common issue: <strong>${escapeHtml(buildingStats.topIssue.label)}</strong> (${buildingStats.topIssue.count}).</p>`;
        }
        return response;
    }

    if (/building/.test(q) && /most|highest|top/.test(q)) {
        if (stats.sortedBuildings.length === 0) {
            return '<p>No building data available in this view.</p>';
        }
        const [building, count] = stats.sortedBuildings[0];
        const pct = Math.round((count / stats.total) * 100);
        return `<p>Building ${building} has the most issues: <strong>${count}</strong> (${pct}% of reports).</p>`;
    }

    if (/building/.test(q) && /least|fewest|lowest/.test(q)) {
        if (stats.sortedBuildings.length === 0) {
            return '<p>No building data available in this view.</p>';
        }
        if (stats.sortedBuildings.length === 1) {
            const [building] = stats.sortedBuildings[0];
            return `<p>Only Building ${building} has reports in this view.</p>`;
        }
        const [building, count] = stats.sortedBuildings[stats.sortedBuildings.length - 1];
        return `<p>Building ${building} has the fewest issues: <strong>${count}</strong>.</p>`;
    }

    if (/issue/.test(q) && (/most|common|top/.test(q))) {
        if (stats.sortedIssues.length === 0) {
            return '<p>No issue types found in this view.</p>';
        }
        const [issueType, count] = stats.sortedIssues[0];
        return `<p>The most common issue is <strong>${escapeHtml(formatIssueLabel(issueType))}</strong> with ${count} reports.</p>`;
    }

    if (/issue types|by type|breakdown|issue type/.test(q)) {
        const topIssues = stats.sortedIssues.slice(0, 4).map(([type, count]) => {
            const label = escapeHtml(formatIssueLabel(type));
            return `${label}: ${count}`;
        });
        return `<p>Top issue types:</p>${buildHtmlList(topIssues)}`;
    }

    if (/washer|dryer/.test(q)) {
        return `<p>Washer-related reports: <strong>${stats.washerIssues}</strong>. Dryer-related reports: <strong>${stats.dryerIssues}</strong>.</p>`;
    }

    if (/today/.test(q)) {
        if (wantsList) {
            const items = stats.todayReports.slice(0, 5).map(formatReportInline);
            if (items.length === 0) {
                return '<p>No reports in the last 24 hours.</p>';
            }
            return `<p>Reports in the last 24 hours:</p>${buildHtmlList(items)}`;
        }
        return `<p>${stats.todayReports.length} report${stats.todayReports.length === 1 ? '' : 's'} in the last 24 hours.</p>`;
    }

    if (/week|last 7|past week/.test(q)) {
        return `<p>${stats.recentReports.length} report${stats.recentReports.length === 1 ? '' : 's'} in the last 7 days.</p>`;
    }

    if (/recent|latest|last report/.test(q)) {
        if (wantsList) {
            const items = stats.recentList.slice(0, 5).map(formatReportInline);
            return `<p>Most recent reports:</p>${buildHtmlList(items)}`;
        }
        if (!stats.latestReport) {
            return '<p>No recent reports available.</p>';
        }
        return `<p>Most recent report: ${formatReportInline(stats.latestReport)}</p>`;
    }

    if (/machine/.test(q) && /most|problem|frequent/.test(q)) {
        if (!stats.topMachine || stats.topMachine.count < 2) {
            return '<p>No single machine stands out yet in this view.</p>';
        }
        return `<p>Most reported machine: <strong>${escapeHtml(stats.topMachine.label)}</strong> with ${stats.topMachine.count} issues.</p>`;
    }

    return '<p>I can help with totals, open issues, buildings, issue types, and recent reports. Try one of the quick questions below.</p>';
}

function getReportStats(reports) {
    const total = reports.length;
    const openIssues = [];
    const downIssues = [];
    const resolvedIssues = [];
    const fowlerEscalated = [];
    const fowlerPending = [];
    const fowlerCompleted = [];
    const issueCounts = {};
    const buildingCounts = {};
    const machineCounts = {};
    const reporterCounts = { shareholder: 0, management: 0, unknown: 0 };
    let washerIssues = 0;
    let dryerIssues = 0;

    reports.forEach(r => {
        if (r.resolvedAt) {
            resolvedIssues.push(r);
        } else {
            openIssues.push(r);
        }

        if (!r.resolvedAt && isDownReport(r)) {
            downIssues.push(r);
        }

        if (r.fowlerOpenedAt) {
            fowlerEscalated.push(r);
            if (r.fowlerClosedAt) {
                fowlerCompleted.push(r);
            } else {
                fowlerPending.push(r);
            }
        }

        const issueKey = r.issueType || 'unknown';
        issueCounts[issueKey] = (issueCounts[issueKey] || 0) + 1;
        const buildingKey = r.building || 'Unknown';
        buildingCounts[buildingKey] = (buildingCounts[buildingKey] || 0) + 1;
        const machineKey = `${r.building || 'Unknown'}-${r.machine || 'Unknown'}`;
        machineCounts[machineKey] = (machineCounts[machineKey] || 0) + 1;

        const reporterKey = r.reporterType || 'unknown';
        if (!reporterCounts[reporterKey]) reporterCounts[reporterKey] = 0;
        reporterCounts[reporterKey]++;

        const machineLabel = (r.machine || '').toLowerCase();
        if (machineLabel.includes('washer')) washerIssues++;
        if (machineLabel.includes('dryer')) dryerIssues++;
    });

    let avgDowntime = '--';
    if (resolvedIssues.length > 0) {
        const totalDowntimeMs = resolvedIssues.reduce((sum, r) => {
            const reported = new Date(r.reportedAt);
            const resolved = new Date(r.resolvedAt);
            return sum + (resolved - reported);
        }, 0);
        avgDowntime = formatDuration(totalDowntimeMs / resolvedIssues.length);
    }

    let avgFowlerTime = '--';
    if (fowlerCompleted.length > 0) {
        const totalFowlerMs = fowlerCompleted.reduce((sum, r) => {
            const opened = new Date(r.fowlerOpenedAt);
            const closed = new Date(r.fowlerClosedAt);
            return sum + (closed - opened);
        }, 0);
        avgFowlerTime = formatDuration(totalFowlerMs / fowlerCompleted.length);
    }

    const now = new Date();
    const oneWeekAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);
    const recentReports = reports.filter(r => new Date(r.reportedAt) >= oneWeekAgo);
    const todayReports = reports.filter(r => new Date(r.reportedAt) >= oneDayAgo);

    const sortedIssues = sortCounts(issueCounts);
    const sortedBuildings = sortCounts(buildingCounts);
    const sortedMachines = sortCounts(machineCounts);

    const latestReport = reports.length > 0
        ? [...reports].sort((a, b) => new Date(b.reportedAt) - new Date(a.reportedAt))[0]
        : null;
    const oldestOpen = openIssues.length > 0
        ? [...openIssues].sort((a, b) => new Date(a.reportedAt) - new Date(b.reportedAt))[0]
        : null;

    const topMachine = sortedMachines.length > 0
        ? { label: formatMachineKey(sortedMachines[0][0]), count: sortedMachines[0][1] }
        : null;

    return {
        total,
        openIssues,
        downIssues,
        resolvedIssues,
        fowlerEscalated,
        fowlerPending,
        fowlerCompleted,
        issueCounts,
        buildingCounts,
        machineCounts,
        reporterCounts,
        washerIssues,
        dryerIssues,
        avgDowntime,
        avgFowlerTime,
        recentReports,
        todayReports,
        sortedIssues,
        sortedBuildings,
        sortedMachines,
        latestReport,
        oldestOpen,
        topMachine,
        recentList: [...reports].sort((a, b) => new Date(b.reportedAt) - new Date(a.reportedAt))
    };
}

function getBuildingStats(reports, building) {
    const buildingReports = reports.filter(r => r.building === building);
    const openIssues = buildingReports.filter(r => !r.resolvedAt);
    const downIssues = openIssues.filter(isDownReport);
    let washers = 0;
    let dryers = 0;
    const issueCounts = {};

    buildingReports.forEach(r => {
        const machineLabel = (r.machine || '').toLowerCase();
        if (machineLabel.includes('washer')) washers++;
        if (machineLabel.includes('dryer')) dryers++;
        const issueKey = r.issueType || 'unknown';
        issueCounts[issueKey] = (issueCounts[issueKey] || 0) + 1;
    });

    const sortedIssues = sortCounts(issueCounts);
    const topIssue = sortedIssues.length > 0
        ? { label: formatIssueLabel(sortedIssues[0][0]), count: sortedIssues[0][1] }
        : null;

    return {
        total: buildingReports.length,
        openCount: openIssues.length,
        downCount: downIssues.length,
        washers,
        dryers,
        topIssue
    };
}

function formatIssueLabel(issueType) {
    return ISSUE_LABELS[issueType] || issueType || 'Unknown issue';
}

function formatReportTime(dateStr) {
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return 'Unknown time';
    return `${date.toLocaleDateString()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

function formatMachineKey(key) {
    if (!key) return 'Unknown machine';
    const parts = key.split('-');
    if (parts.length < 2) return key;
    const building = parts.shift();
    const machine = parts.join('-');
    return `Building ${building} · ${machine}`;
}

function formatReportInline(report) {
    const building = escapeHtml(report.building || '?');
    const machine = escapeHtml(report.machine || 'Unknown machine');
    const issue = escapeHtml(formatIssueLabel(report.issueType));
    const time = escapeHtml(formatReportTime(report.reportedAt));
    return `<strong>Building ${building} · ${machine}</strong> — ${issue} <span class="ai-chat-time">(${time})</span>`;
}

function buildHtmlList(items) {
    if (items.length === 0) {
        return '<p>No matching records found.</p>';
    }
    return `<ul>${items.map(item => `<li>${item}</li>`).join('')}</ul>`;
}

function sortCounts(counts) {
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
}

function getFilterLabel() {
    if (currentFilter === 'all') return 'All reports';
    return REPORTER_LABELS[currentFilter] || currentFilter;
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
    initAIChat();
    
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
