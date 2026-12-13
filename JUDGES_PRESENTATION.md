# AgriPulse AI — Judges Presentation Guide

## 90-Second Pitch Script
> "Good morning judges. I am presenting **AgriPulse AI** for PS02: *Agricultural Supply-Demand Mismatch & Price Volatility Prediction Engine*. Farmers in Karnataka often face sudden price drops or wastage when mandi arrivals exceed local demand and storage capacity, or lose net revenue by selling to a distant market without factoring in transport costs.
> AgriPulse AI solves this in one unified workflow: farmers or analysts can upload any mandi CSV—converting tonnes, kg, and per-kg prices into standardized quintals and ₹/quintal—compare four forecasting models (Naive, Moving Average, ARIMA, and Random Forest) against a Naive baseline with transparent MAE, RMSE, and 7-day volatility metrics, detect storage-aware surpluses and shortages, simulate arrival or demand shocks in real time, and rank destination markets by **Net Revenue** after transport costs. Everything runs offline-first with a local SQLite store, a FastAPI backend, and an optional Gemini + RAG assistant."

## 3-Minute Live Demo Walkthrough
1. **Data Management:** Click *Preview sample.csv* or upload `unit_conversion_example.csv` (`2.5 tonnes → 25 q`, `₹24/kg → ₹2,400/q`), click **Import & Use Dataset**, and show the Data Quality Dashboard & Cleaned CSV download.
2. **Price Forecasting:** Switch between `Tomato` and `Onion`, select `Davangere`, `Chikkamagalore`, or `Mysore (Bandipalya)`, toggle `ARIMA`, `RandomForest`, `MA7`, and `Naive`, and point out the Naive baseline line, ARIMA 95% interval, 7-day volatility badge, and Model Comparison table (`Improvement %`).
3. **Supply-Demand Intelligence:** Show `1200 q` arrivals vs `1000 q` demand and `100 q` free storage → `100 q` storable surplus and `100 q` uncovered excess beyond capacity.
4. **What-If Simulation:** Click **Preset A (+30% Arrivals)**, adjust the **Free Storage Capacity** slider, and show the live backend before-vs-after update.
5. **Market Recommendation:** Show Net Revenue ranking (Gross − Transport) and the Optional Surplus-to-Deficit Redistribution Planner.
6. **AI Assistant:** Open the draggable AgriPulse AI launcher and ask *"Which market gives the highest net revenue?"*
