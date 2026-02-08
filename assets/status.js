let allReports = [];
let selectedReportId = null;
let pendingAction = null; // 'resolve', 'escalate', 'delete', 'fowler_complete'
let currentMachineGroups = [];
let isManagementMode = false;
const statusFilters = {
    building: 'all',
    state: 'all',
    search: ''
};

const QR_LOG_API = '/api/qr-log';
const DEFAULT_BUILDINGS = ['A', 'B', 'C', 'D', 'E'];
const DEFAULT_MACHINES_PER_BUILDING = {
    'Washers': [1, 2, 3],
    'Dryers': [1, 2, 3]
};

async function fetchRegisteredMachines() {
    try {
        const response = await fetch(QR_LOG_API);
        const data = await response.json();
        return data.qrCodes || [];
    } catch (err) {
        console.error('Failed to fetch QR log:', err);
        return [];
    }
}

function buildMachineGroups(registeredMachines) {
    if (!registeredMachines || registeredMachines.length === 0) {
        return DEFAULT_BUILDINGS.map(building => ({
            building,
            machines: [
                ...DEFAULT_MACHINES_PER_BUILDING.Washers.map(num => `Washer ${num}`),
                ...DEFAULT_MACHINES_PER_BUILDING.Dryers.map(num => `Dryer ${num}`)
            ]
        }));
    }

    const byBuilding = {};
    registeredMachines.forEach(entry => {
        if (!entry || !entry.building || !entry.machine) return;
        if (!byBuilding[entry.building]) {
            byBuilding[entry.building] = new Set();
        }
        byBuilding[entry.building].add(entry.machine);
    });

    return Object.keys(byBuilding)
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
        .map(building => ({
            building,
            machines: Array.from(byBuilding[building]).sort((a, b) =>
                a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
            )
        }));
}

function getMachineState(building, machineName, reports) {
    const openReports = reports.filter(r =>
        r.building === building &&
        r.machine === machineName &&
        !r.resolvedAt
    );

    if (openReports.some(isDownReport)) return 'down';
    if (openReports.length > 0) return 'reported';
    return 'operational';
}

function machineMatchesFilters(building, machineName, reports) {
    if (statusFilters.building !== 'all' && statusFilters.building !== building) {
        return false;
    }

    if (statusFilters.search) {
        const target = `${building} ${machineName}`.toLowerCase();
        if (!target.includes(statusFilters.search)) {
            return false;
        }
    }

    if (statusFilters.state === 'all') {
        return true;
    }

    const state = getMachineState(building, machineName, reports);
    if (statusFilters.state === 'open') {
        return state === 'down' || state === 'reported';
    }
    return state === statusFilters.state;
}

function filterMachineGroups(machineGroups, reports) {
    return machineGroups
        .map(group => ({
            building: group.building,
            machines: group.machines.filter(name => machineMatchesFilters(group.building, name, reports))
        }))
        .filter(group => group.machines.length > 0);
}

function getMachineCount(machineGroups) {
    return machineGroups.reduce((total, group) => total + group.machines.length, 0);
}

function updateFilterCount(filteredCount, totalCount) {
    const filterCount = document.getElementById('statusFilterCount');
    if (!filterCount) return;

    if (totalCount === 0) {
        filterCount.textContent = 'No machines configured';
        return;
    }

    if (filteredCount === totalCount) {
        filterCount.textContent = `Showing all ${totalCount} machines`;
        return;
    }

    filterCount.textContent = `Showing ${filteredCount} of ${totalCount} machines`;
}

function syncBuildingFilterOptions(machineGroups) {
    const buildingFilter = document.getElementById('statusBuildingFilter');
    if (!buildingFilter) return;

    const selectedValue = statusFilters.building;
    const buildings = machineGroups.map(group => group.building);

    buildingFilter.innerHTML = '';
    const allOption = document.createElement('option');
    allOption.value = 'all';
    allOption.textContent = 'All Buildings';
    buildingFilter.appendChild(allOption);

    buildings.forEach(building => {
        const option = document.createElement('option');
        option.value = building;
        option.textContent = `Building ${building}`;
        buildingFilter.appendChild(option);
    });

    if (selectedValue !== 'all' && !buildings.includes(selectedValue)) {
        statusFilters.building = 'all';
    }
    buildingFilter.value = statusFilters.building;
}

function setManagementMode(enabled) {
    isManagementMode = enabled;
    const viewBtn = document.getElementById('statusViewBtn');
    const manageBtn = document.getElementById('statusManageBtn');
    if (viewBtn && manageBtn) {
        viewBtn.classList.toggle('active', !enabled);
        manageBtn.classList.toggle('active', enabled);
    }
    if (!enabled) {
        closeModal();
        closeAuthModal();
        clearAuthPin();
    }
    if (currentMachineGroups.length) {
        renderStatusPage(allReports, currentMachineGroups);
    }
}

function renderStatusPage(reports, machineGroups) {
    allReports = reports;

    // Calculate System Status
    const openIssues = reports.filter(r => !r.resolvedAt);
    const downReports = openIssues.filter(isDownReport);
    const downCount = new Set(downReports.map(r => `${r.building}-${r.machine}`)).size;
    const systemStatus = document.getElementById('systemStatus');
    const indicator = systemStatus.querySelector('.indicator');
    const statusText = systemStatus.querySelector('.text');

    if (downCount === 0) {
        systemStatus.className = 'system-status status-good';
        indicator.className = 'indicator'; // Reset
        statusText.textContent = 'All Systems Operational';
    } else if (downCount < 3) {
        systemStatus.className = 'system-status status-warning';
        indicator.className = 'indicator';
        statusText.textContent = `${downCount} Machine${downCount > 1 ? 's' : ''} Reported Down`;
    } else {
        systemStatus.className = 'system-status status-critical';
        indicator.className = 'indicator';
        statusText.textContent = `High Volume: ${downCount} Machines Down`;
    }

    const filteredGroups = filterMachineGroups(machineGroups, reports);
    const totalMachineCount = getMachineCount(machineGroups);
    const filteredMachineCount = getMachineCount(filteredGroups);
    updateFilterCount(filteredMachineCount, totalMachineCount);

    const grid = document.getElementById('machineGrid');
    grid.innerHTML = '';

    if (filteredMachineCount === 0) {
        grid.innerHTML = '<p class="empty-state">No machines match the current filters.</p>';
        return;
    }

    filteredGroups.forEach(group => {
        const building = group.building;
        const buildingSection = document.createElement('div');
        buildingSection.className = 'building-section';
        buildingSection.innerHTML = `<h2>Building ${building}</h2>`;

        const machineList = document.createElement('div');
        machineList.className = 'machine-list';

        group.machines.forEach(name => {
            renderMachineCard(machineList, building, name, reports);
        });

        buildingSection.appendChild(machineList);
        grid.appendChild(buildingSection);
    });
}

function renderMachineCard(container, building, name, reports) {
    const openReports = reports.filter(r =>
        r.building === building &&
        r.machine === name &&
        !r.resolvedAt
    );
    const downReport = openReports.find(isDownReport);
    const activeReport = downReport || openReports[0];

    const card = document.createElement('div');
    const isDown = !!downReport;

    if (isManagementMode) {
        if (activeReport) {
            card.className = `machine-card ${isDown ? 'error' : 'warning'}`;

            const statusBadge = isDown 
                ? '<span class="status-badge down">🚨 DOWN</span>'
                : '<span class="status-badge warning">🟡 Reported</span>';

            const fowlerInfo = isDown ? (() => {
                if (activeReport.fowlerOpenedAt && activeReport.fowlerClosedAt) {
                    return `
                    <div class="fowler-info completed">
                        🔧 Fowler: ✓ Completed
                    </div>
                    <div class="fowler-meta">
                        Opened: ${new Date(activeReport.fowlerOpenedAt).toLocaleString()}
                    </div>
                    <div class="fowler-meta">
                        Closed: ${new Date(activeReport.fowlerClosedAt).toLocaleString()}
                    </div>
                `;
                }
                if (activeReport.fowlerOpenedAt) {
                    return `
                    <div class="fowler-info pending">
                        🔧 Fowler: Pending
                    </div>
                    <div class="fowler-meta">
                        Opened: ${new Date(activeReport.fowlerOpenedAt).toLocaleString()}
                    </div>
                `;
                }
                return `
                    <div class="fowler-info muted">
                        🔧 Fowler: Not submitted
                    </div>
                `;
            })() : '';

            const fowlerTicket = isDown && activeReport.ticketNumber
                ? `<div class="fowler-ticket">Ticket: ${activeReport.ticketNumber}</div>`
                : '';

            const downDetails = isDown ? `
            <div class="down-details" data-details-for="${activeReport.id}">
                <div class="down-details-title">Fowler Details</div>
                ${fowlerInfo}
                ${fowlerTicket}
            </div>
        ` : '';

            const detailsToggle = isDown
                ? `<button class="btn-manage subtle" data-toggle-details="${activeReport.id}" type="button">View Fowler Details</button>`
                : '';

            card.innerHTML = `
            <div class="machine-header">
                <div class="machine-name">${name}</div>
                ${statusBadge}
            </div>
            <div class="issue-details">
                <strong>${ISSUE_LABELS[activeReport.issueType] || activeReport.issueType}</strong>
                <p>${activeReport.description || 'No description provided.'}</p>
                <div class="meta">Reported ${getDurationSince(activeReport.reportedAt)} ago</div>
                ${downDetails}
            </div>
            ${detailsToggle}
            <button class="btn-manage" data-report-id="${activeReport.id}">Manage</button>
        `;
        } else {
            card.className = 'machine-card success';
            card.innerHTML = `
      <div class="machine-header">
        <div class="machine-name">${name}</div>
        <span class="status-badge list-operational">✅ OK</span>
      </div>
      <div class="issue-details">
        <p class="operational-note">Operational</p>
      </div>
    `;
        }
    } else {
        if (isDown) {
            card.className = 'machine-card error';
            card.innerHTML = `
      <div class="machine-header">
        <div class="machine-name">${name}</div>
        <span class="status-badge down">🚨 DOWN</span>
      </div>
      <div class="issue-details">
        <p class="operational-note">Reported down</p>
      </div>
    `;
        } else {
            card.className = 'machine-card success';
            card.innerHTML = `
      <div class="machine-header">
        <div class="machine-name">${name}</div>
        <span class="status-badge list-operational">✅ OK</span>
      </div>
      <div class="issue-details">
        <p class="operational-note">Operational</p>
      </div>
    `;
        }
    }

    container.appendChild(card);
}

// Modal Logic
function openManagementModal(reportId) {
    if (!isManagementMode) return;
    selectedReportId = reportId;
    const report = allReports.find(r => r.id === reportId);
    if (!report) return;

    const modal = document.getElementById('managementModal');
    const details = document.getElementById('modalIssueDetails');

    document.getElementById('resolveInputs').style.display = 'none';
    document.getElementById('escalateInputs').style.display = 'none';
    document.getElementById('fowlerCompleteInputs').style.display = 'none';

    // Determine available actions based on state
    const isFowler = !!report.fowlerOpenedAt && !report.fowlerClosedAt;

    const machineType = report.machine.includes('Washer') ? 'Washer' : 'Dryer';
    const icon = machineType === 'Washer' ? '🧺' : '🌬️';

    let fowlerStatus = '';
        let actionButtons = `
        <button class="btn-resolve" data-action="resolve">✅ Mark Resolved</button>
        <button class="btn-escalate" data-action="escalate">🔧 Call Fowler</button>
    `;

    if (isFowler) {
        fowlerStatus = `
      <div class="fowler-status-box">
        <strong>🔧 With Fowler Service</strong><br>
        <span class="fowler-status-meta">Since: ${new Date(report.fowlerOpenedAt).toLocaleString()}</span>
        ${report.ticketNumber ? `<br><span class="fowler-status-meta">Ticket: ${report.ticketNumber}</span>` : ''}
      </div>
    `;
                actionButtons = `
            <button class="btn-resolve" data-action="complete_fowler">✅ Fowler Completed Fix</button>
        `;
    }

    details.innerHTML = `
    <div class="modal-title">
      ${icon} Building ${report.building} - ${report.machine}
    </div>
    <div class="modal-subtitle">
      Reported by: ${REPORTER_LABELS[report.reporterType] || report.reporterType} <br>
      ${new Date(report.reportedAt).toLocaleString()}
    </div>
    ${fowlerStatus}
    <div class="modal-description">
      <strong>Description:</strong><br>
      ${report.description || 'No description provided.'}
    </div>
  `;

    // Update action buttons area if needed (re-rendering that part of DOM)
    const actionContainer = modal.querySelector('.action-buttons');
    if (actionContainer) {
        actionContainer.innerHTML = actionButtons;
        bindActionButtons(actionContainer);
    }

    modal.style.display = 'flex';
}

function closeModal() {
    document.getElementById('managementModal').style.display = 'none';
    selectedReportId = null;
    // Clear PIN and reset inputs when closing the main modal
    clearAuthPin();
    document.getElementById('resolveNotes').value = '';
    document.getElementById('ticketNumber').value = '';
    document.getElementById('fowlerNotes').value = '';
}

function closeAuthModal() {
    document.getElementById('authModal').style.display = 'none';
    // Don't clear PIN here - we need it for the follow-up action
}

function clearAuthPin() {
    document.getElementById('authPin').value = '';
}

function bindActionButtons(container) {
    const actionButtons = container.querySelectorAll('[data-action]');
    actionButtons.forEach(button => {
        button.addEventListener('click', () => {
            const action = button.dataset.action;
            if (action === 'resolve') {
                resolveIssue();
            } else if (action === 'escalate') {
                escalateToFowler();
            } else if (action === 'complete_fowler') {
                completeFowler();
            }
        });
    });
}

// AUTH FLOW
function triggerAuth(action) {
    pendingAction = action;
    document.getElementById('authModal').style.display = 'flex';
    document.getElementById('authPin').focus();
}

async function verifyPinAndProceed() {
    const pin = document.getElementById('authPin').value;
    if (!pin) return;

    const isValid = await verifyPin(pin);
    if (isValid) {
        closeAuthModal();
        // Execute the pending action
        if (pendingAction === 'resolve') {
            document.getElementById('resolveInputs').style.display = 'block';
            document.getElementById('escalateInputs').style.display = 'none';
            document.getElementById('fowlerCompleteInputs').style.display = 'none';
        } else if (pendingAction === 'escalate') {
            document.getElementById('escalateInputs').style.display = 'block';
            document.getElementById('resolveInputs').style.display = 'none';
            document.getElementById('fowlerCompleteInputs').style.display = 'none';
        } else if (pendingAction === 'complete_fowler') {
            document.getElementById('fowlerCompleteInputs').style.display = 'block';
            document.getElementById('resolveInputs').style.display = 'none';
            document.getElementById('escalateInputs').style.display = 'none';
        } else if (pendingAction === 'enable_management') {
            setManagementMode(true);
        } else if (pendingAction === 'delete') {
            if (confirm("Are you sure you want to permanently delete this report?")) {
                performDelete(pin);
            }
        }
        pendingAction = null;
    } else {
        alert("Invalid PIN");
    }
}

// UI Action Handlers (Buttons inside modal)
function resolveIssue() {
    triggerAuth('resolve');
}

function escalateToFowler() {
    triggerAuth('escalate');
}

function completeFowler() {
    triggerAuth('complete_fowler');
}

function deleteReport() {
    triggerAuth('delete');
}

// API Actions
async function confirmResolve() {
    // Re-use entered PIN (persists in input even if modal closed) - simple DX
    const authPin = document.getElementById('authPin').value;
    if (!authPin) return alert("Session expired. Please start again.");

    const notes = document.getElementById('resolveNotes').value;

    try {
        const res = await fetch(API_URL, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: selectedReportId,
                pin: authPin,
                action: 'resolve',
                notes: notes
            })
        });

        if (res.ok) {
            closeModal();
            init();
        } else {
            const data = await res.json();
            alert(data.error || "Failed to resolve");
        }
    } catch (e) {
        console.error(e);
        alert("Error connecting to server");
    }
}

async function confirmEscalate() {
    const authPin = document.getElementById('authPin').value;
    const ticket = document.getElementById('ticketNumber').value;

    try {
        const res = await fetch(API_URL, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: selectedReportId,
                pin: authPin,
                action: 'escalate',
                ticketNumber: ticket
            })
        });

        if (res.ok) {
            closeModal();
            init();
        } else {
            alert("Failed to escalate");
        }
    } catch (e) {
        alert("Error connecting to server");
    }
}

async function confirmFowlerComplete() {
    const authPin = document.getElementById('authPin').value;
    const notes = document.getElementById('fowlerNotes').value;

    try {
        const res = await fetch(API_URL, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: selectedReportId,
                pin: authPin,
                action: 'fowler_complete',
                notes: notes
            })
        });

        if (res.ok) {
            closeModal();
            init(); // Refresh data
        } else {
            alert("Failed to update");
        }
    } catch (e) {
        alert("Error connecting to server");
    }
}

async function performDelete(pin) {
    try {
        const res = await fetch(API_URL, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id: selectedReportId,
                pin: pin
            })
        });

        if (res.ok) {
            closeModal();
            init();
        } else {
            alert("Failed to delete");
        }
    } catch (e) {
        alert("Error connecting to server");
    }
}

async function verifyPin(pin) {
    try {
        const response = await fetch('/api/verify-pin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ pin })
        });
        const data = await response.json();
        return data.success;
    } catch (err) {
        console.error('PIN verification failed:', err);
        return false;
    }
}

async function init() {
    const grid = document.getElementById('machineGrid');
    grid.innerHTML = '<div class="loading-spinner"></div>';

    try {
        const [reports, registeredMachines] = await Promise.all([
            fetchReports(),
            fetchRegisteredMachines()
        ]);
        currentMachineGroups = buildMachineGroups(registeredMachines);
        syncBuildingFilterOptions(currentMachineGroups);
        renderStatusPage(reports, currentMachineGroups);
    } catch (e) {
        grid.innerHTML = '<p class="error">Failed to load status. Please try refreshing.</p>';
    }
}

function setupEventListeners() {
    const refreshBtn = document.getElementById('refreshBtn');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', init);
    }

    const statusViewBtn = document.getElementById('statusViewBtn');
    if (statusViewBtn) {
        statusViewBtn.addEventListener('click', () => setManagementMode(false));
    }

    const statusManageBtn = document.getElementById('statusManageBtn');
    if (statusManageBtn) {
        statusManageBtn.addEventListener('click', () => {
            if (!isManagementMode) {
                triggerAuth('enable_management');
            }
        });
    }

    const statusBuildingFilter = document.getElementById('statusBuildingFilter');
    if (statusBuildingFilter) {
        statusBuildingFilter.addEventListener('change', (event) => {
            statusFilters.building = event.target.value;
            renderStatusPage(allReports, currentMachineGroups);
        });
    }

    const statusStateFilter = document.getElementById('statusStateFilter');
    if (statusStateFilter) {
        statusStateFilter.addEventListener('change', (event) => {
            statusFilters.state = event.target.value;
            renderStatusPage(allReports, currentMachineGroups);
        });
    }

    const statusSearchInput = document.getElementById('statusSearchInput');
    if (statusSearchInput) {
        statusSearchInput.addEventListener('input', (event) => {
            statusFilters.search = event.target.value.trim().toLowerCase();
            renderStatusPage(allReports, currentMachineGroups);
        });
    }

    const statusClearFiltersBtn = document.getElementById('statusClearFiltersBtn');
    if (statusClearFiltersBtn) {
        statusClearFiltersBtn.addEventListener('click', () => {
            statusFilters.building = 'all';
            statusFilters.state = 'all';
            statusFilters.search = '';

            if (statusBuildingFilter) statusBuildingFilter.value = 'all';
            if (statusStateFilter) statusStateFilter.value = 'all';
            if (statusSearchInput) statusSearchInput.value = '';

            renderStatusPage(allReports, currentMachineGroups);
        });
    }

    const closeManagementModalBtn = document.getElementById('closeManagementModalBtn');
    if (closeManagementModalBtn) {
        closeManagementModalBtn.addEventListener('click', closeModal);
    }

    const closeAuthModalBtn = document.getElementById('closeAuthModalBtn');
    if (closeAuthModalBtn) {
        closeAuthModalBtn.addEventListener('click', closeAuthModal);
    }

    const confirmResolveBtn = document.getElementById('confirmResolveBtn');
    if (confirmResolveBtn) {
        confirmResolveBtn.addEventListener('click', confirmResolve);
    }

    const confirmEscalateBtn = document.getElementById('confirmEscalateBtn');
    if (confirmEscalateBtn) {
        confirmEscalateBtn.addEventListener('click', confirmEscalate);
    }

    const confirmFowlerCompleteBtn = document.getElementById('confirmFowlerCompleteBtn');
    if (confirmFowlerCompleteBtn) {
        confirmFowlerCompleteBtn.addEventListener('click', confirmFowlerComplete);
    }

    const deleteReportBtn = document.getElementById('deleteReportBtn');
    if (deleteReportBtn) {
        deleteReportBtn.addEventListener('click', deleteReport);
    }

    const verifyPinBtn = document.getElementById('verifyPinBtn');
    if (verifyPinBtn) {
        verifyPinBtn.addEventListener('click', verifyPinAndProceed);
    }

    // Allow Enter key to submit PIN
    const authPinInput = document.getElementById('authPin');
    if (authPinInput) {
        authPinInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                verifyPinAndProceed();
            }
        });
    }

    const actionContainer = document.querySelector('#managementModal .action-buttons');
    if (actionContainer) {
        bindActionButtons(actionContainer);
    }

    const grid = document.getElementById('machineGrid');
    if (grid) {
        grid.addEventListener('click', event => {
            const target = event.target;
            if (target && target.matches('[data-toggle-details]')) {
                if (!isManagementMode) return;
                const reportId = target.getAttribute('data-toggle-details');
                const details = grid.querySelector(`[data-details-for="${reportId}"]`);
                if (details) {
                    const isHidden = details.style.display === 'none' || !details.style.display;
                    details.style.display = isHidden ? 'block' : 'none';
                    target.textContent = isHidden ? 'Hide Fowler Details' : 'View Fowler Details';
                }
                return;
            }
            if (target && target.matches('[data-report-id]')) {
                if (!isManagementMode) return;
                const reportId = target.getAttribute('data-report-id');
                if (reportId) openManagementModal(reportId);
            }
        });
    }
    
    // Close modals when clicking overlay
    const managementModal = document.getElementById('managementModal');
    if (managementModal) {
        managementModal.addEventListener('click', (e) => {
            if (e.target === managementModal) closeModal();
        });
    }
    
    const authModal = document.getElementById('authModal');
    if (authModal) {
        authModal.addEventListener('click', (e) => {
            if (e.target === authModal) closeAuthModal();
        });
    }
}

// Initial load
document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    init();
});
