/**
 * Auto-Drive AI: Firestore Demo Data Seeder
 * Seeds sample service tickets and AI insights into Firestore
 * via the REST API — no admin SDK or Blaze plan needed.
 */

const https = require('https');

const PROJECT_ID = 'auto-drive-ai';
const API_KEY    = 'AIzaSyDWre1ZEpO339cexjDH66hPCXtTOhO-NCc';
const BASE_URL   = `firestore.googleapis.com`;

const now = new Date().toISOString();

// ─── Demo Service Tickets ────────────────────────────────────────────
const services = [
    {
        vin: 'KA03MX4521', customerName: 'Rahul Sharma',
        issueDescription: 'Engine misfiring at low RPM, excessive vibration during idle.',
        tenantId: 'rvce-motors-01', status: 'PENDING'
    },
    {
        vin: 'MH12AB7890', customerName: 'Priya Nair',
        issueDescription: 'Transmission slipping between 2nd and 3rd gear.',
        tenantId: 'rvce-motors-01', status: 'AI_DIAGNOSED'
    },
    {
        vin: 'TN09CD3344', customerName: 'Arjun Menon',
        issueDescription: 'ABS warning light on, brake pedal feels spongy.',
        tenantId: 'dealership-101', status: 'RELEASED'
    },
    {
        vin: 'DL01EF5566', customerName: 'Sneha Gupta',
        issueDescription: 'AC not cooling, compressor clutch noise observed.',
        tenantId: 'dealership-101', status: 'PENDING'
    },
    {
        vin: 'GJ05GH7788', customerName: 'Vikram Patel',
        issueDescription: 'Battery draining overnight, alternator suspected faulty.',
        tenantId: 'dealership-202', status: 'AI_DIAGNOSED'
    },
];

// ─── Demo AI Insights ────────────────────────────────────────────────
const insights = [
    {
        vin: 'KA03MX4521', tenant: 'rvce-motors-01',
        text: '**Root Engineering Cause:** Faulty ignition coil on cylinder 3 causing incomplete combustion. MAF sensor readings show 12% deviation from spec.\n\n**Recommended Tools & Parts:** Replace ignition coil set (OEM Part #90919-02248), clean MAF sensor with CRC MAF cleaner, re-flash ECU idle map. Torque coils to 8 Nm.'
    },
    {
        vin: 'MH12AB7890', tenant: 'rvce-motors-01',
        text: '**Root Engineering Cause:** Worn transmission solenoid pack causing erratic hydraulic pressure in 2-3 shift circuit. ATF contamination detected.\n\n**Recommended Tools & Parts:** Solenoid pack replacement (A750F), full ATF flush with Toyota WS fluid (6.9L), check valve body for scoring. Use Snap-On SOLUS Edge for solenoid resistance testing.'
    },
    {
        vin: 'GJ05GH7788', tenant: 'dealership-202',
        text: '**Root Engineering Cause:** Alternator diode bridge failure causing AC ripple voltage >100mV. Battery parasitic drain traced to infotainment module remaining active post-ignition.\n\n**Recommended Tools & Parts:** Replace alternator (Bosch AL0825N), perform parasitic draw test with Fluke 88V, update infotainment firmware to v3.2.1 to resolve sleep mode bug.'
    },
];

// ─── Firestore REST API helper ────────────────────────────────────────
function firestorePost(collection, docData) {
    return new Promise((resolve, reject) => {
        const fields = {};
        Object.entries(docData).forEach(([k, v]) => {
            if (typeof v === 'string') fields[k] = { stringValue: v };
            else if (typeof v === 'object') {
                fields[k] = { mapValue: { fields: Object.fromEntries(
                    Object.entries(v).map(([mk, mv]) => [mk, { stringValue: mv }])
                )}};
            }
        });
        // Add server timestamp as string (REST doesn't support serverTimestamp easily)
        fields['createdAt'] = { timestampValue: new Date().toISOString() };

        const body = JSON.stringify({ fields });
        const path = `/v1/projects/${PROJECT_ID}/databases/(default)/documents/${collection}?key=${API_KEY}`;

        const options = {
            hostname: BASE_URL,
            path,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body)
            }
        };

        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(data));
                } else {
                    reject(new Error(`HTTP ${res.statusCode}: ${data}`));
                }
            });
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

// ─── Run Seeder ───────────────────────────────────────────────────────
async function seed() {
    console.log('\n🌱  Auto-Drive AI: Seeding Firestore demo data...\n');

    console.log('📋  Creating service tickets...');
    for (const svc of services) {
        try {
            await firestorePost('services', svc);
            console.log(`  ✅  ${svc.vin} — ${svc.customerName} (${svc.tenantId})`);
        } catch (e) {
            console.error(`  ❌  ${svc.vin}: ${e.message}`);
        }
    }

    console.log('\n🤖  Creating AI insights...');
    for (const ins of insights) {
        try {
            await firestorePost('insights', { text: ins.text, metadata: { vin: ins.vin, tenant: ins.tenant } });
            console.log(`  ✅  Insight for VIN ${ins.vin}`);
        } catch (e) {
            console.error(`  ❌  ${ins.vin}: ${e.message}`);
        }
    }

    console.log('\n🎉  Seeding complete! Open Firestore console to verify:');
    console.log('    https://console.firebase.google.com/project/auto-drive-ai/firestore\n');
}

seed().catch(console.error);
