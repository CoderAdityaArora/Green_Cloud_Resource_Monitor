# GreenCloud: Smart Resource Optimization & Energy Management System

> **“Smarter Computing. Greener Tomorrow.”**  
> *AKTU 2nd-Year Mini-Project (Computer Science & Engineering)*

---

## 1. Project Overview

**GreenCloud** is a lightweight, Python-based Green Computing web application designed to monitor workstation hardware resources, identify inefficient computational loads, provide rule-based energy-saving recommendations, and evaluate overall system efficiency through an intuitive **Green Score (0–100)**.

Target audiences include students, laboratory administrators, IT staff, and Heads of Departments (HODs) who want to reduce unnecessary computing overhead, lower hardware thermal dissipation, and promote eco-conscious computing habits.

---

## 2. Technology Stack

- **Backend:** Python 3 & Flask (Lightweight WSGI framework)
- **Kernel Telemetry:** `psutil` (Native Operating System process and hardware monitoring)
- **Data Persistence:** SQLite (`greencloud.db` - zero configuration, embedded)
- **Frontend:** HTML5, CSS3 (Custom Green-Tech Design System), Vanilla JavaScript (ES6+)
- **Data Visualizations:** Chart.js 4 (Real-time spline timeline & storage allocation doughnut)
- **Alerting:** HTML5 Web Notification API (Native browser desktop notifications)

---

## 3. Project Directory Structure

```text
green_cloud/
├── app.py                  # Core Flask backend, psutil telemetry, API routes & SQLite engine
├── requirements.txt        # Python dependency specifications
├── greencloud.db           # SQLite database (auto-generated on first run)
├── templates/
│   └── index.html          # Responsive single-page dashboard template
├── static/
│   ├── css/
│   │   └── style.css       # Clean green-computing CSS design system
│   ├── js/
│   │   └── dashboard.js    # Client-side polling controller, Chart.js & Notification manager
│   └── images/
│       └── logo.svg        # Vector brand logo mark
└── README.md               # Complete project documentation and guide
```

---

## 4. Installation & Setup Instructions

### Prerequisites
- Python 3.10+ (tested on Python 3.10 through Python 3.14 on Windows, Linux, and macOS)
- Standard modern web browser (Google Chrome, Microsoft Edge, Mozilla Firefox, or Brave)

### Step 1: Open Terminal in Project Directory
Open PowerShell or Command Prompt in the `green_cloud` folder:
```powershell
cd c:\Users\HP\Downloads\green_cloud
```

### Step 2: Install Required Dependencies
Install Flask and psutil using `pip`:
```powershell
pip install -r requirements.txt
```
*(Or install directly: `pip install flask psutil`)*

### Step 3: Start the Flask Application
Run the backend server:
```powershell
python app.py
```

### Step 4: Access the Dashboard
Open your web browser and navigate to:
```
http://127.0.0.1:5000
```

---

## 5. How Frontend, Flask Backend & `psutil` Work Together

```text
+-----------------------+                    +------------------------+
|    Browser Client     |                    |     Flask Backend      |
|  (index.html / JS)    |                    |        (app.py)        |
+-----------------------+                    +------------------------+
           |                                             |
           |---- HTTP GET /api/metrics (every 3s) ------>|
           |                                             |-- Calls psutil.cpu_percent()
           |                                             |-- Calls psutil.virtual_memory()
           |                                             |-- Calls psutil.disk_usage()
           |                                             |-- Calls psutil.sensors_battery()
           |                                             |-- Calculates Green Score (0-100)
           |                                             |-- Evaluates Optimization Rules
           |                                             |-- Records Snapshot to SQLite
           |<--- JSON Payload (CPU, RAM, Disk, Score) ---|
           |
   [DOM Updates]
   - Circular SVG Green Score Gauge
   - Live Hardware Cards & Progress Bars
   - Chart.js Real-time Line Graph
   - Dynamic Energy Recommendation Cards
   - Top Read-Only Process Consumers
           |
   [Rule Audit Every 5m]
   - If CPU/RAM breaches threshold:
     Dispatches HTML5 Desktop Notification
```

1. **Kernel Telemetry (`psutil`):** Interrogates the underlying operating system kernel non-blockingly to obtain CPU utilization, logical/physical core counts, RAM allocation, root partition storage, and battery charging state.
2. **RESTful Aggregator (`app.py`):** Flask exposes clean JSON endpoints (`/api/metrics`, `/api/history`, `/api/alerts`, `/api/settings`, `/api/processes`, `/api/health`). It normalizes hardware readings and calculates the Green Score.
3. **Data Logging (SQLite):** Periodically records historical snapshots into `metrics_history` and logs threshold warning events into `alerts_log` with an automatic boundary (keeps latest 200 entries to prevent memory bloating).
4. **Interactive UI (`dashboard.js`):** Polls the backend every 3 seconds, updates the SVG radial meter and Chart.js graphs, and handles desktop notifications with anti-spam cooldown.

---

## 6. Green Score Formula & Methodology

### Transparent Algorithmic Index
The Green Score is an **estimated computational efficiency index**, not an electrical watt-hour measurement. It evaluates how lightly the system is running relative to its maximum capacity.

$$\text{Base Penalty} = (0.45 \times \text{CPU}\%) + (0.35 \times \text{RAM}\%) + (0.20 \times \text{Disk}\%)$$

$$\text{Battery Penalty} = 5\text{ pts (if battery unplugged and } < 20\%)$$

$$\text{Green Score} = \max(0, \min(100, 100 - \text{Base Penalty} - \text{Battery Penalty}))$$

### Efficiency Classification:
- **80.0 – 100.0 (Good / Healthy):** Optimal resource usage. Minimal thermal dissipation, processor cores can rest in low-power idle states (C-states).
- **60.0 – 79.9 (Moderate / Healthy):** Balanced computational load within safe operating limits.
- **40.0 – 59.9 (Needs Attention / Warning):** Elevated resource pressure; active background workloads consuming significant computing power.
- **0.0 – 39.9 (Critical / Heavy Load):** High CPU/RAM saturation triggering thermal throttling and operating system memory paging.

---

## 7. Testing Notifications & Warning Thresholds

### How to Test Desktop Notifications:
1. Click the **"Alerts"** button in the top navigation bar.
2. If permission is not yet granted, click **"Enable Notifications"** and choose **"Allow"** in the browser prompt.
3. Click the **"Send Test Alert"** button in the modal. A native desktop notification will pop up immediately.
4. **Demonstration Feature:** In the **Recent Alerts** section, click the **"Simulate Demo Alert"** button. This will:
   - Immediately dispatch a native desktop notification (`GreenCloud Alert: High CPU Load`).
   - Create a persistent SQLite audit record in `alerts_log`.
   - Update the on-screen alerts table and display a warning banner.

### How to Customize Warning Thresholds:
1. Click the **"Thresholds"** button in the navigation bar.
2. Adjust the sliders for:
   - CPU Warning Threshold (default: 80%)
   - RAM Warning Threshold (default: 85%)
   - Disk Usage Threshold (default: 90%)
   - Battery Low Threshold (default: 20%)
3. Click **"Save & Apply"**. The thresholds are persisted in SQLite and applied immediately to the dashboard and notification rules.

---

## 8. College Lab Multi-Computer Scalability (150+ Nodes)

### Planned Architecture:
For college computer laboratories with ~150 workstations:
1. **Lightweight Python Agent (`greencloud-agent.py`):** Deployed as a background service on each student lab PC. Collects local `psutil` metrics with minimal CPU footprint (<0.2%).
2. **Campus LAN Transport:** Transmits lightweight JSON telemetry over the college network to the central GreenCloud Flask aggregator server at 30-second intervals.
3. **HOD / Lab Administrator Central Dashboard:** Displays a multi-system grid of all connected lab workstations, highlighting idle machines left running overnight and enabling aggregate lab power audits.
4. **Future IoT Integration:** Optional ESP32-based CT current clamps and smart plugs to measure real AC wattage (Watts/kWh) alongside computational telemetry.

---

## 9. Academic Compliance & Honest Engineering

- **No Fake Power Claims:** GreenCloud does not claim to measure electrical Watts or kWh without dedicated hardware sensors.
- **Rule-Based Logic:** Does not use uncalibrated "AI/ML predictions". All recommendations are derived from deterministic rules.
- **Safety First:** GreenCloud is strictly read-only and non-destructive. It does not terminate user processes or modify operating system settings.
