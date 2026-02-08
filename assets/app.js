document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById("issueForm");
    const statusEl = document.getElementById("status");
    const navLinks = document.getElementById("navLinks");
    const machineBanner = document.getElementById("machineBanner");
    const machineLabel = document.getElementById("machineLabel");
    const machineFields = document.getElementById("machineFields");
    const subtitleText = document.getElementById("subtitleText");
    const modeToggle = document.getElementById("modeToggle");
    const openIssuesPanel = document.getElementById("openIssuesPanel");
    const openIssuesList = document.getElementById("openIssuesList");
    const reportedIssuesPanel = document.getElementById("reportedIssuesPanel");
    const reportedIssuesList = document.getElementById("reportedIssuesList");
    const reportModeBtn = document.getElementById("reportModeBtn");
    const reportedModeBtn = document.getElementById("reportedModeBtn");
    const resolveModeBtn = document.getElementById("resolveModeBtn");
    const qrOnlyNotice = document.getElementById("qrOnlyNotice");

    // Check if we came from a QR code (have query params)
    const params = new URLSearchParams(window.location.search);
    const buildingParam = params.get("building") || "";
    const machineParam = params.get("machine") || "";
    const machineCodeParam = params.get("machineCode") || "";
    const isFromQR = buildingParam && machineParam;

    let currentMode = 'report';
    let allReports = [];
    let isPinVerified = false;

    // Save a single report to API
    async function saveReport(report, pin) {
      const payload = pin ? { ...report, pin } : { ...report };
      try {
        const response = await fetch(API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await response.json();
        if (!response.ok) {
          return {
            success: false,
            error: data.error || 'Failed to save report',
            code: data.code || null
          };
        }
        return { success: data.success };
      } catch (err) {
        console.error('Failed to save report:', err);
        return { success: false, error: 'Failed to submit. Please try again.' };
      }
    }

    // Update a report (for resolving, escalating)
    async function updateReport(id, action, pin, extras = {}) {
      try {
        const response = await fetch(API_URL, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, action, pin, ...extras })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Failed to update');
        return data.success;
      } catch (err) {
        console.error('Failed to update report:', err);
        return false;
      }
    }

    // Set mode (report, reported, or resolve)
    window.setMode = function(mode) {
      currentMode = mode;
      
      // Reset all buttons
      reportModeBtn.classList.remove('active');
      reportedModeBtn.classList.remove('active');
      resolveModeBtn.classList.remove('active');
      
      // Hide all panels
      form.style.display = 'none';
      reportedIssuesPanel.style.display = 'none';
      openIssuesPanel.style.display = 'none';
      
      if (mode === 'report') {
        reportModeBtn.classList.add('active');
        form.style.display = 'block';
        subtitleText.textContent = "Select the issue and submit your report.";
      } else if (mode === 'reported') {
        reportedModeBtn.classList.add('active');
        reportedIssuesPanel.style.display = 'block';
        subtitleText.textContent = "View reported issues and track Fowler status.";
        loadReportedIssues();
      } else {
        resolveModeBtn.classList.add('active');
        openIssuesPanel.style.display = 'block';
        subtitleText.textContent = "Mark issues as resolved when fixed.";
        loadOpenIssues();
      }
      setStatus('');
    }

    // Load reported issues (view-only with Fowler tracking)
    async function loadReportedIssues() {
      allReports = await fetchReports();
      const openIssues = allReports.filter(r => 
        r.building === buildingParam && 
        r.machine === machineParam && 
        !r.resolvedAt
      ).sort((a, b) => new Date(b.reportedAt) - new Date(a.reportedAt));
      
      if (openIssues.length === 0) {
        reportedIssuesList.innerHTML = `
          <div class="no-issues">
            <div class="check">✅</div>
            <p>No open issues for this machine!</p>
          </div>
        `;
        return;
      }
      
      reportedIssuesList.innerHTML = openIssues.map(issue => {
        // Fowler service request status
        const fowlerStatus = getFowlerStatusHTML(issue);
        const isDown = isDownReport(issue);
        const statusBadge = isDown 
          ? '<span class="status-badge down compact">🔴 DOWN</span>'
          : '<span class="status-badge list-operational compact">🟢 Operational</span>';
        
        return `
          <div class="issue-card">
            <div class="issue-header">
              <span class="issue-type">${ISSUE_LABELS[issue.issueType] || issue.issueType}</span>
              <span class="issue-time">${new Date(issue.reportedAt).toLocaleDateString()}</span>
            </div>
            <div class="issue-status">${statusBadge}</div>
            ${isDown ? `<div class="issue-duration">⏱️ Down for: ${getDurationString(issue.reportedAt)}</div>` : ''}
            ${issue.description ? `<p class="issue-description">${issue.description}</p>` : ''}
            
            <!-- Fowler Service Request Section -->
            <div class="fowler-section">
              <div class="fowler-header">
                🔧 Fowler Service Request
              </div>
              ${fowlerStatus}
            </div>
          </div>
        `;
      }).join('');
    }

    // Load open issues for this machine
    async function loadOpenIssues() {
      allReports = await fetchReports();
      const openIssues = allReports.filter(r => 
        r.building === buildingParam && 
        r.machine === machineParam && 
        !r.resolvedAt
      ).sort((a, b) => new Date(a.reportedAt) - new Date(b.reportedAt));
      
      if (openIssues.length === 0) {
        openIssuesList.innerHTML = `
          <div class="no-issues">
            <div class="check">✅</div>
            <p>No open issues for this machine!</p>
          </div>
        `;
        return;
      }
      
      openIssuesList.innerHTML = openIssues.map(issue => {
        // Fowler service request status
        const fowlerStatus = getFowlerStatusHTML(issue);
        const isDown = isDownReport(issue);
        const statusBadge = isDown 
          ? '<span class="status-badge down compact">🔴 DOWN</span>'
          : '<span class="status-badge list-operational compact">🟢 Operational</span>';
        
        return `
          <div class="issue-card">
            <div class="issue-header">
              <span class="issue-type">${ISSUE_LABELS[issue.issueType] || issue.issueType}</span>
              <span class="issue-time">${new Date(issue.reportedAt).toLocaleDateString()}</span>
            </div>
            <div class="issue-status">${statusBadge}</div>
            ${isDown ? `<div class="issue-duration">⏱️ Down for: ${getDurationString(issue.reportedAt)}</div>` : ''}
            ${issue.description ? `<p class="issue-description">${issue.description}</p>` : ''}
            
            <!-- Fowler Service Request Section -->
            <div class="fowler-section">
              <div class="fowler-header">
                🔧 Fowler Service Request
              </div>
              ${fowlerStatus}
            </div>
            
            <button type="button" class="resolve-btn" onclick="resolveIssue('${issue.id}')">
              ✅ Mark as Resolved
            </button>
          </div>
        `;
      }).join('');
    }

    // Get Fowler status HTML
    function getFowlerStatusHTML(issue) {
      // Logic for Fowler Status HTML generation
      // Only show action buttons if PIN is verified
      if (!issue.fowlerOpenedAt) {
        const actionBtn = isPinVerified 
          ? `<button type="button" class="fowler-btn" onclick="openFowlerRequest('${issue.id}')">📞 Mark as Reported to Fowler</button>`
          : `<p class="pin-note">🔒 Enter management PIN to update</p>`;
        return `
          <div class="fowler-status">
            <span class="fowler-badge not-submitted">Not submitted</span>
            ${actionBtn}
          </div>
        `;
      } else if (!issue.fowlerClosedAt) {
        const actionBtn = isPinVerified 
          ? `<button type="button" class="fowler-btn opened" onclick="closeFowlerRequest('${issue.id}')">✅ Mark Fowler Request Closed</button>`
          : '';
        return `
          <div class="fowler-status">
            <span class="fowler-badge pending">⏳ Pending with Fowler</span>
            <div class="fowler-dates">
              <div>📅 Opened: ${new Date(issue.fowlerOpenedAt).toLocaleDateString()} ${new Date(issue.fowlerOpenedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
            </div>
            ${actionBtn}
          </div>
        `;
      } else {
        return `
          <div class="fowler-status">
            <span class="fowler-badge completed">✓ Fowler Completed</span>
            <div class="fowler-dates">
              <div>📅 Opened: ${new Date(issue.fowlerOpenedAt).toLocaleDateString()} ${new Date(issue.fowlerOpenedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
              <div>✅ Closed: ${new Date(issue.fowlerClosedAt).toLocaleDateString()} ${new Date(issue.fowlerClosedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</div>
            </div>
          </div>
        `;
      }
    }

    // Open Fowler service request
    window.openFowlerRequest = async function(issueId) {
      if (!isPinVerified) {
        alert("Please verify management PIN first.");
        return;
      }
      const pin = getCurrentPin();
      
      const success = await updateReport(issueId, 'escalate', pin);
      if (success) {
        setStatus('✓ Marked as reported to Fowler', 'success');
        if (currentMode === 'reported') loadReportedIssues();
        else loadOpenIssues();
      } else {
        setStatus('Failed to update. Verify PIN and try again.', 'error');
      }
    }

    // Close Fowler service request
    window.closeFowlerRequest = async function(issueId) {
       if (!isPinVerified) {
        alert("Please verify management PIN first.");
        return;
      }
      const pin = getCurrentPin();
      
      const success = await updateReport(issueId, 'fowler_complete', pin);
      if (success) {
        setStatus('✓ Fowler request marked as closed', 'success');
        if (currentMode === 'reported') loadReportedIssues();
        else loadOpenIssues();
      } else {
        setStatus('Failed to update. Verify PIN and try again.', 'error');
      }
    }

    // Resolve an issue
    window.resolveIssue = async function(issueId) {
      if (!isPinVerified) {
        alert("Please verify management PIN first.");
        return;
      }
      const pin = getCurrentPin();
      
      const success = await updateReport(issueId, 'resolve', pin);
      if (success) {
        setStatus('✓ Issue marked as resolved!', 'success');
        loadOpenIssues();
      } else {
        setStatus('Failed to resolve. Verify PIN and try again.', 'error');
      }
    }

    // Initialize PIN input handlers
    function initPinInputs() {
      const pinDigits = document.querySelectorAll('.pin-digit');
      pinDigits.forEach((input, index) => {
        input.addEventListener('input', (e) => {
          const value = e.target.value.replace(/[^0-9]/g, '');
          e.target.value = value;
          if (value) {
            input.classList.add('filled');
            if (index < pinDigits.length - 1) pinDigits[index + 1].focus();
          } else {
            input.classList.remove('filled');
          }
          verifyPin();
        });
        
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Backspace' && !e.target.value && index > 0) {
            pinDigits[index - 1].focus();
            pinDigits[index - 1].value = '';
            pinDigits[index - 1].classList.remove('filled');
          }
        });
        
        input.addEventListener('paste', (e) => {
          e.preventDefault();
          const paste = (e.clipboardData || window.clipboardData).getData('text');
          const digits = paste.replace(/[^0-9]/g, '').slice(0, 4);
          digits.split('').forEach((digit, i) => {
            if (pinDigits[i]) {
              pinDigits[i].value = digit;
              pinDigits[i].classList.add('filled');
            }
          });
          const nextEmpty = Array.from(pinDigits).findIndex(d => !d.value);
          if (nextEmpty !== -1) pinDigits[nextEmpty].focus();
          else pinDigits[3].focus();
          verifyPin();
        });
        
        input.addEventListener('focus', () => input.select());
      });
    }

    // Get current PIN from inputs
    function getCurrentPin() {
      const pinDigits = document.querySelectorAll('.pin-digit');
      return Array.from(pinDigits).map(d => d.value).join('');
    }

    let verifyTimeout;
    async function verifyPin() {
      const pinDigits = document.querySelectorAll('.pin-digit');
      const pinStatus = document.getElementById('pinStatus');
      const pin = getCurrentPin();
      
      // Reset styles partially
      pinDigits.forEach(d => {
        d.classList.remove('error', 'success');
        if (d.value) d.classList.add('filled');
      });
      
      if (pin.length === 4) {
        clearTimeout(verifyTimeout);
        verifyTimeout = setTimeout(async () => {
          const response = await fetch('/api/verify-pin', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({pin})
          });
          const result = await response.json();
          
          if (result.success) {
            isPinVerified = true;
            pinDigits.forEach(d => d.classList.add('success'));
            pinStatus.textContent = '✓ Verified';
            pinStatus.className = 'pin-status success';
            showManagementOptions();
          } else {
            isPinVerified = false;
            pinDigits.forEach(d => d.classList.add('error'));
            pinStatus.textContent = '✗ Incorrect PIN';
            pinStatus.className = 'pin-status error';
            hideManagementOptions();
          }
        }, 500); // 500ms debounce
      } else {
        isPinVerified = false;
        pinStatus.className = 'pin-status hidden';
        hideManagementOptions();
      }
    }

    function clearPinInputs() {
      const pinDigits = document.querySelectorAll('.pin-digit');
      const pinStatus = document.getElementById('pinStatus');
      pinDigits.forEach(d => {
        d.value = '';
        d.classList.remove('filled', 'error', 'success');
      });
      pinStatus.className = 'pin-status hidden';
      isPinVerified = false;
    }

    function showManagementOptions() {
      const machineStatusField = document.getElementById('machineStatusField');
      machineStatusField.style.display = 'block';
      if (isFromQR) {
        resolveModeBtn.style.display = 'block';
        reportedModeBtn.style.display = 'block';
      }
    }

    function hideManagementOptions() {
      const machineStatusField = document.getElementById('machineStatusField');
      machineStatusField.style.display = 'none';
      if (isFromQR) {
        resolveModeBtn.style.display = 'none';
        reportedModeBtn.style.display = 'none';
        if (currentMode === 'resolve' || currentMode === 'reported') setMode('report');
      }
    }

    function checkManagementMode() {
      const reporterType = form.reporterType.value;
      const pinField = document.getElementById('pinField');
      
      if (reporterType === 'management') {
        pinField.classList.add('show');
        if (isPinVerified) showManagementOptions();
        else hideManagementOptions();
      } else {
        pinField.classList.remove('show');
        clearPinInputs();
        hideManagementOptions();
      }
      
      if (isFromQR) modeToggle.style.display = 'flex';
      else {
        modeToggle.style.display = 'none';
        if (currentMode === 'resolve' || currentMode === 'reported') setMode('report');
      }
    }

    function setStatus(message, type) {
      statusEl.textContent = message;
      statusEl.className = "status " + (type || "");
    }

    function initPage() {
      if (isFromQR) {
        navLinks.classList.add("hidden");
        if (qrOnlyNotice) qrOnlyNotice.style.display = "none";
        const machineCodeSuffix = machineCodeParam ? ` · Machine Code ${machineCodeParam}` : "";
        machineLabel.textContent = `Building ${buildingParam} · ${machineParam}${machineCodeSuffix}`;
        machineBanner.style.display = "flex";
        machineFields.style.display = "none";
        form.building.value = buildingParam;
        form.machine.value = machineParam;
        form.machineCode.value = machineCodeParam;
        subtitleText.textContent = "Select the issue and submit your report.";
        modeToggle.style.display = 'flex';
        // Show "Reported" for everyone to view status, hide "Resolve" until PIN verified
        reportedModeBtn.style.display = 'block';
        resolveModeBtn.style.display = 'none';
        form.reporterType.addEventListener('change', checkManagementMode);
      } else {
        machineBanner.style.display = "none";
        machineFields.style.display = "block";
        subtitleText.textContent = "Reporting is only available by scanning the QR code on a machine.";
        if (qrOnlyNotice) qrOnlyNotice.style.display = "block";
        form.style.display = "none";
        modeToggle.style.display = "none";
      }
    }

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      setStatus("");

      if (!isFromQR) {
        setStatus("Reporting is only available via the machine QR code.", "error");
        return;
      }

      const building = form.building.value.trim();
      const machine = form.machine.value.trim();
      const machineCode = form.machineCode ? form.machineCode.value.trim() : "";
      const reporterType = form.reporterType.value.trim();
      const issueType = form.issueType.value.trim();

      if (!building || !machine || !reporterType || !issueType) {
        setStatus("Please fill in all required fields.", "error");
        return;
      }

      const pin = getCurrentPin();

      // Verify management PIN if management is selected
      if (reporterType === 'management' && !isPinVerified) {
        setStatus("Please enter the correct management PIN.", "error");
        return;
      }

      const machineStatus = reporterType === 'management' ? form.machineStatus.value : 'operational';
      const isDown = reporterType === 'management' && machineStatus === 'down';
      
      const payload = {
        id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
        building,
        machine,
        reporterType,
        issueType,
        description: form.description.value.trim(),
        photoName: form.photo.files[0] ? form.photo.files[0].name : null,
        reportedAt: new Date().toISOString(),
        isDown: isDown,
      };
      if (machineCode) payload.machineCode = machineCode;

      try {
        setStatus("Submitting...", "");
        const result = await saveReport(payload, reporterType === 'management' ? pin : null);
        
        if (result.success) {
          setStatus("✓ Thank you! Your report has been submitted.", "success");
          form.reporterType.value = "";
          form.issueType.value = "";
          form.description.value = "";
          form.photo.value = "";
        } else {
          setStatus(result.error || "Failed to submit. Please try again.", "error");
        }
      } catch (err) {
        console.error("Submit error:", err);
        setStatus("Failed to submit. Please try again.", "error");
      }
    });

    initPage();
    initPinInputs();
});
