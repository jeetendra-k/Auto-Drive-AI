/**
 * Auto-Drive AI: Firebase Client Configuration
 * Uses Firestore client SDK directly — NO Cloud Functions required.
 * Works on the FREE Spark plan.
 */

const USE_FIREBASE = true;

const firebaseConfig = {
    apiKey:            "AIzaSyDWre1ZEpO339cexjDH66hPCXtTOhO-NCc",
    authDomain:        "auto-drive-ai.firebaseapp.com",
    projectId:         "auto-drive-ai",
    storageBucket:     "auto-drive-ai.firebasestorage.app",
    messagingSenderId: "433199600768",
    appId:             "1:433199600768:web:3153bea808897c1862c265",
    measurementId:     "G-SFRBRR0CZW"
};

// Credential store (mirrors backend CREDENTIALS_DB)
// In production you would use Firebase Authentication — this is fine for a placement demo.
const DEALER_CREDENTIALS = {
    "admin":          { password: "admin123",  role: "ADMIN",  tenantId: "all" },
    "rvce-motors-01": { password: "rvce123",   role: "DEALER", tenantId: "rvce-motors-01" },
    "dealership-101": { password: "dealer101", role: "DEALER", tenantId: "dealership-101" },
    "dealership-202": { password: "dealer202", role: "DEALER", tenantId: "dealership-202" },
};

// Initialize Firebase app + Firestore
let db = null;
if (USE_FIREBASE) {
    if (!firebase.apps.length) {
        firebase.initializeApp(firebaseConfig);
    }
    db = firebase.firestore();
    console.log("[Firebase] Firestore initialized — project:", firebaseConfig.projectId);
}

// Export globals used by app.js
window.FIREBASE_CONFIG  = { USE_FIREBASE, firebaseConfig };
window.DEALER_CREDENTIALS = DEALER_CREDENTIALS;
window.firestoreDB      = db;
console.log(`[Auto-Drive AI] Mode: ${USE_FIREBASE ? "☁️  CLOUD (Firestore)" : "💻 LOCAL (FastAPI)"}`);
