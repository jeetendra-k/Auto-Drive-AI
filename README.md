# 🚗 Auto-Drive AI: Cloud-Native Multi-Tenant Dealership Diagnostic Platform

> **Built for placement demonstrations** | Firebase Hosted | Groq AI Powered | Multi-Tenant Architecture

**Live App →** [https://auto-drive-ai.web.app](https://auto-drive-ai.web.app)

---

## 🌟 Overview

Auto-Drive AI is a full-stack, cloud-native vehicle service management platform designed for automotive dealership networks. It enables multiple dealerships (tenants) to manage vehicle service tickets, receive real-time AI-powered diagnostic insights, and track repair status — all from a single unified portal.

The system demonstrates enterprise-grade concepts including **multi-tenancy**, **event-driven architecture**, **AI integration**, **cloud databases**, and **role-based access control**.

---

## ✨ Key Features

| Feature | Description |
|---|---|
| 🔐 **Dealer Login Gate** | Secure per-tenant login — dealers only see their own vehicles |
| 👑 **Admin Dashboard** | Global view across all dealerships with tenant filtering |
| 🚙 **Vehicle Check-In** | Service intake form that creates tickets in Firestore instantly |
| 🤖 **AI Diagnostics** | Groq (Llama 3) powered root-cause analysis auto-generated per ticket |
| ✅ **Vehicle Release** | One-click status update closes ticket and marks vehicle as released |
| 📊 **Live Stats** | Real-time active tickets, monitored dealerships, and cache savings counters |
| ⚡ **Redis Benchmarker** | Side-by-side latency demo — PostgreSQL vs Redis cache performance |
| ☁️ **Firebase Cloud** | Full Firestore persistence — data survives refreshes, shareable globally |

---

## 🏗️ Architecture

### Cloud Mode (Firebase — Live Deployment)

```
Browser → Firebase Hosting (auto-drive-ai.web.app)
               │
               ├── Auth:     DEALER_CREDENTIALS in firebase-config.js
               ├── Services: Firestore 'services' collection
               ├── Insights: Firestore 'insights' collection
               └── SDK:      Firebase JS Compat SDK (v10)
```

### Local Development Mode (Microservices Stack)

```
┌─────────────────────────────────────────────────────────────────┐
│                    FRONTEND (HTML/CSS/JS)                        │
│                       Port: 8081                                 │
└──────────────────────┬──────────────────────────────────────────┘
                       │ REST API
         ┌─────────────▼──────────────┐
         │   FastAPI Backend (Python)  │
         │        Port: 8081           │
         └──────┬─────────────┬────────┘
                │             │
         ┌──────▼──────┐  ┌───▼──────────────┐
         │  PostgreSQL  │  │  Apache Kafka     │──► AI Processor
         │  (data store)│  │  (event stream)   │    (Groq API)
         └─────────────┘  └───────────────────┘
                │
         ┌──────▼──────┐
         │    Redis     │
         │  (cache)     │
         └─────────────┘
```

---

## 🔑 Login Credentials

| Role | Username | Password | Access Level |
|---|---|---|---|
| 👑 Admin | `admin` | `admin123` | All dealerships, all tickets |
| 🏢 Dealer 1 | `rvce-motors-01` | `rvce123` | rvce-motors-01 only |
| 🏢 Dealer 2 | `dealership-101` | `dealer101` | dealership-101 only |
| 🏢 Dealer 3 | `dealership-202` | `dealer202` | dealership-202 only |

---

## 🚀 Quick Start

### Option A — Use the Live Firebase App (No Setup)

Just open **[https://auto-drive-ai.web.app](https://auto-drive-ai.web.app)** and log in with any credentials above.

### Option B — Run Locally with Docker

**Prerequisites:** Docker Desktop, Python 3.10+

```bash
# 1. Clone the repo
git clone https://github.com/jeetendra-k/Auto-Drive-AI.git
cd Auto-Drive-AI

# 2. Start all services (PostgreSQL, Redis, Kafka, Zookeeper)
docker compose up -d

# 3. Install Python dependencies
cd backend-api
pip install -r requirements.txt   # (or use ai-service/requirements.txt)

# 4. Start the FastAPI server
python -m uvicorn main:app --host 127.0.0.1 --port 8081

# 5. Open in browser
# Navigate to http://127.0.0.1:8081
```

> **Note:** For local mode, set `USE_FIREBASE = false` in `frontend/firebase-config.js`

---

## 📁 Project Structure

```
Auto-Drive-AI/
│
├── 🌐 frontend/                    # HTML/CSS/JS single-page app
│   ├── index.html                  # Login gate + dashboard UI
│   ├── style.css                   # Dark glassmorphism design system
│   ├── app.js                      # Hybrid API layer + all UI logic
│   └── firebase-config.js          # Firebase credentials + mode toggle
│
├── ⚙️  backend-api/                 # FastAPI Python backend (local mode)
│   └── main.py                     # REST endpoints + Redis + PostgreSQL
│
├── 🤖 ai-service/                  # AI processing pipeline
│   ├── ai_processor.py             # Kafka consumer + Groq API integration
│   ├── mock_producer.py            # Demo event producer
│   ├── run_demo.py                 # End-to-end demo runner
│   └── requirements.txt
│
├── ☕ backend/                      # Spring Boot skeleton (optional)
│   └── src/...
│
├── ☁️  functions/                   # Firebase Cloud Functions (Blaze plan)
│   ├── index.js                    # All callable functions
│   └── package.json
│
├── 🔥 firebase.json                 # Firebase hosting + functions config
├── 🔒 firestore.rules              # Firestore security rules
├── 📊 firestore.indexes.json       # Firestore composite indexes
├── 🌱 seed-firestore.js            # Demo data seeder script
├── 🚀 deploy-firebase.ps1          # One-click deployment script
├── 🐳 docker-compose.yml           # Local microservices orchestration
└── 📖 README.md
```

---

## ☁️ Firebase Integration

### Tech Stack (Cloud Mode)

| Service | Firebase Product | Purpose |
|---|---|---|
| Hosting | Firebase Hosting | Serves the frontend globally via CDN |
| Database | Cloud Firestore | Persistent ticket + insights storage |
| Security | Firestore Rules | Tenant data isolation |
| Auth | Credential map (demo) | Role-based login gate |

### Switching Between Modes

Open `frontend/firebase-config.js`:

```js
// ☁️  Cloud Mode (Firestore)
const USE_FIREBASE = true;

// 💻 Local Mode (FastAPI + PostgreSQL + Redis)
const USE_FIREBASE = false;
```

### Seeding Demo Data

```bash
# Populates Firestore with 5 service tickets + 3 AI insights
node seed-firestore.js
```

### Deploying to Firebase

```bash
# Install Firebase CLI (one-time)
npm install -g firebase-tools

# Login and deploy
firebase login
firebase deploy --only hosting,firestore:rules
```

---

## 🛠️ Tech Stack

### Frontend
- **HTML5 / Vanilla CSS / JavaScript** — no framework
- **Google Fonts** — Outfit + Space Grotesk
- **Firebase JS SDK v10** — Firestore client
- **Design** — Dark glassmorphism, micro-animations, responsive grid

### Backend (Local)
- **FastAPI** (Python) — REST API server
- **PostgreSQL** — Primary data store
- **Redis** — Caching layer with latency benchmarking
- **Apache Kafka** — Event streaming for AI processing pipeline
- **Groq API (Llama 3 8B)** — AI diagnostic generation

### Cloud
- **Firebase Hosting** — CDN-backed static hosting
- **Cloud Firestore** — NoSQL real-time database
- **Firebase Cloud Functions** *(optional, Blaze plan)* — Serverless backend

### DevOps
- **Docker Compose** — Local multi-service orchestration
- **Firebase CLI** — Deployment automation

---

## 🎓 Concepts Demonstrated

This project showcases the following engineering concepts relevant for placement interviews:

1. **Multi-Tenancy** — Data isolation per dealership using tenant IDs
2. **Event-Driven Architecture** — Kafka producer/consumer pipeline
3. **CQRS Pattern** — Separate read (Redis cache) and write (PostgreSQL) paths
4. **Microservices** — Independently deployable FastAPI, AI processor, and frontend
5. **Cloud-Native Design** — Firebase Hosting + Firestore replaces entire backend
6. **Role-Based Access Control (RBAC)** — Admin vs Dealer permission scoping
7. **Hybrid Architecture** — Same codebase runs locally and on Firebase
8. **AI Integration** — LLM-powered diagnostics via Groq API

---

## 📸 Screenshots

**Login Gate** — Dealers authenticate before accessing their workspace

**Dashboard** — Active intake tickets, AI diagnostic feed, latency benchmarker

**Admin View** — Global overview across all dealership tenants

---

## 👤 Author

**Jeetendra K**
- GitHub: [@jeetendra-k](https://github.com/jeetendra-k)
- Live App: [https://auto-drive-ai.web.app](https://auto-drive-ai.web.app)

---

*Built with ❤️ for placements — RVCE 2026*
