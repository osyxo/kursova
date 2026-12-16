// Live Synchronization script for Django Admin Bookings
(function () {
    window.addEventListener('DOMContentLoaded', function () {
        const changelist = document.getElementById('changelist');
        if (!changelist) {
            // Not on changelist page (e.g. editing a booking)
            return;
        }

        let isAutoRefreshEnabled = true;
        let lastKnownCount = null;
        let lastKnownTopId = null;
        let checkIntervalId = null;

        // Create Live Sync Control Bar
        const bar = document.createElement('div');
        bar.className = 'live-sync-bar';
        bar.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; background: #1e293b; color: #f8fafc; padding: 10px 16px; border-radius: 8px; margin-bottom: 15px; font-family: system-ui, sans-serif; font-size: 13px; box-shadow: 0 2px 4px rgba(0,0,0,0.15);">
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span id="live-indicator-dot" style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: #22c55e; box-shadow: 0 0 8px #22c55e;"></span>
                    <strong style="color: #38bdf8;">Live Sync із сайтом:</strong>
                    <span id="live-sync-status">активний (перевірка кожні 4 сек)</span>
                </div>
                <div style="display: flex; align-items: center; gap: 12px;">
                    <label style="display: flex; align-items: center; gap: 6px; cursor: pointer; user-select: none;">
                        <input type="checkbox" id="toggle-auto-refresh" checked style="cursor: pointer;">
                        Автооновлення
                    </label>
                    <button type="button" id="btn-manual-sync" style="background: #0284c7; color: white; border: none; padding: 4px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600;">
                        🔄 Оновити
                    </button>
                    <span id="last-sync-time" style="color: #94a3b8; font-size: 12px;">Оновлено щойно</span>
                </div>
            </div>
            <div id="live-sync-alert" style="display: none; background: #0369a1; color: white; padding: 8px 16px; border-radius: 6px; margin-bottom: 15px; font-size: 13px; animation: pulse 1.5s infinite;">
                🔔 З сайту надійшло нове бронювання! Оновлюємо таблицю...
            </div>
        `;

        changelist.parentNode.insertBefore(bar, changelist);

        const toggleBtn = document.getElementById('toggle-auto-refresh');
        const manualBtn = document.getElementById('btn-manual-sync');
        const statusSpan = document.getElementById('live-sync-status');
        const lastSyncTime = document.getElementById('last-sync-time');
        const dot = document.getElementById('live-indicator-dot');
        const alertBox = document.getElementById('live-sync-alert');

        toggleBtn.addEventListener('change', function () {
            isAutoRefreshEnabled = toggleBtn.checked;
            if (isAutoRefreshEnabled) {
                statusSpan.textContent = 'активний (перевірка кожні 4 сек)';
                dot.style.background = '#22c55e';
                dot.style.boxShadow = '0 0 8px #22c55e';
            } else {
                statusSpan.textContent = 'призупинено';
                dot.style.background = '#eab308';
                dot.style.boxShadow = 'none';
            }
        });

        manualBtn.addEventListener('click', function () {
            window.location.reload();
        });

        async function checkForUpdates() {
            if (!isAutoRefreshEnabled) return;

            try {
                const response = await fetch('/api/bookings/', { cache: 'no-store' });
                if (!response.ok) return;

                const data = await response.json();
                const now = new Date();
                lastSyncTime.textContent = 'Перевірено: ' + now.toLocaleTimeString();

                if (Array.isArray(data)) {
                    const currentCount = data.length;
                    const topId = data.length > 0 ? data[0].id : null;

                    if (lastKnownCount === null) {
                        // First run initialization
                        lastKnownCount = currentCount;
                        lastKnownTopId = topId;
                    } else if (currentCount !== lastKnownCount || topId !== lastKnownTopId) {
                        // New booking detected or count changed!
                        alertBox.style.display = 'block';
                        setTimeout(() => {
                            window.location.reload();
                        }, 800);
                    }
                }
            } catch (err) {
                console.warn('Live Sync check failed:', err);
            }
        }

        // Run initial check and set interval
        checkForUpdates();
        checkIntervalId = setInterval(checkForUpdates, 4000);
    });
})();

