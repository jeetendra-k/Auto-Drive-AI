#!/usr/bin/env pwsh
# Auto-Drive AI: Firebase Deployment Script
# Run this script AFTER completing the manual setup steps below.
#
# PREREQUISITES (one-time manual steps):
# 1. Go to https://console.firebase.google.com/ and create a project
# 2. Enable Firestore Database (Build > Firestore > Create Database > Test Mode)
# 3. Enable Authentication (Build > Authentication > Sign-in Method > Anonymous > Enable)
# 4. Register a Web App (Project Settings > Add App > Web) and copy the config
# 5. Paste the config into frontend/firebase-config.js and set USE_FIREBASE = true
# 6. Replace YOUR_FIREBASE_PROJECT_ID in .firebaserc with your actual project ID
# 7. Replace YOUR_GROQ_API_KEY below with your actual Groq key

Write-Host ""
Write-Host "========================================" -ForegroundColor Cyan
Write-Host "  Auto-Drive AI: Firebase Deployment   " -ForegroundColor Cyan
Write-Host "========================================" -ForegroundColor Cyan
Write-Host ""

# Step 1: Login to Firebase
Write-Host "[1/5] Logging into Firebase..." -ForegroundColor Yellow
firebase login

# Step 2: Set Groq API Key as a Firebase secret (so the Cloud Function can call Groq)
Write-Host ""
Write-Host "[2/5] Setting Groq API key as a Firebase secret..." -ForegroundColor Yellow
Write-Host "Enter your Groq API Key when prompted."
firebase functions:secrets:set GROQ_API_KEY

# Step 3: Install Cloud Functions dependencies
Write-Host ""
Write-Host "[3/5] Installing Cloud Functions dependencies..." -ForegroundColor Yellow
Set-Location functions
npm install
Set-Location ..

# Step 4: Deploy to Firebase (hosting + functions + firestore rules)
Write-Host ""
Write-Host "[4/5] Deploying to Firebase..." -ForegroundColor Yellow
firebase deploy

# Step 5: Open the live app
Write-Host ""
Write-Host "[5/5] Opening live app URL..." -ForegroundColor Yellow
$projectId = (Get-Content .firebaserc | ConvertFrom-Json).projects.default
$url = "https://$projectId.web.app"
Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host "  Deployed! Your app is live at:" -ForegroundColor Green
Write-Host "  $url" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
Write-Host ""
Start-Process $url
