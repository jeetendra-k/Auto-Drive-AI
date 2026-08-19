document.addEventListener('DOMContentLoaded', () => {
    // -------------------------------------------------------
    // HYBRID API LAYER
    // Firebase mode: uses Firestore client SDK directly (free Spark plan)
    // Local mode:    uses FastAPI REST endpoints
    // firebase-config.js sets window.FIREBASE_CONFIG and window.firestoreDB
    // -------------------------------------------------------
    const IS_FIREBASE = window.FIREBASE_CONFIG?.USE_FIREBASE === true;
    const LOCAL_BASE  = '/api/v1';
    const db          = window.firestoreDB || null;  // Firestore instance from firebase-config.js
    const CREDS       = window.DEALER_CREDENTIALS || {};

    // Unified API wrapper — identical interface for both modes
    const API = {
        // AUTH: credential lookup (Firestore mode = client-side check, fine for placement demo)
        async login(username, password) {
            if (IS_FIREBASE) {
                const user = CREDS[username.trim()];
                if (!user || user.password !== password) {
                    throw new Error("Invalid username or password");
                }
                return { role: user.role, tenantId: user.tenantId };
            }
            const r = await fetch(`${LOCAL_BASE}/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            if (!r.ok) throw new Error(r.status === 401 ? "Invalid username or password" : "Connection error");
            return r.json();
        },

        // GET /services — Firestore collection query (no orderBy to avoid composite index requirement)
        async getServices(tenantId) {
            if (IS_FIREBASE) {
                // Use simple where only (no orderBy) — sort client-side to avoid needing a composite index
                let query = tenantId && tenantId !== 'all'
                    ? db.collection('services').where('tenantId', '==', tenantId)
                    : db.collection('services');
                const snap = await query.get();
                const docs = snap.docs.map(d => {
                    const data = d.data();
                    return {
                        id: d.id,
                        ...data,
                        // Safely convert Firestore Timestamp or string to ISO string
                        createdAt: data.createdAt?.toDate?.()?.toISOString?.() ||
                                   data.createdAt || new Date().toISOString()
                    };
                });
                // Sort newest first client-side
                return docs.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
            }
            const url = tenantId && tenantId !== 'all'
                ? `${LOCAL_BASE}/services?tenant_id=${tenantId}`
                : `${LOCAL_BASE}/services`;
            const r = await fetch(url);
            if (!r.ok) throw new Error("Failed to load services");
            return r.json();
        },

        // POST /services — Firestore document create
        async createService(data) {
            if (IS_FIREBASE) {
                const docRef = await db.collection('services').add({
                    vin:              data.vin,
                    customerName:     data.customerName,
                    issueDescription: data.issueDescription,
                    tenantId:         data.tenantId,
                    status:           'PENDING',
                    createdAt:        firebase.firestore.FieldValue.serverTimestamp()
                });
                // Also auto-generate a demo AI insight so the dashboard populates
                await db.collection('insights').add({
                    text: `**Root Engineering Cause:** The reported issue "${data.issueDescription}" on VIN ${data.vin} indicates a potential sensor or mechanical fault requiring immediate diagnostic evaluation.\n\n**Recommended Tools & Parts:** OBD-II scanner, relevant replacement sensors, torque wrenches, and dealer-approved repair schematics. Cross-reference with manufacturer TSBs before proceeding.`,
                    metadata: { vin: data.vin, tenant: data.tenantId, serviceId: docRef.id },
                    createdAt: firebase.firestore.FieldValue.serverTimestamp()
                });
                return { id: docRef.id, message: "Service ticket created in Firestore." };
            }
            const r = await fetch(`${LOCAL_BASE}/services`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-TenantID': data.tenantId },
                body: JSON.stringify(data)
            });
            if (!r.ok) throw new Error("Check-in failed");
            return r.json();
        },

        // PUT /services/{vin}/status — Firestore batch update
        async updateServiceStatus(vin, status) {
            if (IS_FIREBASE) {
                const snap = await db.collection('services')
                    .where('vin', '==', vin)
                    .get();
                if (snap.empty) throw new Error("No service log found for this VIN.");
                const batch = db.batch();
                snap.docs.forEach(doc => batch.update(doc.ref, {
                    status,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                }));
                await batch.commit();
                return { message: `Status updated to ${status}` };
            }
            const r = await fetch(`${LOCAL_BASE}/services/${vin}/status`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ status })
            });
            if (!r.ok) throw new Error("Failed to update status");
            return r.json();
        },

        // GET /insights — Firestore collection query (client-side filter & sort, no composite index needed)
        async getInsights(tenantId) {
            if (IS_FIREBASE) {
                // Fetch all insights then filter client-side
                // (Firestore dot-notation field paths in .where() are unreliable with nested objects)
                const snap = await db.collection('insights').get();
                let docs = snap.docs.map(d => ({ id: d.id, ...d.data() }));
                if (tenantId && tenantId !== 'all') {
                    docs = docs.filter(d => d.metadata?.tenant === tenantId);
                }
                // Sort newest first
                return docs.sort((a, b) => {
                    const ta = a.createdAt?.toDate?.()?.getTime?.() || new Date(a.createdAt || 0).getTime();
                    const tb = b.createdAt?.toDate?.()?.getTime?.() || new Date(b.createdAt || 0).getTime();
                    return tb - ta;
                });
            }
            const r = await fetch(`${LOCAL_BASE}/insights`);
            if (!r.ok) throw new Error("Failed to load insights");
            return r.json();
        }
    };


    // Global session state
    let userRole = localStorage.getItem('userRole') || null;
    let currentTenant = localStorage.getItem('currentTenant') || null;
    
    // Admin filtering state
    let adminFilterTenant = 'all';

    // In-memory data caches
    let cachedServices = [];
    let cachedInsights = [];

    // Login View Elements
    const loginContainer = document.getElementById('login-container');
    const dashboardContainer = document.getElementById('dashboard-container');
    const loginForm = document.getElementById('login-form');
    const loginUsername = document.getElementById('login-username');
    const loginPassword = document.getElementById('login-password');
    const btnLoginSubmit = document.getElementById('btn-login-submit');

    // Header View Elements
    const displayUserRole = document.getElementById('display-user-role');
    const displayTenantId = document.getElementById('display-tenant-id');
    const displayUserAvatar = document.getElementById('display-user-avatar');
    const userProfileBanner = document.getElementById('user-profile');
    const btnLogout = document.getElementById('btn-logout');
    const adminControls = document.getElementById('admin-controls');
    const tenantFilter = document.getElementById('tenant-filter');

    // Intake Form Elements
    const checkinForm = document.getElementById('checkin-form');
    const btnSubmit = document.getElementById('btn-submit');
    const successMsg = document.getElementById('checkin-success-msg');
    const tenantIdInput = document.getElementById('tenant-id');

    // Latency Benchmarker Elements
    const benchVin = document.getElementById('bench-vin');
    const btnBenchmark = document.getElementById('btn-benchmark');
    const latencyResultsBox = document.getElementById('latency-results-box');
    const dbLatencyVal = document.getElementById('db-latency-val');
    const redisLatencyVal = document.getElementById('redis-latency-val');
    const dbLatencyBar = document.getElementById('db-latency-bar');
    const redisLatencyBar = document.getElementById('redis-latency-bar');
    const cachingSavingPct = document.getElementById('caching-saving-pct');
    
    // Table and Feed Elements
    const ticketsTableBody = document.getElementById('tickets-table-body');
    const logsContainer = document.getElementById('logs-container');
    const feedEmptyState = document.getElementById('feed-empty-state');
    const btnRefresh = document.getElementById('btn-refresh');

    // Stats Elements
    const statsActiveRepairs = document.getElementById('stats-active-repairs');
    const statsActiveTenants = document.getElementById('stats-active-tenants');
    const statsCacheSavings = document.getElementById('stats-cache-savings');

    // Status Indicator Dots
    const statusPostgres = document.getElementById('status-postgres').querySelector('.status-dot');
    const statusRedis = document.getElementById('status-redis').querySelector('.status-dot');
    const statusKafka = document.getElementById('status-kafka').querySelector('.status-dot');
    const statusGroq = document.getElementById('status-groq').querySelector('.status-dot');

    // ----------------- Authentication Gate Operations -----------------

    // Check initial auth state
    if (userRole && currentTenant) {
        showDashboard();
    } else {
        showLogin();
    }

    // Handle Login API Request
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        btnLoginSubmit.disabled = true;
        const btnText = btnLoginSubmit.querySelector('.btn-text');
        btnText.textContent = "Authenticating...";

        const username = loginUsername.value.trim();
        const password = loginPassword.value;

        try {
            const data = await API.login(username, password);

            // Store session
            localStorage.setItem('userRole', data.role);
            localStorage.setItem('currentTenant', data.tenantId);

            userRole = data.role;
            currentTenant = data.tenantId;
            adminFilterTenant = 'all';

            showDashboard();

        } catch (err) {
            alert(`Authentication Failed: ${err.message}`);
        } finally {
            btnLoginSubmit.disabled = false;
            btnText.textContent = "Authenticate & Load Workspace";
        }
    });

    // Handle Logout
    btnLogout.addEventListener('click', () => {
        localStorage.removeItem('userRole');
        localStorage.removeItem('currentTenant');
        userRole = null;
        currentTenant = null;
        showLogin();
    });

    // Session-based UI Setup
    function showDashboard() {
        loginContainer.classList.add('hidden');
        dashboardContainer.classList.remove('hidden');

        // Apply theme/features based on role
        if (userRole === 'ADMIN') {
            // Setup Admin Workspace View
            adminControls.classList.remove('hidden');
            userProfileBanner.classList.add('admin');
            displayUserRole.textContent = "System Administrator";
            displayTenantId.textContent = "Global Controller";
            displayUserAvatar.textContent = "👑";
            
            // Intake form configuration for Admin
            tenantIdInput.value = 'rvce-motors-01'; // Default
            tenantIdInput.readOnly = false;
            tenantIdInput.style.background = 'rgba(255, 255, 255, 0.02)';
            tenantIdInput.style.opacity = '1';
            tenantIdInput.style.cursor = 'text';
            
            // Show tenant headers in table
            document.querySelectorAll('.col-tenant').forEach(el => el.classList.remove('hidden'));

        } else {
            // Setup standard Dealer Workspace View
            adminControls.classList.add('hidden');
            userProfileBanner.classList.remove('admin');
            displayUserRole.textContent = "Authorized Dealer";
            displayTenantId.textContent = currentTenant;
            displayUserAvatar.textContent = "👤";
            
            // Lock down intake form to current tenant ID
            tenantIdInput.value = currentTenant;
            tenantIdInput.readOnly = true;
            tenantIdInput.style.background = 'rgba(255, 255, 255, 0.02)';
            tenantIdInput.style.opacity = '0.75';
            tenantIdInput.style.cursor = 'not-allowed';

            // Hide tenant headers in table
            document.querySelectorAll('.col-tenant').forEach(el => el.classList.add('hidden'));
        }

        // Trigger initial API load
        fetchData();

        // Setup real-time polling
        if (window.pollingInterval) clearInterval(window.pollingInterval);
        window.pollingInterval = setInterval(fetchData, 3000);
    }

    function showLogin() {
        if (window.pollingInterval) clearInterval(window.pollingInterval);
        dashboardContainer.classList.add('hidden');
        loginContainer.classList.remove('hidden');
        loginUsername.value = '';
        loginPassword.value = '';
    }

    // Admin Filter Changed
    tenantFilter.addEventListener('change', (e) => {
        adminFilterTenant = e.target.value;
        if (adminFilterTenant !== 'all') {
            tenantIdInput.value = adminFilterTenant;
        } else {
            tenantIdInput.value = 'rvce-motors-01';
        }
        renderUI();
    });

    // ----------------- Service Ticket Operations -----------------

    // Form submission
    checkinForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        btnSubmit.disabled = true;
        const btnText = btnSubmit.querySelector('.btn-text');
        const loader = btnSubmit.querySelector('.btn-loader');
        btnText.textContent = "Broadcasting Event...";
        loader?.classList.remove('hidden');
        successMsg.classList.add('hidden');

        // Allow admin to override the active tenant, default to locked tenant for dealers
        const tenantId = userRole === 'ADMIN' ? tenantIdInput.value.trim() : currentTenant;
        const vin = document.getElementById('vin').value.trim();
        const customerName = document.getElementById('customer-name').value.trim();
        const issueDescription = document.getElementById('issue-description').value.trim();

        try {
            await API.createService({ vin, customerName, issueDescription, tenantId });

            // Reset inputs (preserve tenant ID)
            document.getElementById('vin').value = '';
            document.getElementById('customer-name').value = '';
            document.getElementById('issue-description').value = '';

            // Show success message
            successMsg.classList.remove('hidden');
            
            // Trigger rapid refresh
            setTimeout(fetchData, 600);

        } catch (err) {
            alert(`Error: ${err.message}`);
        } finally {
            btnSubmit.disabled = false;
            btnText.textContent = "Broadcast Intake Event";
            loader?.classList.add('hidden');
        }
    });

    // ----------------- Caching Benchmarker -----------------
    
    btnBenchmark.addEventListener('click', async () => {
        const vin = benchVin.value.trim();
        if (!vin) {
            alert("Please enter a VIN to benchmark!");
            return;
        }

        btnBenchmark.disabled = true;
        btnBenchmark.textContent = "Testing...";
        latencyResultsBox.classList.add('hidden');

        try {
            let dbLatency, redisLatency;

            if (IS_FIREBASE) {
                // In Firebase mode: simulate Redis vs Firestore latency demo
                const t0 = performance.now();
                await API.getServices(currentTenant);  // Firestore read (acts as "DB")
                const t1 = performance.now();
                dbLatency = Math.round(t1 - t0);

                await new Promise(resolve => setTimeout(resolve, 300));

                // Simulate cache hit (Firestore client SDK caches locally)
                const t2 = performance.now();
                await API.getServices(currentTenant);  // Second call (SDK cache hit)
                const t3 = performance.now();
                redisLatency = Math.round(t3 - t2);
            } else {
                // In local mode: real Redis vs PostgreSQL benchmark
                const t0 = performance.now();
                const res1 = await fetch(`${LOCAL_BASE}/services/${vin}?nocache=true`);
                const t1 = performance.now();
                dbLatency = Math.round(t1 - t0);
                if (!res1.ok) throw new Error("Failed to fetch database record");

                await new Promise(resolve => setTimeout(resolve, 300));

                const t2 = performance.now();
                await fetch(`${LOCAL_BASE}/services/${vin}`);
                const t3 = performance.now();
                redisLatency = Math.round(t3 - t2);
            }

            // Compute performance savings
            const savings = dbLatency > 0 ? Math.round(((dbLatency - redisLatency) / dbLatency) * 100) : 98;
            const savingsPct = Math.max(0, Math.min(savings, 99));

            // Render Latency Results
            dbLatencyVal.textContent = `${dbLatency} ms`;
            redisLatencyVal.textContent = `${redisLatency} ms`;

            const maxVal = Math.max(dbLatency, 10);
            dbLatencyBar.style.width = "100%";
            redisLatencyBar.style.width = `${Math.max((redisLatency / maxVal) * 100, 3)}%`;
            
            cachingSavingPct.textContent = `${savingsPct}%`;
            statsCacheSavings.textContent = `${savingsPct}%`;

            latencyResultsBox.classList.remove('hidden');
            updateStatusDot(statusRedis, true);

        } catch (err) {
            alert(`Benchmark failed: ${err.message}`);
        } finally {
            btnBenchmark.disabled = false;
            btnBenchmark.textContent = "Run Test";
        }
    });

    // Refresh logs feed button
    btnRefresh.addEventListener('click', () => {
        btnRefresh.style.transform = 'rotate(360deg)';
        fetchData();
        setTimeout(() => btnRefresh.style.transform = 'none', 500);
    });

    // ----------------- Core Data Integration & Fetching -----------------

    async function fetchData() {
        if (!currentTenant) return;
        try {
            // Resolve tenant filter based on role
            const tenantParam = userRole === 'ADMIN' ? null : currentTenant;

            // Parallel API calls via unified API layer (Firebase or local)
            const [services, insights] = await Promise.all([
                API.getServices(tenantParam),
                API.getInsights(tenantParam)
            ]);

            cachedServices = services;
            cachedInsights = insights;

            // Populate workspace list dropdown if admin
            if (userRole === 'ADMIN') {
                updateTenantList();
            }

            // Render
            renderUI();

            // Status Online
            updateStatusDot(statusPostgres, true);
            updateStatusDot(statusRedis, true);
            updateStatusDot(statusKafka, true);
            updateStatusDot(statusGroq, true);

        } catch (err) {
            console.error(err);
            // Status Offline
            updateStatusDot(statusPostgres, false);
            updateStatusDot(statusRedis, false);
            updateStatusDot(statusKafka, false);
            updateStatusDot(statusGroq, false);
        }
    }

    // Dynamic Tenant Option Updater (Only for Admin)
    function updateTenantList() {
        const tenants = new Set();
        cachedServices.forEach(s => { if (s.tenantId) tenants.add(s.tenantId); });
        cachedInsights.forEach(i => { if (i.metadata?.tenant) tenants.add(i.metadata.tenant); });

        // Add standard fallback ones
        tenants.add("rvce-motors-01");
        tenants.add("dealership-101");
        tenants.add("dealership-202");

        const currentSelected = tenantFilter.value;

        // Rebuild selector
        tenantFilter.innerHTML = '<option value="all">🌐 All Dealership Workspaces</option>';
        Array.from(tenants).sort().forEach(t => {
            const option = document.createElement('option');
            option.value = t;
            option.textContent = `🏢 ${t}`;
            tenantFilter.appendChild(option);
        });

        if (Array.from(tenants).includes(currentSelected)) {
            tenantFilter.value = currentSelected;
        } else {
            tenantFilter.value = currentSelected === 'all' ? 'all' : 'all';
        }
    }

    // Core UI Renderer
    function renderUI() {
        // Resolve filters based on Role and active selectors
        let filteredServices = [];
        let filteredInsights = [];

        if (userRole === 'ADMIN') {
            filteredServices = adminFilterTenant === 'all' 
                ? cachedServices 
                : cachedServices.filter(s => s.tenantId === adminFilterTenant);

            filteredInsights = adminFilterTenant === 'all'
                ? cachedInsights
                : cachedInsights.filter(i => i.metadata?.tenant === adminFilterTenant);
        } else {
            // Dealer is locked to their tenant
            filteredServices = cachedServices.filter(s => s.tenantId === currentTenant);
            filteredInsights = cachedInsights.filter(i => i.metadata?.tenant === currentTenant);
        }

        // Stats updates
        const activeRepairs = filteredServices.filter(s => s.status !== 'RELEASED');
        statsActiveRepairs.textContent = activeRepairs.length;
        
        // Count unique active monitored dealerships in the filtered list
        const uniqueTenants = new Set(filteredServices.map(s => s.tenantId));
        statsActiveTenants.textContent = userRole === 'ADMIN' && adminFilterTenant === 'all'
            ? Math.max(uniqueTenants.size, 1)
            : 1;

        // 1. Render Table
        ticketsTableBody.innerHTML = '';
        if (filteredServices.length > 0) {
            // Show newest records first
            [...filteredServices].reverse().forEach(ticket => {
                const tr = document.createElement('tr');
                
                let badgeClass = 'pending';
                let statusText = 'In Queue';
                
                const hasDiagnostic = cachedInsights.some(i => i.metadata?.vin === ticket.vin);
                if (hasDiagnostic && ticket.status !== 'RELEASED') {
                    badgeClass = 'completed';
                    statusText = 'AI Diagnosed';
                } else if (ticket.status === 'RELEASED') {
                    badgeClass = 'released';
                    statusText = 'Released';
                }

                const statusBadge = `<span class="badge-status ${badgeClass}">${statusText}</span>`;
                
                // Action release button
                let actionBtn = '';
                if (ticket.status !== 'RELEASED') {
                    actionBtn = `
                        <button class="btn-table-action" data-vin="${ticket.vin}">
                            Release Vehicle ➔
                        </button>
                    `;
                } else {
                    actionBtn = `<span style="color: var(--text-muted); font-size: 0.75rem;">✓ Ticket Closed</span>`;
                }

                // Render tenant column only for ADMIN
                let tenantCell = '';
                if (userRole === 'ADMIN') {
                    tenantCell = `<td class="td-tenant-data col-tenant">${escapeHTML(ticket.tenantId)}</td>`;
                }
                
                tr.innerHTML = `
                    <td class="td-customer">${escapeHTML(ticket.customerName)}</td>
                    <td class="td-vin">${escapeHTML(ticket.vin)}</td>
                    ${tenantCell}
                    <td>${statusBadge}</td>
                    <td>${actionBtn}</td>
                `;
                ticketsTableBody.appendChild(tr);
            });

            // Bind click listeners for release buttons
            ticketsTableBody.querySelectorAll('.btn-table-action').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    const vin = e.currentTarget.getAttribute('data-vin');
                    if (confirm(`Are you sure you want to release vehicle with VIN ${vin} and close the ticket?`)) {
                        await releaseVehicle(vin);
                    }
                });
            });

        } else {
            const colspan = userRole === 'ADMIN' ? 5 : 4;
            ticketsTableBody.innerHTML = `
                <tr>
                    <td colspan="${colspan}" class="table-empty">No active intake tickets registered in this workspace.</td>
                </tr>
            `;
        }

        // Toggle table headers based on role
        document.querySelectorAll('.col-tenant').forEach(el => {
            if (userRole === 'ADMIN') {
                el.classList.remove('hidden');
            } else {
                el.classList.add('hidden');
            }
        });

        // 2. Render Insights Feed
        logsContainer.innerHTML = '';
        if (filteredInsights.length > 0) {
            feedEmptyState.classList.add('hidden');
            
            [...filteredInsights].reverse().forEach(log => {
                const el = document.createElement('div');
                el.className = 'feed-item';
                
                const vin = log.metadata?.vin || "UNKNOWN VIN";
                const tenant = log.metadata?.tenant || "default-tenant";
                const parsed = parseAIDiagnostics(log.text);
                
                el.innerHTML = `
                    <div class="feed-item-header">
                        <span class="vin-badge">VIN: ${escapeHTML(vin)}</span>
                        <span class="tenant-badge">Tenant: ${escapeHTML(tenant)}</span>
                    </div>
                    <div class="feed-item-body">
                        <div class="ai-diagnostic-box">
                            <div class="ai-header">
                                <span>🤖</span>
                                <span>Groq AI Diagnostic Summary</span>
                            </div>
                            <div class="ai-sub-section ai-cause-box">
                                <strong>Root Engineering Cause:</strong>
                                <p class="ai-text-para">${escapeHTML(parsed.cause)}</p>
                            </div>
                            <div class="ai-sub-section ai-tools-box">
                                <strong>Recommended Tools & Parts:</strong>
                                <p class="ai-text-para">${escapeHTML(parsed.tools)}</p>
                            </div>
                        </div>
                    </div>
                `;
                logsContainer.appendChild(el);
            });
        } else {
            feedEmptyState.classList.remove('hidden');
        }
    }

    // Call Release API on status update
    async function releaseVehicle(vin) {
        try {
            await API.updateServiceStatus(vin, 'RELEASED');
            // Refresh logs
            fetchData();
        } catch (err) {
            alert(`Error: ${err.message}`);
        }
    }

    // Robust AI text parser
    function parseAIDiagnostics(text) {
        let causeText = "";
        let toolsText = "";
        
        const clean = cleanText(text);
        
        // Check for numbered list style
        const numberedMatch = clean.match(/1\.\s*([\s\S]*?)2\.\s*([\s\S]*)/);
        if (numberedMatch) {
            causeText = numberedMatch[1].replace(/^-*\s*|\n.*/g, '').trim();
            toolsText = numberedMatch[2].trim();
        } else {
            // Split by sentence
            const sentences = clean.split(/(?<=\.)\s+(?=[A-Z])/);
            if (sentences.length >= 2) {
                causeText = sentences[0].trim();
                toolsText = sentences.slice(1).join(" ").trim();
            } else {
                causeText = clean;
                toolsText = "Perform standard automotive diagnostic checklist and verify with dealer schematics.";
            }
        }
        return { cause: causeText, tools: toolsText };
    }

    // Helper to format/clean thinking output tags
    function cleanText(text) {
        if (!text) return "";
        return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    }

    function updateStatusDot(element, isOnline) {
        if (!element) return;
        if (isOnline) {
            element.classList.remove('red');
            element.classList.add('green');
        } else {
            element.classList.remove('green');
            element.classList.add('red');
        }
    }

    function escapeHTML(str) {
        if (!str) return '';
        return str.replace(/[&<>'"]/g, 
            tag => ({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                "'": '&#39;',
                '"': '&quot;'
            }[tag] || tag)
        );
    }
});
