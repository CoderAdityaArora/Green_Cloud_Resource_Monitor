"""
GreenCloud: Smart Resource Optimization & Energy Management System
==================================================================
AKTU Mini-Project (Second Year Computer Science & Engineering)

Backend: Python Flask & psutil
Database: SQLite (lightweight history and alert logging)

Key Capabilities:
- Non-blocking real-time system resource monitoring (CPU, RAM, Disk, Battery, Uptime)
- Algorithmic Green Score calculation (Resource-efficiency estimation, 0-100)
- Configurable rule-based energy optimization recommendations
- History snapshots for Chart.js telemetry
- Activity and threshold alert logging with persistence
- Academic compliance: strictly transparent, no false claims of direct kWh without hardware
"""

import os
import time
import datetime
import sqlite3
import platform
from flask import Flask, render_template, jsonify, request

app = Flask(__name__)

# Database path
DB_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'greencloud.db')

# Default Threshold Settings (can be adjusted via UI)
DEFAULT_SETTINGS = {
    'cpu_threshold': 80,         # % CPU load threshold for warning
    'ram_threshold': 85,         # % RAM load threshold for warning
    'disk_threshold': 90,        # % Disk utilization threshold
    'battery_threshold': 20,     # % Battery low threshold
    'notification_interval': 300 # 5 minutes (300 seconds)
}

# In-memory settings cache initialized from defaults
current_settings = DEFAULT_SETTINGS.copy()

# Global timestamp to throttle database snapshot insertions (record max once every 3 seconds)
last_db_snapshot_time = 0


# ============================================================================
# DATABASE INITIALIZATION AND HELPERS
# ============================================================================

def get_db():
    """Return a database connection with Row factory enabled."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create necessary database tables if they do not exist."""
    conn = get_db()
    cursor = conn.cursor()

    # 1. Metric history table for historical graphs and analysis
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS metrics_history (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            cpu_percent REAL,
            ram_percent REAL,
            ram_used_gb REAL,
            ram_total_gb REAL,
            disk_percent REAL,
            disk_used_gb REAL,
            disk_total_gb REAL,
            battery_percent REAL,
            battery_plugged INTEGER,
            green_score REAL,
            system_status TEXT
        )
    ''')

    # 2. Activity & Alerts log table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS alerts_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP,
            alert_type TEXT,
            resource TEXT,
            observed_value TEXT,
            threshold_value TEXT,
            recommendation TEXT,
            severity TEXT
        )
    ''')

    # 3. Settings table for persisting threshold adjustments
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value REAL
        )
    ''')

    # Load persisted settings into memory if available
    cursor.execute('SELECT key, value FROM settings')
    rows = cursor.fetchall()
    for row in rows:
        key = row['key']
        if key in current_settings:
            current_settings[key] = int(row['value'])

    conn.commit()
    conn.close()


# ============================================================================
# SYSTEM METRICS RETRIEVAL (using psutil)
# ============================================================================

# Trigger an initial non-blocking call so psutil CPU timer is calibrated
try:
    import psutil
    psutil.cpu_percent(interval=None)
except Exception:
    pass


def get_system_uptime():
    """Calculate system uptime from boot time and format into human-readable string."""
    try:
        boot_timestamp = psutil.boot_time()
        uptime_seconds = int(time.time() - boot_timestamp)
        days = uptime_seconds // 86400
        hours = (uptime_seconds % 86400) // 3600
        minutes = (uptime_seconds % 3600) // 60
        seconds = uptime_seconds % 60

        if days > 0:
            return f"{days}d {hours}h {minutes}m"
        elif hours > 0:
            return f"{hours}h {minutes}m {seconds}s"
        else:
            return f"{minutes}m {seconds}s"
    except Exception:
        return "Unavailable"


def get_root_disk_path():
    """Safely determine root storage partition path across Windows and Linux."""
    try:
        # On Windows, os.path.abspath(os.sep) returns 'C:\\'
        return os.path.abspath(os.sep)
    except Exception:
        return '/'


def calculate_green_score(cpu_pct, ram_pct, disk_pct, battery_pct, battery_plugged):
    """
    Calculate an estimated resource-efficiency index (0 to 100).

    IMPORTANT ACADEMIC NOTE:
    This score is a transparent, rule-based computational efficiency indicator.
    It estimates workload pressure and thermal/power state readiness.
    It is NOT an electrical watt-hour measurement (which requires dedicated IoT hardware).

    Formula:
    Base Penalty = (0.45 * CPU) + (0.35 * RAM) + (0.20 * Disk)
    Battery Penalty = 5 points if battery is unplugged and below 20%
    Green Score = max(0, min(100, 100 - Base Penalty - Battery Penalty))
    """
    cpu_penalty = cpu_pct * 0.45
    ram_penalty = ram_pct * 0.35
    disk_penalty = disk_pct * 0.20
    
    battery_penalty = 0.0
    if battery_pct is not None and not battery_plugged and battery_pct < current_settings['battery_threshold']:
        battery_penalty = 5.0

    raw_score = 100.0 - (cpu_penalty + ram_penalty + disk_penalty + battery_penalty)
    score = round(max(0.0, min(100.0, raw_score)), 1)

    # Classify qualitative status
    if score >= 80.0:
        rating = "Good"
        system_status = "Healthy"
        status_color = "#10b981"  # Emerald
        summary = "Resource demand is optimal. System is operating efficiently with minimal thermal dissipation."
    elif score >= 60.0:
        rating = "Moderate"
        system_status = "Healthy"
        status_color = "#059669"  # Green
        summary = "Balanced resource load. Moderate background activity detected within safe limits."
    elif score >= 40.0:
        rating = "Needs Attention"
        system_status = "Warning"
        status_color = "#f59e0b"  # Amber
        summary = "Elevated resource consumption. Multiple active workloads are consuming substantial power."
    else:
        rating = "Critical"
        system_status = "Critical"
        status_color = "#ef4444"  # Red
        summary = "Very heavy resource utilization. High CPU/RAM pressure leads to elevated thermal throttling."

    return {
        "score": score,
        "rating": rating,
        "system_status": system_status,
        "status_color": status_color,
        "summary": summary,
        "penalties": {
            "cpu_penalty": round(cpu_penalty, 1),
            "ram_penalty": round(ram_penalty, 1),
            "disk_penalty": round(disk_penalty, 1),
            "battery_penalty": round(battery_penalty, 1)
        }
    }


def generate_recommendations(cpu_pct, ram_pct, disk_pct, battery_pct, battery_plugged):
    """
    Generate dynamic energy-saving and optimization recommendations
    using rule-based thresholds.
    """
    recs = []

    # Rule 1: High CPU Load
    if cpu_pct >= current_settings['cpu_threshold']:
        recs.append({
            "resource": "CPU",
            "type": "Warning",
            "icon": "cpu",
            "title": f"High CPU Utilization ({cpu_pct:.1f}%)",
            "description": (
                f"CPU load is above your {current_settings['cpu_threshold']}% warning threshold. "
                "Sustained processor load prevents CPU cores from entering low-power idle states (C-states). "
                "Review active background applications or browser tabs consuming compute cycles."
            ),
            "action": "Check Background Processes",
            "priority": "High"
        })

    # Rule 2: High RAM Load
    if ram_pct >= current_settings['ram_threshold']:
        recs.append({
            "resource": "RAM",
            "type": "Warning",
            "icon": "memory",
            "title": f"High Memory Consumption ({ram_pct:.1f}%)",
            "description": (
                f"Memory usage exceeds {current_settings['ram_threshold']}%. "
                "High RAM pressure triggers operating system memory paging and swap I/O, "
                "which increases disk write cycles and power consumption. Close unused applications."
            ),
            "action": "Free System Memory",
            "priority": "High"
        })

    # Rule 3: High Disk Usage
    if disk_pct >= current_settings['disk_threshold']:
        recs.append({
            "resource": "Disk",
            "type": "Warning",
            "icon": "hard-drive",
            "title": f"Low Disk Storage Space ({disk_pct:.1f}%)",
            "description": (
                f"Primary disk partition is above {current_settings['disk_threshold']}% capacity. "
                "Fragmented and low storage space impairs swap memory allocation and indexing performance. "
                "Run Disk Cleanup or archive large unnecessary files."
            ),
            "action": "Perform Disk Cleanup",
            "priority": "Medium"
        })

    # Rule 4: Battery Optimization
    if battery_pct is not None:
        if not battery_plugged and battery_pct <= current_settings['battery_threshold']:
            recs.append({
                "resource": "Battery",
                "type": "Warning",
                "icon": "battery-charging",
                "title": f"Battery Level Low ({battery_pct}%)",
                "description": (
                    "Laptop is running on battery power below safe operating margin. "
                    "Lower display brightness, activate Windows Battery Saver, and avoid running compute-intensive builds."
                ),
                "action": "Connect Charger / Dim Screen",
                "priority": "High"
            })
        elif battery_plugged and battery_pct == 100:
            recs.append({
                "resource": "Battery",
                "type": "Info",
                "icon": "battery",
                "title": "Battery Fully Charged (100%)",
                "description": (
                    "System is operating on AC power with battery full. "
                    "If your device supports battery health charging thresholds (e.g., 80% charge threshold), "
                    "enabling it extends long-term battery cell longevity."
                ),
                "action": "Battery Longevity Tip",
                "priority": "Low"
            })

    # Rule 5: Lab Inactivity / General Eco Tip
    if cpu_pct < 20 and ram_pct < 60:
        recs.append({
            "resource": "General",
            "type": "Eco-Tip",
            "icon": "zap",
            "title": "Green Efficiency Achieved",
            "description": (
                "Workstation is operating under optimal energy conditions. "
                "For college computer labs: ensure display sleep timer is set to 10-15 minutes of inactivity "
                "to eliminate idle display power draw across unoccupied lab machines."
            ),
            "action": "Maintain Eco Settings",
            "priority": "Low"
        })

    # Default fallback if no warnings
    if not recs:
        recs.append({
            "resource": "System",
            "type": "Good",
            "icon": "check-circle",
            "title": "System Parameters Balanced",
            "description": "All monitored hardware components are operating within safe and efficient parameters.",
            "action": "No Action Needed",
            "priority": "Low"
        })

    return recs


def get_current_metrics():
    """Collect live metrics using psutil safely and reliably."""
    try:
        import psutil

        # Non-blocking CPU measurement
        cpu_pct = psutil.cpu_percent(interval=None)
        cpu_cores_logical = psutil.cpu_count(logical=True) or 1
        cpu_cores_physical = psutil.cpu_count(logical=False) or 1
        
        # CPU Frequency if available
        cpu_freq = psutil.cpu_freq()
        cpu_freq_current = round(cpu_freq.current / 1000.0, 2) if cpu_freq else None

        # Virtual Memory (RAM)
        vmem = psutil.virtual_memory()
        ram_pct = vmem.percent
        ram_used_gb = round(vmem.used / (1024 ** 3), 2)
        ram_total_gb = round(vmem.total / (1024 ** 3), 2)
        ram_available_gb = round(vmem.available / (1024 ** 3), 2)

        # Storage (Root disk)
        disk_path = get_root_disk_path()
        disk_usage = psutil.disk_usage(disk_path)
        disk_pct = disk_usage.percent
        disk_used_gb = round(disk_usage.used / (1024 ** 3), 2)
        disk_total_gb = round(disk_usage.total / (1024 ** 3), 2)
        disk_free_gb = round(disk_usage.free / (1024 ** 3), 2)

        # Battery (Gracefully handles desktop PCs without battery)
        battery = psutil.sensors_battery()
        if battery is not None:
            battery_pct = round(battery.percent, 1)
            battery_plugged = bool(battery.power_plugged)
            battery_time_left = battery.secsleft if battery.secsleft != psutil.POWER_TIME_UNLIMITED else None
        else:
            battery_pct = None
            battery_plugged = None
            battery_time_left = None

        uptime_str = get_system_uptime()
        now_str = datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        # Green score & status calculation
        score_data = calculate_green_score(cpu_pct, ram_pct, disk_pct, battery_pct, battery_plugged)
        recommendations = generate_recommendations(cpu_pct, ram_pct, disk_pct, battery_pct, battery_plugged)

        # Record snapshot in SQLite periodically (at most once every 3s)
        record_metric_snapshot(cpu_pct, ram_pct, ram_used_gb, ram_total_gb,
                               disk_pct, disk_used_gb, disk_total_gb,
                               battery_pct, battery_plugged, score_data['score'], score_data['system_status'])

        return {
            "success": True,
            "timestamp": now_str,
            "system_info": {
                "os": platform.system(),
                "os_release": platform.release(),
                "node_name": platform.node(),
                "uptime": uptime_str,
                "cpu_cores_logical": cpu_cores_logical,
                "cpu_cores_physical": cpu_cores_physical,
                "cpu_freq_ghz": cpu_freq_current
            },
            "cpu": {
                "usage_percent": cpu_pct,
                "status": "Warning" if cpu_pct >= current_settings['cpu_threshold'] else "Healthy"
            },
            "ram": {
                "usage_percent": ram_pct,
                "used_gb": ram_used_gb,
                "total_gb": ram_total_gb,
                "available_gb": ram_available_gb,
                "status": "Warning" if ram_pct >= current_settings['ram_threshold'] else "Healthy"
            },
            "disk": {
                "usage_percent": disk_pct,
                "used_gb": disk_used_gb,
                "total_gb": disk_total_gb,
                "free_gb": disk_free_gb,
                "mount_point": disk_path,
                "status": "Warning" if disk_pct >= current_settings['disk_threshold'] else "Healthy"
            },
            "battery": {
                "supported": battery is not None,
                "percent": battery_pct,
                "power_plugged": battery_plugged,
                "time_left_sec": battery_time_left
            },
            "green_score": score_data,
            "recommendations": recommendations,
            "thresholds": current_settings
        }
    except Exception as e:
        return {
            "success": False,
            "error": str(e),
            "timestamp": datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        }


def record_metric_snapshot(cpu_pct, ram_pct, ram_used, ram_total, disk_pct, disk_used, disk_total,
                           battery_pct, battery_plugged, score, status):
    """Save bounded snapshot into SQLite history."""
    global last_db_snapshot_time
    now = time.time()
    if now - last_db_snapshot_time < 3.0:
        return  # Throttle to avoid excessive database writes

    last_db_snapshot_time = now
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
            INSERT INTO metrics_history (
                cpu_percent, ram_percent, ram_used_gb, ram_total_gb,
                disk_percent, disk_used_gb, disk_total_gb,
                battery_percent, battery_plugged, green_score, system_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ''', (
            cpu_pct, ram_pct, ram_used, ram_total, disk_pct, disk_used, disk_total,
            battery_pct, 1 if battery_plugged else 0 if battery_plugged is not None else None,
            score, status
        ))

        # Keep history bounded to last 200 rows to conserve disk and memory
        cursor.execute('''
            DELETE FROM metrics_history WHERE id IN (
                SELECT id FROM metrics_history ORDER BY id DESC LIMIT -1 OFFSET 200
            )
        ''')

        conn.commit()
        conn.close()
    except Exception:
        pass


# ============================================================================
# FLASK WEB ROUTES
# ============================================================================

@app.route('/')
def index():
    """Render the main GreenCloud dashboard."""
    return render_template('index.html')


@app.route('/api/metrics')
def api_metrics():
    """Return live system resource metrics in JSON format."""
    data = get_current_metrics()
    return jsonify(data)


@app.route('/api/history')
def api_history():
    """Return recent historical metrics bounded by limit query parameter."""
    limit = request.args.get('limit', default=30, type=int)
    limit = min(max(5, limit), 100)  # Bound between 5 and 100

    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
            SELECT id, strftime('%H:%M:%S', timestamp, 'localtime') as time_label,
                   cpu_percent, ram_percent, disk_percent, green_score, system_status
            FROM metrics_history
            ORDER BY id DESC
            LIMIT ?
        ''', (limit,))
        rows = cursor.fetchall()
        conn.close()

        # Invert to chronological order for charts (oldest to newest)
        history = [dict(row) for row in reversed(rows)]
        return jsonify({"success": True, "count": len(history), "history": history})
    except Exception as e:
        return jsonify({"success": False, "error": str(e), "history": []})


@app.route('/api/alerts', methods=['GET', 'POST'])
def api_alerts():
    """
    GET: Retrieve recent logged alerts.
    POST: Record a new threshold alert or user activity event.
    """
    if request.method == 'POST':
        try:
            payload = request.get_json() or {}
            alert_type = payload.get('alert_type', 'System Alert')
            resource = payload.get('resource', 'General')
            observed_value = str(payload.get('observed_value', 'N/A'))
            threshold_value = str(payload.get('threshold_value', 'N/A'))
            recommendation = payload.get('recommendation', 'Review active system load.')
            severity = payload.get('severity', 'Warning')

            conn = get_db()
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO alerts_log (alert_type, resource, observed_value, threshold_value, recommendation, severity)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', (alert_type, resource, observed_value, threshold_value, recommendation, severity))
            
            # Keep alerts table bounded to 100 entries
            cursor.execute('''
                DELETE FROM alerts_log WHERE id IN (
                    SELECT id FROM alerts_log ORDER BY id DESC LIMIT -1 OFFSET 100
                )
            ''')
            conn.commit()
            conn.close()

            return jsonify({"success": True, "message": "Alert logged successfully."})
        except Exception as e:
            return jsonify({"success": False, "error": str(e)}), 400

    # GET request
    limit = request.args.get('limit', default=15, type=int)
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('''
            SELECT id, strftime('%Y-%m-%d %H:%M:%S', timestamp, 'localtime') as formatted_time,
                   alert_type, resource, observed_value, threshold_value, recommendation, severity
            FROM alerts_log
            ORDER BY id DESC
            LIMIT ?
        ''', (limit,))
        rows = cursor.fetchall()
        conn.close()
        return jsonify({"success": True, "alerts": [dict(r) for r in rows]})
    except Exception as e:
        return jsonify({"success": False, "error": str(e), "alerts": []})


@app.route('/api/alerts/clear', methods=['POST'])
def api_clear_alerts():
    """Clear historical alerts log."""
    try:
        conn = get_db()
        cursor = conn.cursor()
        cursor.execute('DELETE FROM alerts_log')
        conn.commit()
        conn.close()
        return jsonify({"success": True, "message": "Alerts log cleared."})
    except Exception as e:
        return jsonify({"success": False, "error": str(e)}), 500


@app.route('/api/settings', methods=['GET', 'POST'])
def api_settings():
    """
    GET: Retrieve current warning thresholds.
    POST: Update thresholds and persist in SQLite.
    """
    global current_settings

    if request.method == 'POST':
        try:
            payload = request.get_json() or {}
            conn = get_db()
            cursor = conn.cursor()

            for key in DEFAULT_SETTINGS.keys():
                if key in payload:
                    val = float(payload[key])
                    current_settings[key] = int(val)
                    cursor.execute('''
                        INSERT INTO settings (key, value) VALUES (?, ?)
                        ON CONFLICT(key) DO UPDATE SET value=excluded.value
                    ''', (key, val))

            conn.commit()
            conn.close()
            return jsonify({"success": True, "settings": current_settings})
        except Exception as e:
            return jsonify({"success": False, "error": str(e)}), 400

    return jsonify({"success": True, "settings": current_settings})


@app.route('/api/processes')
def api_processes():
    """
    SAFE & READ-ONLY: Top 5 resource-consuming processes.
    Demonstrates which background tasks are contributing to system load.
    Does NOT support killing or modifying processes.
    """
    try:
        import psutil
        procs = []
        for p in psutil.process_iter(['pid', 'name', 'cpu_percent', 'memory_percent']):
            try:
                info = p.info
                # Clean and normalize
                if info['name'] and info['pid'] != 0:
                    procs.append({
                        'pid': info['pid'],
                        'name': info['name'],
                        'cpu_percent': round(info['cpu_percent'] or 0.0, 1),
                        'memory_percent': round(info['memory_percent'] or 0.0, 1)
                    })
            except (psutil.NoSuchProcess, psutil.AccessDenied):
                continue

        # Sort by CPU usage descending
        procs.sort(key=lambda x: x['cpu_percent'], reverse=True)
        top_procs = procs[:5]
        return jsonify({"success": True, "processes": top_procs})
    except Exception as e:
        return jsonify({"success": False, "error": str(e), "processes": []})


@app.route('/api/health')
def api_health():
    """Health check endpoint to verify backend status."""
    return jsonify({
        "status": "healthy",
        "service": "GreenCloud Resource Monitor API",
        "version": "1.0.0",
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "server_time": datetime.datetime.now().isoformat()
    })


# ============================================================================
# ENTRY POINT
# ============================================================================

if __name__ == '__main__':
    # Initialize SQLite database
    init_db()
    print("=" * 65)
    print(" GreenCloud: Smart Resource Optimization & Energy Management ")
    print(" Tagline: 'Smarter Computing. Greener Tomorrow.'")
    print(" AKTU Mini-Project Prototype")
    print("=" * 65)
    print(" * Flask backend running at: http://127.0.0.1:5000")
    print(" * Press CTRL+C to quit server")
    print("=" * 65)
    
    # Run server on port 5000 (debug=False for stable background and thread safety)
    app.run(host='127.0.0.1', port=5000, debug=False)
