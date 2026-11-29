/**
 * GreenCloud: Smart Resource Optimization & Energy Management System
 * Frontend Dashboard Controller
 * ==================================================================
 * - Polls Flask backend (/api/metrics, /api/history, /api/alerts)
 * - Renders dynamic Chart.js visualizations
 * - Updates circular SVG Green Score gauge
 * - Evaluates dynamic recommendations
 * - Handles HTML5 Web Notification API with deduplication & cooldown
 */

(function () {
  'use strict';

  // =========================================================================
  // APPLICATION STATE
  // =========================================================================
  const state = {
    isMonitoring: true,
    pollingIntervalMs: 3000,
    pollTimer: null,
    
    // Notifications Configuration
    notificationsEnabled: true,
    notificationIntervalSec: 300, // 5 minutes check
    lastNotificationTime: {},      // Cooldown tracking per resource: { 'CPU': timestamp }
    notifCheckTimer: null,

    // Active Thresholds
    thresholds: {
      cpu_threshold: 80,
      ram_threshold: 85,
      disk_threshold: 90,
      battery_threshold: 20
    },

    // Latest fetched metrics
    latestMetrics: null,

    // Charts
    timelineChart: null,
    diskChart: null,
    maxHistoryPoints: 25
  };

  // =========================================================================
  // DOM REFERENCES
  // =========================================================================
  const dom = {
    // Nav & Status
    livePulse: document.getElementById('livePulse'),
    monitorStatusText: document.getElementById('monitorStatusText'),
    lastUpdatedTime: document.getElementById('lastUpdatedTime'),
    toggleMonitorBtn: document.getElementById('toggleMonitorBtn'),
    toggleMonitorLabel: document.getElementById('toggleMonitorLabel'),
    refreshNowBtn: document.getElementById('refreshNowBtn'),
    notifSettingsBtn: document.getElementById('notifSettingsBtn'),
    notifBadge: document.getElementById('notifBadge'),
    openConfigBtn: document.getElementById('openConfigBtn'),
    projectInfoBtn: document.getElementById('projectInfoBtn'),

    // Meta Header
    nodeName: document.getElementById('nodeName'),
    systemUptime: document.getElementById('systemUptime'),
    systemHealthPill: document.getElementById('systemHealthPill'),
    systemHealthText: document.getElementById('systemHealthText'),

    // Alert Banner
    liveAlertBanner: document.getElementById('liveAlertBanner'),
    alertBannerTitle: document.getElementById('alertBannerTitle'),
    alertBannerMessage: document.getElementById('alertBannerMessage'),
    dismissAlertBannerBtn: document.getElementById('dismissAlertBannerBtn'),

    // Green Score
    greenScoreVal: document.getElementById('greenScoreVal'),
    scoreMeterRing: document.getElementById('scoreMeterRing'),
    scoreRatingTag: document.getElementById('scoreRatingTag'),
    scoreSummaryDesc: document.getElementById('scoreSummaryDesc'),
    penaltyCpu: document.getElementById('penaltyCpu'),
    penaltyRam: document.getElementById('penaltyRam'),
    penaltyDisk: document.getElementById('penaltyDisk'),
    toggleScoreFormulaBtn: document.getElementById('toggleScoreFormulaBtn'),
    scoreFormulaContent: document.getElementById('scoreFormulaContent'),

    // CPU Card
    cpuUsageVal: document.getElementById('cpuUsageVal'),
    cpuFreqVal: document.getElementById('cpuFreqVal'),
    cpuCoresLabel: document.getElementById('cpuCoresLabel'),
    cpuStatusBadge: document.getElementById('cpuStatusBadge'),
    cpuProgressBar: document.getElementById('cpuProgressBar'),
    cpuThresholdLabel: document.getElementById('cpuThresholdLabel'),

    // RAM Card
    ramUsageVal: document.getElementById('ramUsageVal'),
    ramUsedVal: document.getElementById('ramUsedVal'),
    ramTotalLabel: document.getElementById('ramTotalLabel'),
    ramAvailableVal: document.getElementById('ramAvailableVal'),
    ramStatusBadge: document.getElementById('ramStatusBadge'),
    ramProgressBar: document.getElementById('ramProgressBar'),
    ramThresholdLabel: document.getElementById('ramThresholdLabel'),

    // Disk Card
    diskUsageVal: document.getElementById('diskUsageVal'),
    diskUsedVal: document.getElementById('diskUsedVal'),
    diskMountLabel: document.getElementById('diskMountLabel'),
    diskFreeVal: document.getElementById('diskFreeVal'),
    diskStatusBadge: document.getElementById('diskStatusBadge'),
    diskProgressBar: document.getElementById('diskProgressBar'),
    diskThresholdLabel: document.getElementById('diskThresholdLabel'),
    diskLegendUsed: document.getElementById('diskLegendUsed'),
    diskLegendFree: document.getElementById('diskLegendFree'),

    // Battery Card
    batteryUsageVal: document.getElementById('batteryUsageVal'),
    batteryPowerSource: document.getElementById('batteryPowerSource'),
    batteryTypeLabel: document.getElementById('batteryTypeLabel'),
    batteryStatusBadge: document.getElementById('batteryStatusBadge'),
    batteryProgressBar: document.getElementById('batteryProgressBar'),
    batteryEstTime: document.getElementById('batteryEstTime'),
    batteryThresholdLabel: document.getElementById('batteryThresholdLabel'),

    // Recommendations & Processes
    recommendationsList: document.getElementById('recommendationsList'),
    recsCountBadge: document.getElementById('recsCountBadge'),
    processTableBody: document.getElementById('processTableBody'),

    // Alerts
    alertsTableBody: document.getElementById('alertsTableBody'),
    triggerDemoAlertBtn: document.getElementById('triggerDemoAlertBtn'),
    clearAlertsBtn: document.getElementById('clearAlertsBtn'),

    // Modals
    configModal: document.getElementById('configModal'),
    closeConfigModalBtn: document.getElementById('closeConfigModalBtn'),
    settingsForm: document.getElementById('settingsForm'),
    resetDefaultsBtn: document.getElementById('resetDefaultsBtn'),
    inputCpuThreshold: document.getElementById('inputCpuThreshold'),
    inputRamThreshold: document.getElementById('inputRamThreshold'),
    inputDiskThreshold: document.getElementById('inputDiskThreshold'),
    inputBatteryThreshold: document.getElementById('inputBatteryThreshold'),
    valCpuThreshold: document.getElementById('valCpuThreshold'),
    valRamThreshold: document.getElementById('valRamThreshold'),
    valDiskThreshold: document.getElementById('valDiskThreshold'),
    valBatteryThreshold: document.getElementById('valBatteryThreshold'),

    notifModal: document.getElementById('notifModal'),
    closeNotifModalBtn: document.getElementById('closeNotifModalBtn'),
    closeNotifModalBtn2: document.getElementById('closeNotifModalBtn2'),
    requestPermissionBtn: document.getElementById('requestPermissionBtn'),
    sendTestNotifBtn: document.getElementById('sendTestNotifBtn'),
    notifPermissionDot: document.getElementById('notifPermissionDot'),
    notifPermissionStatus: document.getElementById('notifPermissionStatus'),
    notifPermissionDesc: document.getElementById('notifPermissionDesc'),
    toggleNotificationsActive: document.getElementById('toggleNotificationsActive'),

    projectModal: document.getElementById('projectModal'),
    closeProjectModalBtn: document.getElementById('closeProjectModalBtn'),
    closeProjectModalBtn2: document.getElementById('closeProjectModalBtn2')
  };

  // =========================================================================
  // INITIALIZATION
  // =========================================================================
  function init() {
    initCharts();
    initEventListeners();
    updateNotificationPermissionUI();

    // Fetch initial settings & history
    fetchSettings();
    fetchHistory();
    fetchAlerts();
    fetchProcesses();

    // Start live monitoring loop
    startMonitoring();

    // Start 5-minute notification audit cycle
    startNotificationCheckCycle();
  }

  // =========================================================================
  // CHART INITIALIZATION (Chart.js)
  // =========================================================================
  function initCharts() {
    const timelineCtx = document.getElementById('timelineChart');
    if (timelineCtx && window.Chart) {
      state.timelineChart = new Chart(timelineCtx, {
        type: 'line',
        data: {
          labels: [],
          datasets: [
            {
              label: 'CPU Usage (%)',
              data: [],
              borderColor: '#0284c7',
              backgroundColor: 'rgba(2, 132, 199, 0.08)',
              borderWidth: 2.2,
              tension: 0.35,
              fill: true,
              pointRadius: 2,
              pointHoverRadius: 5
            },
            {
              label: 'RAM Usage (%)',
              data: [],
              borderColor: '#9333ea',
              backgroundColor: 'rgba(147, 51, 234, 0.08)',
              borderWidth: 2.2,
              tension: 0.35,
              fill: true,
              pointRadius: 2,
              pointHoverRadius: 5
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: { duration: 400 },
          scales: {
            y: {
              min: 0,
              max: 100,
              ticks: {
                stepSize: 20,
                callback: function (val) { return val + '%'; }
              },
              grid: { color: 'rgba(226, 232, 240, 0.6)' }
            },
            x: {
              grid: { display: false },
              ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 }
            }
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (ctx) { return ctx.dataset.label + ': ' + ctx.parsed.y.toFixed(1) + '%'; }
              }
            }
          }
        }
      });
    }

    const diskCtx = document.getElementById('diskChart');
    if (diskCtx && window.Chart) {
      state.diskChart = new Chart(diskCtx, {
        type: 'doughnut',
        data: {
          labels: ['Used Storage (GB)', 'Available Free (GB)'],
          datasets: [
            {
              data: [0, 100],
              backgroundColor: ['#059669', '#e2e8f0'],
              hoverBackgroundColor: ['#047857', '#cbd5e1'],
              borderWidth: 0,
              cutout: '72%'
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (ctx) { return ' ' + ctx.label + ': ' + ctx.parsed + ' GB'; }
              }
            }
          }
        }
      });
    }
  }

  // =========================================================================
  // MONITORING CONTROL (START / PAUSE / REFRESH)
  // =========================================================================
  function startMonitoring() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
    }
    state.isMonitoring = true;
    updateMonitoringUI(true);
    fetchMetrics(); // Immediate first fetch
    state.pollTimer = setInterval(fetchMetrics, state.pollingIntervalMs);
  }

  function pauseMonitoring() {
    if (state.pollTimer) {
      clearInterval(state.pollTimer);
      state.pollTimer = null;
    }
    state.isMonitoring = false;
    updateMonitoringUI(false);
  }

  function updateMonitoringUI(isActive) {
    if (isActive) {
      dom.livePulse.classList.remove('pulse-paused');
      dom.monitorStatusText.textContent = 'Live Monitoring';
      dom.toggleMonitorLabel.textContent = 'Pause';
      dom.toggleMonitorBtn.title = 'Click to pause metric polling';
    } else {
      dom.livePulse.classList.add('pulse-paused');
      dom.monitorStatusText.textContent = 'Monitoring Paused';
      dom.toggleMonitorLabel.textContent = 'Resume';
      dom.toggleMonitorBtn.title = 'Click to resume metric polling';
    }
  }

  // =========================================================================
  // DATA FETCHING (API INTERACTION)
  // =========================================================================
  async function fetchMetrics() {
    try {
      const res = await fetch('/api/metrics');
      if (!res.ok) throw new Error('Network error ' + res.status);
      const data = await res.json();
      if (data.success) {
        state.latestMetrics = data;
        renderMetrics(data);
      }
    } catch (err) {
      console.warn('[GreenCloud] Polling error:', err);
      dom.lastUpdatedTime.textContent = 'Sync error (retrying...)';
    }
  }

  async function fetchHistory() {
    try {
      const res = await fetch('/api/history?limit=25');
      const data = await res.json();
      if (data.success && data.history && state.timelineChart) {
        const labels = data.history.map(item => item.time_label);
        const cpuPoints = data.history.map(item => item.cpu_percent);
        const ramPoints = data.history.map(item => item.ram_percent);

        state.timelineChart.data.labels = labels;
        state.timelineChart.data.datasets[0].data = cpuPoints;
        state.timelineChart.data.datasets[1].data = ramPoints;
        state.timelineChart.update('none');
      }
    } catch (e) {
      console.warn('[GreenCloud] History error:', e);
    }
  }

  async function fetchProcesses() {
    try {
      const res = await fetch('/api/processes');
      const data = await res.json();
      if (data.success && data.processes) {
        renderProcesses(data.processes);
      }
    } catch (e) {
      console.warn('[GreenCloud] Processes fetch error:', e);
    }
  }

  async function fetchAlerts() {
    try {
      const res = await fetch('/api/alerts?limit=15');
      const data = await res.json();
      if (data.success && data.alerts) {
        renderAlertsTable(data.alerts);
      }
    } catch (e) {
      console.warn('[GreenCloud] Alerts fetch error:', e);
    }
  }

  async function fetchSettings() {
    try {
      const res = await fetch('/api/settings');
      const data = await res.json();
      if (data.success && data.settings) {
        state.thresholds = data.settings;
        syncSettingsInputs();
      }
    } catch (e) {
      console.warn('[GreenCloud] Settings fetch error:', e);
    }
  }

  // =========================================================================
  // METRICS RENDERING
  // =========================================================================
  function renderMetrics(data) {
    // 1. Header Information
    dom.lastUpdatedTime.textContent = data.timestamp.split(' ')[1] || data.timestamp;
    dom.nodeName.textContent = data.system_info.node_name + ' (' + data.system_info.os + ')';
    dom.systemUptime.textContent = data.system_info.uptime;

    // Overall System Status
    const status = data.green_score.system_status;
    dom.systemHealthText.textContent = 'Status: ' + status;
    dom.systemHealthPill.className = 'meta-pill';
    const dot = dom.systemHealthPill.querySelector('.health-dot');
    if (dot) {
      dot.className = 'health-dot health-' + status.toLowerCase();
    }

    // 2. Green Score Gauge
    renderGreenScore(data.green_score);

    // 3. CPU Card
    const cpu = data.cpu;
    dom.cpuUsageVal.textContent = cpu.usage_percent.toFixed(1) + '%';
    dom.cpuFreqVal.textContent = data.system_info.cpu_freq_ghz ? data.system_info.cpu_freq_ghz + ' GHz' : '-- GHz';
    dom.cpuCoresLabel.textContent = data.system_info.cpu_cores_logical + ' Logical Cores (' + data.system_info.cpu_cores_physical + ' Physical)';
    dom.cpuProgressBar.style.width = Math.min(100, Math.max(0, cpu.usage_percent)) + '%';
    dom.cpuThresholdLabel.textContent = state.thresholds.cpu_threshold + '%';
    
    updateCardStatusStyle(dom.cpuStatusBadge, dom.cpuProgressBar, cpu.usage_percent, state.thresholds.cpu_threshold);

    // 4. RAM Card
    const ram = data.ram;
    dom.ramUsageVal.textContent = ram.usage_percent.toFixed(1) + '%';
    dom.ramUsedVal.textContent = ram.used_gb + ' / ' + ram.total_gb + ' GB';
    dom.ramTotalLabel.textContent = 'Total: ' + ram.total_gb + ' GB';
    dom.ramAvailableVal.textContent = ram.available_gb + ' GB';
    dom.ramProgressBar.style.width = Math.min(100, Math.max(0, ram.usage_percent)) + '%';
    dom.ramThresholdLabel.textContent = state.thresholds.ram_threshold + '%';

    updateCardStatusStyle(dom.ramStatusBadge, dom.ramProgressBar, ram.usage_percent, state.thresholds.ram_threshold);

    // 5. Disk Card
    const disk = data.disk;
    dom.diskUsageVal.textContent = disk.usage_percent.toFixed(1) + '%';
    dom.diskUsedVal.textContent = disk.used_gb + ' / ' + disk.total_gb + ' GB';
    dom.diskMountLabel.textContent = 'Partition ' + disk.mount_point;
    dom.diskFreeVal.textContent = disk.free_gb + ' GB';
    dom.diskProgressBar.style.width = Math.min(100, Math.max(0, disk.usage_percent)) + '%';
    dom.diskThresholdLabel.textContent = state.thresholds.disk_threshold + '%';
    dom.diskLegendUsed.textContent = disk.used_gb + ' GB';
    dom.diskLegendFree.textContent = disk.free_gb + ' GB';

    updateCardStatusStyle(dom.diskStatusBadge, dom.diskProgressBar, disk.usage_percent, state.thresholds.disk_threshold);

    // Update Disk Doughnut Chart
    if (state.diskChart) {
      state.diskChart.data.datasets[0].data = [disk.used_gb, disk.free_gb];
      state.diskChart.update('none');
    }

    // 6. Battery / Power Card
    const battery = data.battery;
    dom.batteryThresholdLabel.textContent = state.thresholds.battery_threshold + '%';
    if (battery && battery.supported) {
      dom.batteryUsageVal.textContent = battery.percent + '%';
      dom.batteryProgressBar.style.width = battery.percent + '%';
      dom.batteryTypeLabel.textContent = 'Laptop Battery';
      if (battery.power_plugged) {
        dom.batteryPowerSource.textContent = 'AC Power (Charging)';
        dom.batteryStatusBadge.textContent = 'Plugged In';
        dom.batteryStatusBadge.className = 'badge badge-healthy';
      } else {
        dom.batteryPowerSource.textContent = 'Discharging';
        if (battery.percent <= state.thresholds.battery_threshold) {
          dom.batteryStatusBadge.textContent = 'Low Battery';
          dom.batteryStatusBadge.className = 'badge badge-warning';
          dom.batteryProgressBar.classList.add('is-warning');
        } else {
          dom.batteryStatusBadge.textContent = 'Discharging';
          dom.batteryStatusBadge.className = 'badge badge-info';
          dom.batteryProgressBar.classList.remove('is-warning');
        }
      }
      if (battery.time_left_sec && battery.time_left_sec > 0) {
        const hrs = Math.floor(battery.time_left_sec / 3600);
        const mins = Math.floor((battery.time_left_sec % 3600) / 60);
        dom.batteryEstTime.textContent = hrs + 'h ' + mins + 'm remaining';
      } else {
        dom.batteryEstTime.textContent = battery.power_plugged ? 'AC Connected' : 'Estimating...';
      }
    } else {
      dom.batteryUsageVal.textContent = '100%';
      dom.batteryProgressBar.style.width = '100%';
      dom.batteryTypeLabel.textContent = 'Desktop / Lab PC';
      dom.batteryPowerSource.textContent = 'Continuous AC Power';
      dom.batteryStatusBadge.textContent = 'AC Powered';
      dom.batteryStatusBadge.className = 'badge badge-healthy';
      dom.batteryEstTime.textContent = 'Direct Power Supply';
    }

    // 7. Update Real-Time Timeline Chart
    if (state.timelineChart) {
      const timeStr = data.timestamp.split(' ')[1] || '';
      const labels = state.timelineChart.data.labels;
      const cpuDataset = state.timelineChart.data.datasets[0].data;
      const ramDataset = state.timelineChart.data.datasets[1].data;

      labels.push(timeStr);
      cpuDataset.push(cpu.usage_percent);
      ramDataset.push(ram.usage_percent);

      if (labels.length > state.maxHistoryPoints) {
        labels.shift();
        cpuDataset.shift();
        ramDataset.shift();
      }
      state.timelineChart.update('none');
    }

    // 8. Dynamic Recommendations
    renderRecommendations(data.recommendations || []);

    // 9. Check for active warning toast
    checkActiveWarningToast(data);
  }

  // =========================================================================
  // GREEN SCORE GAUGE RENDERING
  // =========================================================================
  function renderGreenScore(scoreData) {
    const score = scoreData.score;
    dom.greenScoreVal.textContent = score.toFixed(1);
    dom.scoreRatingTag.textContent = scoreData.rating;
    dom.scoreSummaryDesc.textContent = scoreData.summary;

    // Circumference for r=70 is 2 * PI * 70 ≈ 439.82
    const circumference = 440;
    const offset = circumference - (circumference * (score / 100));
    dom.scoreMeterRing.style.strokeDashoffset = offset;
    dom.scoreMeterRing.style.stroke = scoreData.status_color;

    // Tag background
    dom.scoreRatingTag.style.backgroundColor = scoreData.status_color;

    // Penalties breakdown
    dom.penaltyCpu.textContent = '-' + scoreData.penalties.cpu_penalty;
    dom.penaltyRam.textContent = '-' + scoreData.penalties.ram_penalty;
    dom.penaltyDisk.textContent = '-' + scoreData.penalties.disk_penalty;
  }

  function updateCardStatusStyle(badgeElem, barElem, value, threshold) {
    if (value >= threshold) {
      badgeElem.textContent = 'Warning';
      badgeElem.className = 'badge badge-warning';
      barElem.classList.add('is-warning');
    } else {
      badgeElem.textContent = 'Healthy';
      badgeElem.className = 'badge badge-healthy';
      barElem.classList.remove('is-warning');
    }
  }

  // =========================================================================
  // RECOMMENDATIONS RENDERING
  // =========================================================================
  function renderRecommendations(recs) {
    dom.recsCountBadge.textContent = recs.length + ' Tips';
    dom.recommendationsList.innerHTML = '';

    if (recs.length === 0) {
      dom.recommendationsList.innerHTML = '<div class="loading-state"><span>No active recommendations. System is optimal.</span></div>';
      return;
    }

    recs.forEach(rec => {
      const card = document.createElement('div');
      const cardClass = rec.type === 'Warning' ? 'rec-warning' : (rec.type === 'Eco-Tip' ? 'rec-eco' : 'rec-good');
      card.className = 'rec-card ' + cardClass;

      const priorityClass = rec.priority === 'High' ? 'rec-priority-high' : (rec.priority === 'Medium' ? 'rec-priority-med' : 'rec-priority-low');

      card.innerHTML = `
        <div class="rec-icon-box">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            ${getIconPathForResource(rec.resource)}
          </svg>
        </div>
        <div class="rec-content">
          <div class="rec-head-row">
            <h4 class="rec-title">${escapeHtml(rec.title)}</h4>
            <span class="rec-priority ${priorityClass}">${escapeHtml(rec.priority)}</span>
          </div>
          <p class="rec-desc">${escapeHtml(rec.description)}</p>
          <span class="rec-action-badge">${escapeHtml(rec.action)}</span>
        </div>
      `;
      dom.recommendationsList.appendChild(card);
    });
  }

  function getIconPathForResource(resource) {
    switch (resource) {
      case 'CPU':
        return '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/>';
      case 'RAM':
        return '<path d="M2 6h20v12H2z"/><path d="M6 10v4"/><path d="M10 10v4"/><path d="M14 10v4"/><path d="M18 10v4"/>';
      case 'Disk':
        return '<line x1="22" x2="2" y1="12" y2="12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>';
      case 'Battery':
        return '<rect width="16" height="10" x="2" y="7" rx="2" ry="2"/><line x1="22" x2="22" y1="11" y2="13"/>';
      default:
        return '<path d="M12 2v4"/><path d="M12 18v4"/><path d="M4.93 4.93l2.83 2.83"/><path d="M16.24 16.24l2.83 2.83"/><path d="M2 12h4"/><path d="M18 12h4"/>';
    }
  }

  // =========================================================================
  // PROCESS TELEMETRY RENDERING
  // =========================================================================
  function renderProcesses(processes) {
    if (!processes || processes.length === 0) {
      dom.processTableBody.innerHTML = '<tr><td colspan="4" class="text-center py-4 text-muted">No process information available.</td></tr>';
      return;
    }

    dom.processTableBody.innerHTML = '';
    processes.forEach(proc => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td><code>${proc.pid}</code></td>
        <td><strong>${escapeHtml(proc.name)}</strong></td>
        <td><span class="${proc.cpu_percent >= 50 ? 'text-warning font-bold' : ''}">${proc.cpu_percent}%</span></td>
        <td><span>${proc.memory_percent}%</span></td>
      `;
      dom.processTableBody.appendChild(tr);
    });
  }

  // =========================================================================
  // ALERTS & RECENT ACTIVITY RENDERING
  // =========================================================================
  function renderAlertsTable(alerts) {
    if (!alerts || alerts.length === 0) {
      dom.alertsTableBody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted">No recent threshold alerts recorded. System running smoothly.</td></tr>';
      return;
    }

    dom.alertsTableBody.innerHTML = '';
    alerts.forEach(alert => {
      const tr = document.createElement('tr');
      const badgeClass = alert.severity === 'Critical' ? 'badge-critical' : (alert.severity === 'Warning' ? 'badge-warning' : 'badge-info');

      tr.innerHTML = `
        <td><span class="text-sm text-muted">${escapeHtml(alert.formatted_time || '')}</span></td>
        <td><span class="badge ${badgeClass}">${escapeHtml(alert.severity)}</span></td>
        <td><strong>${escapeHtml(alert.resource)}</strong></td>
        <td><code>${escapeHtml(alert.observed_value)}</code></td>
        <td><span class="text-muted">${escapeHtml(alert.threshold_value)}</span></td>
        <td>${escapeHtml(alert.recommendation)}</td>
      `;
      dom.alertsTableBody.appendChild(tr);
    });
  }

  // =========================================================================
  // WARNING TOAST & IN-APP NOTIFICATIONS
  // =========================================================================
  function checkActiveWarningToast(data) {
    const warnings = [];
    if (data.cpu.usage_percent >= state.thresholds.cpu_threshold) {
      warnings.push(`CPU is at ${data.cpu.usage_percent.toFixed(1)}% (Threshold: ${state.thresholds.cpu_threshold}%)`);
    }
    if (data.ram.usage_percent >= state.thresholds.ram_threshold) {
      warnings.push(`RAM is at ${data.ram.usage_percent.toFixed(1)}% (Threshold: ${state.thresholds.ram_threshold}%)`);
    }
    if (data.disk.usage_percent >= state.thresholds.disk_threshold) {
      warnings.push(`Disk storage is at ${data.disk.usage_percent.toFixed(1)}% (Threshold: ${state.thresholds.disk_threshold}%)`);
    }

    if (warnings.length > 0) {
      dom.alertBannerTitle.textContent = 'Resource Warning Active:';
      dom.alertBannerMessage.textContent = warnings.join(' | ');
      dom.liveAlertBanner.classList.remove('hidden');
    } else {
      dom.liveAlertBanner.classList.add('hidden');
    }
  }

  // =========================================================================
  // BROWSER NOTIFICATION API (HTML5 Notification Integration)
  // =========================================================================
  function updateNotificationPermissionUI() {
    if (!('Notification' in window)) {
      dom.notifBadge.textContent = 'Not Supported';
      dom.notifPermissionStatus.textContent = 'Unsupported by Browser';
      dom.notifPermissionDesc.textContent = 'This browser does not support HTML5 desktop notifications.';
      dom.requestPermissionBtn.disabled = true;
      dom.notifPermissionDot.className = 'status-indicator-dot dot-denied';
      return;
    }

    const perm = Notification.permission;
    dom.notifBadge.textContent = perm === 'granted' ? 'Active' : (perm === 'denied' ? 'Blocked' : 'Off');
    dom.notifBadge.className = 'badge ' + (perm === 'granted' ? 'badge-healthy' : 'badge-subtle');

    dom.notifPermissionStatus.textContent = perm.charAt(0).toUpperCase() + perm.slice(1);

    if (perm === 'granted') {
      dom.notifPermissionDot.className = 'status-indicator-dot dot-granted';
      dom.notifPermissionDesc.textContent = 'Notifications authorized. Native desktop alerts will appear on threshold breaches.';
      dom.requestPermissionBtn.textContent = 'Permission Granted';
      dom.requestPermissionBtn.classList.replace('btn-primary', 'btn-secondary');
      dom.requestPermissionBtn.disabled = true;
    } else if (perm === 'denied') {
      dom.notifPermissionDot.className = 'status-indicator-dot dot-denied';
      dom.notifPermissionDesc.textContent = 'Notifications were blocked in your browser settings. Please allow notifications in site permissions.';
      dom.requestPermissionBtn.textContent = 'Blocked by User';
      dom.requestPermissionBtn.disabled = true;
    } else {
      dom.notifPermissionDot.className = 'status-indicator-dot';
      dom.notifPermissionDesc.textContent = 'Browser permission required before desktop notifications can be delivered.';
      dom.requestPermissionBtn.textContent = 'Enable Notifications';
      dom.requestPermissionBtn.disabled = false;
    }
  }

  async function requestNotificationPermission() {
    if (!('Notification' in window)) {
      alert('Your browser does not support the HTML5 Notification API.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();
      updateNotificationPermissionUI();
      if (permission === 'granted') {
        sendBrowserNotification(
          'GreenCloud Notifications Enabled',
          'You will now receive desktop alerts when system resources exceed configured energy thresholds.'
        );
      }
    } catch (e) {
      console.error('[GreenCloud] Permission request error:', e);
    }
  }

  function sendBrowserNotification(title, body) {
    if (!('Notification' in window) || Notification.permission !== 'granted' || !state.notificationsEnabled) {
      return false;
    }

    try {
      const notif = new Notification(title, {
        body: body,
        icon: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23059669"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>'
      });

      notif.onclick = function () {
        window.focus();
        notif.close();
      };
      return true;
    } catch (e) {
      console.warn('[GreenCloud] Failed to dispatch browser notification:', e);
      return false;
    }
  }

  // Periodic 5-minute check cycle
  function startNotificationCheckCycle() {
    if (state.notifCheckTimer) clearInterval(state.notifCheckTimer);

    // Check immediately after 10s, then repeat every notificationIntervalSec (300s = 5m)
    setTimeout(auditWarningConditions, 10000);
    state.notifCheckTimer = setInterval(auditWarningConditions, state.notificationIntervalSec * 1000);
  }

  async function auditWarningConditions() {
    if (!state.notificationsEnabled || !state.latestMetrics) return;

    const data = state.latestMetrics;
    const now = Date.now();
    const cooldownMs = state.notificationIntervalSec * 1000;

    // 1. CPU Audit
    if (data.cpu.usage_percent >= state.thresholds.cpu_threshold) {
      const last = state.lastNotificationTime['CPU'] || 0;
      if (now - last > cooldownMs) {
        state.lastNotificationTime['CPU'] = now;
        const title = 'GreenCloud Alert: High CPU Load';
        const msg = `CPU usage has remained at ${data.cpu.usage_percent.toFixed(1)}% (Threshold: ${state.thresholds.cpu_threshold}%). Review active applications.`;
        sendBrowserNotification(title, msg);
        logAlertToBackend('Threshold Warning', 'CPU', `${data.cpu.usage_percent.toFixed(1)}%`, `${state.thresholds.cpu_threshold}%`, 'Check background processes', 'Warning');
      }
    }

    // 2. RAM Audit
    if (data.ram.usage_percent >= state.thresholds.ram_threshold) {
      const last = state.lastNotificationTime['RAM'] || 0;
      if (now - last > cooldownMs) {
        state.lastNotificationTime['RAM'] = now;
        const title = 'GreenCloud Alert: High Memory Consumption';
        const msg = `RAM utilization is ${data.ram.usage_percent.toFixed(1)}% (Threshold: ${state.thresholds.ram_threshold}%). Close unused applications.`;
        sendBrowserNotification(title, msg);
        logAlertToBackend('Threshold Warning', 'RAM', `${data.ram.usage_percent.toFixed(1)}%`, `${state.thresholds.ram_threshold}%`, 'Free physical memory', 'Warning');
      }
    }

    // 3. Disk Audit
    if (data.disk.usage_percent >= state.thresholds.disk_threshold) {
      const last = state.lastNotificationTime['Disk'] || 0;
      if (now - last > cooldownMs) {
        state.lastNotificationTime['Disk'] = now;
        const title = 'GreenCloud Alert: Primary Disk Full';
        const msg = `Storage capacity is at ${data.disk.usage_percent.toFixed(1)}%. Review drive storage.`;
        sendBrowserNotification(title, msg);
        logAlertToBackend('Capacity Warning', 'Disk', `${data.disk.usage_percent.toFixed(1)}%`, `${state.thresholds.disk_threshold}%`, 'Run Disk Cleanup', 'Warning');
      }
    }
  }

  async function logAlertToBackend(alertType, resource, observed, threshold, recommendation, severity) {
    try {
      await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          alert_type: alertType,
          resource: resource,
          observed_value: observed,
          threshold_value: threshold,
          recommendation: recommendation,
          severity: severity
        })
      });
      fetchAlerts();
    } catch (e) {
      console.warn('[GreenCloud] Failed to log alert to backend:', e);
    }
  }

  // =========================================================================
  // DEMO ALERT SIMULATION (FOR AKTU MINI-PROJECT DEMO)
  // =========================================================================
  async function triggerDemoAlert() {
    const demoResource = 'CPU';
    const demoValue = '88.5%';
    const demoThreshold = `${state.thresholds.cpu_threshold}%`;
    const demoAction = 'Close non-essential browser tabs and heavy background services';

    // 1. Dispatch Desktop Notification immediately
    sendBrowserNotification(
      'GreenCloud Alert: High CPU Load (Simulated)',
      `Observed: ${demoValue} (Threshold: ${demoThreshold}). ${demoAction}`
    );

    // 2. Persist in SQLite
    await logAlertToBackend('Demo Warning', demoResource, demoValue, demoThreshold, demoAction, 'Warning');

    // 3. Display in-app banner temporarily
    dom.alertBannerTitle.textContent = 'Simulated Threshold Warning:';
    dom.alertBannerMessage.textContent = `Demo CPU Alert recorded (${demoValue} >= ${demoThreshold}). Notification dispatched.`;
    dom.liveAlertBanner.classList.remove('hidden');

    alert('Demo Alert Triggered!\n\n1. Native desktop notification dispatched.\n2. Event saved to SQLite database.\n3. Recent alerts log refreshed.');
  }

  // =========================================================================
  // SETTINGS & THRESHOLDS CONTROLLER
  // =========================================================================
  function syncSettingsInputs() {
    dom.inputCpuThreshold.value = state.thresholds.cpu_threshold;
    dom.valCpuThreshold.textContent = state.thresholds.cpu_threshold + '%';

    dom.inputRamThreshold.value = state.thresholds.ram_threshold;
    dom.valRamThreshold.textContent = state.thresholds.ram_threshold + '%';

    dom.inputDiskThreshold.value = state.thresholds.disk_threshold;
    dom.valDiskThreshold.textContent = state.thresholds.disk_threshold + '%';

    dom.inputBatteryThreshold.value = state.thresholds.battery_threshold;
    dom.valBatteryThreshold.textContent = state.thresholds.battery_threshold + '%';
  }

  async function saveSettings(e) {
    e.preventDefault();
    const newSettings = {
      cpu_threshold: parseInt(dom.inputCpuThreshold.value, 10),
      ram_threshold: parseInt(dom.inputRamThreshold.value, 10),
      disk_threshold: parseInt(dom.inputDiskThreshold.value, 10),
      battery_threshold: parseInt(dom.inputBatteryThreshold.value, 10)
    };

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newSettings)
      });
      const data = await res.json();
      if (data.success) {
        state.thresholds = data.settings;
        closeModal(dom.configModal);
        fetchMetrics(); // Re-evaluate metrics with new thresholds immediately
      }
    } catch (err) {
      alert('Failed to save settings: ' + err.message);
    }
  }

  function resetSettingsToDefaults() {
    dom.inputCpuThreshold.value = 80;
    dom.valCpuThreshold.textContent = '80%';
    dom.inputRamThreshold.value = 85;
    dom.valRamThreshold.textContent = '85%';
    dom.inputDiskThreshold.value = 90;
    dom.valDiskThreshold.textContent = '90%';
    dom.inputBatteryThreshold.value = 20;
    dom.valBatteryThreshold.textContent = '20%';
  }

  // =========================================================================
  // EVENT LISTENERS & MODAL MANAGEMENT
  // =========================================================================
  function initEventListeners() {
    // Monitoring Controls
    dom.toggleMonitorBtn.addEventListener('click', () => {
      if (state.isMonitoring) {
        pauseMonitoring();
      } else {
        startMonitoring();
      }
    });

    dom.refreshNowBtn.addEventListener('click', () => {
      fetchMetrics();
      fetchProcesses();
      fetchAlerts();
    });

    // Alert Banner Dismiss
    dom.dismissAlertBannerBtn.addEventListener('click', () => {
      dom.liveAlertBanner.classList.add('hidden');
    });

    // Formula Disclosure Accordion
    dom.toggleScoreFormulaBtn.addEventListener('click', () => {
      dom.toggleScoreFormulaBtn.classList.toggle('disclosure-open');
      dom.scoreFormulaContent.classList.toggle('hidden');
    });

    // Modals Open/Close
    dom.openConfigBtn.addEventListener('click', () => openModal(dom.configModal));
    dom.closeConfigModalBtn.addEventListener('click', () => closeModal(dom.configModal));

    dom.notifSettingsBtn.addEventListener('click', () => openModal(dom.notifModal));
    dom.closeNotifModalBtn.addEventListener('click', () => closeModal(dom.notifModal));
    dom.closeNotifModalBtn2.addEventListener('click', () => closeModal(dom.notifModal));

    dom.projectInfoBtn.addEventListener('click', () => openModal(dom.projectModal));
    dom.closeProjectModalBtn.addEventListener('click', () => closeModal(dom.projectModal));
    dom.closeProjectModalBtn2.addEventListener('click', () => closeModal(dom.projectModal));

    // Close on backdrop click
    [dom.configModal, dom.notifModal, dom.projectModal].forEach(modal => {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) closeModal(modal);
      });
    });

    // Settings Range Sliders dynamic value displays
    dom.inputCpuThreshold.addEventListener('input', (e) => { dom.valCpuThreshold.textContent = e.target.value + '%'; });
    dom.inputRamThreshold.addEventListener('input', (e) => { dom.valRamThreshold.textContent = e.target.value + '%'; });
    dom.inputDiskThreshold.addEventListener('input', (e) => { dom.valDiskThreshold.textContent = e.target.value + '%'; });
    dom.inputBatteryThreshold.addEventListener('input', (e) => { dom.valBatteryThreshold.textContent = e.target.value + '%'; });

    // Settings form submit & reset
    dom.settingsForm.addEventListener('submit', saveSettings);
    dom.resetDefaultsBtn.addEventListener('click', resetSettingsToDefaults);

    // Notifications actions
    dom.requestPermissionBtn.addEventListener('click', requestNotificationPermission);
    dom.sendTestNotifBtn.addEventListener('click', () => {
      if (!('Notification' in window)) {
        alert('Browser does not support notifications.');
        return;
      }
      if (Notification.permission !== 'granted') {
        requestNotificationPermission();
      } else {
        sendBrowserNotification('GreenCloud Test Alert', 'Verification test successful! Native browser notifications are functioning properly.');
      }
    });

    dom.toggleNotificationsActive.addEventListener('change', (e) => {
      state.notificationsEnabled = e.target.checked;
    });

    // Demo Alert Simulation Button
    dom.triggerDemoAlertBtn.addEventListener('click', triggerDemoAlert);

    // Clear Alerts Button
    dom.clearAlertsBtn.addEventListener('click', async () => {
      if (confirm('Are you sure you want to clear the historical alerts log?')) {
        try {
          await fetch('/api/alerts/clear', { method: 'POST' });
          fetchAlerts();
        } catch (e) {
          console.warn('[GreenCloud] Failed to clear alerts:', e);
        }
      }
    });
  }

  function openModal(modal) {
    if (modal) modal.classList.remove('hidden');
  }

  function closeModal(modal) {
    if (modal) modal.classList.add('hidden');
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Run on page load
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
