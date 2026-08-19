/**
 * Auto-Drive AI: Firebase Cloud Functions Backend
 * Replaces the local FastAPI + Redis + PostgreSQL + Kafka stack with:
 *   - Firebase Auth  (was: custom /auth/login endpoint)
 *   - Cloud Firestore (was: PostgreSQL + Redis)
 *   - Firestore triggers (was: Kafka consumer + ai_processor.py)
 *   - HTTPS callable functions (was: FastAPI REST endpoints)
 */

const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { onDocumentCreated } = require("firebase-functions/v2/firestore");
const { setGlobalOptions } = require("firebase-functions/v2");
const admin = require("firebase-admin");
const Groq = require("groq-sdk");

admin.initializeApp();
const db = admin.firestore();

// Set default region (choose closest to your users)
setGlobalOptions({ region: "asia-south1" });

// ============================================================
// CREDENTIALS DATABASE (replaces CREDENTIALS_DB in main.py)
// In production: move these to Firebase Auth custom claims
// ============================================================
const CREDENTIALS_DB = {
  "admin":          { password: "admin123",  role: "ADMIN",  tenantId: "all" },
  "rvce-motors-01": { password: "rvce123",   role: "DEALER", tenantId: "rvce-motors-01" },
  "dealership-101": { password: "dealer101", role: "DEALER", tenantId: "dealership-101" },
  "dealership-202": { password: "dealer202", role: "DEALER", tenantId: "dealership-202" },
};

// ============================================================
// AUTH: POST /api/v1/auth/login
// Called from frontend app.js on login form submit
// ============================================================
exports.login = onCall(async (request) => {
  const { username, password } = request.data;

  if (!username || !password) {
    throw new HttpsError("invalid-argument", "Username and password are required.");
  }

  const user = CREDENTIALS_DB[username.trim()];
  if (!user || user.password !== password) {
    throw new HttpsError("unauthenticated", "Invalid username or password.");
  }

  return {
    status: "success",
    role: user.role,
    tenantId: user.tenantId,
  };
});

// ============================================================
// SERVICES: GET /api/v1/services
// Returns all service tickets, optionally filtered by tenant
// ============================================================
exports.getServices = onCall(async (request) => {
  const tenantId = request.data.tenant_id || null;

  let query = db.collection("services");
  if (tenantId && tenantId !== "all") {
    query = query.where("tenantId", "==", tenantId);
  }

  const snapshot = await query.orderBy("createdAt", "desc").get();
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
});

// ============================================================
// SERVICES: POST /api/v1/services
// Create a new service ticket (replaces Kafka producer write)
// ============================================================
exports.createService = onCall(async (request) => {
  const { vin, customerName, issueDescription, tenantId } = request.data;

  if (!vin || !customerName || !issueDescription || !tenantId) {
    throw new HttpsError("invalid-argument", "All fields are required.");
  }

  const docRef = await db.collection("services").add({
    vin,
    customerName,
    issueDescription,
    tenantId,
    status: "PENDING",
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  return { id: docRef.id, message: "Service ticket created and queued for AI diagnosis." };
});

// ============================================================
// SERVICES: PUT /api/v1/services/{vin}/status
// Release vehicle and close ticket
// ============================================================
exports.updateServiceStatus = onCall(async (request) => {
  const { vin, status } = request.data;

  if (!vin || !status) {
    throw new HttpsError("invalid-argument", "VIN and status are required.");
  }

  // Find matching doc by VIN
  const snapshot = await db.collection("services")
    .where("vin", "==", vin)
    .where("status", "!=", "RELEASED")
    .get();

  if (snapshot.empty) {
    throw new HttpsError("not-found", "No active service log found for this VIN.");
  }

  const batch = db.batch();
  snapshot.docs.forEach(doc => {
    batch.update(doc.ref, { status, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
  });
  await batch.commit();

  return { message: `Status updated to ${status} for VIN ${vin}` };
});

// ============================================================
// INSIGHTS: GET /api/v1/insights
// Returns AI diagnostic insights (replaces insights_db.json)
// ============================================================
exports.getInsights = onCall(async (request) => {
  const tenantId = request.data.tenant_id || null;

  let query = db.collection("insights");
  if (tenantId && tenantId !== "all") {
    query = query.where("metadata.tenant", "==", tenantId);
  }

  const snapshot = await query.orderBy("createdAt", "desc").get();
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
});

// ============================================================
// AI PROCESSOR: Firestore Trigger (replaces ai_processor.py)
// Fires automatically when a new service ticket is created
// Calls Groq API and writes the diagnostic insight back
// ============================================================
exports.processAIDiagnostic = onDocumentCreated("services/{serviceId}", async (event) => {
  const snap = event.data;
  if (!snap) return;

  const service = snap.data();
  const { vin, tenantId, issueDescription } = service;

  console.log(`[AI Processor] New ticket detected - VIN: ${vin}, Tenant: ${tenantId}`);

  // Get Groq API key from Firebase environment config
  // Set it with: firebase functions:secrets:set GROQ_API_KEY
  const groqApiKey = process.env.GROQ_API_KEY;
  if (!groqApiKey) {
    console.error("[AI Processor] GROQ_API_KEY environment variable not set.");
    return;
  }

  try {
    const groq = new Groq({ apiKey: groqApiKey });

    const prompt = `You are an expert automotive diagnostic engineer with 25+ years of experience.
A vehicle has been checked into a dealership with the following reported issue:
"${issueDescription}"
VIN: ${vin}

Provide a structured diagnostic report with:
1. Root Engineering Cause: The precise technical root cause of the issue.
2. Recommended Tools & Parts: The specific tools, parts, and repair procedures needed.

Be concise but technically precise.`;

    const completion = await groq.chat.completions.create({
      model: "llama3-8b-8192",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.3,
      max_tokens: 400,
    });

    const diagnosticText = completion.choices[0]?.message?.content || "Unable to generate diagnosis.";

    // Write insight back to Firestore
    await db.collection("insights").add({
      text: diagnosticText,
      metadata: {
        vin,
        tenant: tenantId,
        serviceId: snap.id,
      },
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Update service ticket status to AI_DIAGNOSED
    await snap.ref.update({ status: "AI_DIAGNOSED" });

    console.log(`[AI Processor] Diagnosis written for VIN: ${vin}`);

  } catch (err) {
    console.error(`[AI Processor] Groq API error: ${err.message}`);
  }
});
