# AgriPulse AI — Judges Questions & Answers

1. **Why did you select this problem?** Price volatility and post-harvest gluts directly hurt farmer income; combining forecasting with storage-aware mismatch detection and net-revenue routing turns raw mandi data into actionable decisions.
2. **What is your unique contribution?** Integrating CSV unit normalization, Naive-benchmarked forecasting, storage-capacity-aware imbalance detection, net-revenue ranking, and an explainable AI assistant in a single offline-capable stack.
3. **Where did the data come from?** 2023–2024 Karnataka daily modal prices (`clean.csv`, 2,634 rows) from the supplied HackIgnite archive, plus Onion arrivals from Shelar, Hajare & Mangarule (2025), CC BY 4.0.
4. **How do you handle missing values?** Missing arrival quantities are preserved as `null`/`None` and **never** silently replaced with `0`, distinguishing unknown arrivals from true zero arrivals.
5. **Why use a Naive baseline?** Repeating the last observed price is the standard time-series benchmark; any ML model must prove it beats Naive on held-out chronological dates.
6. **What is MAE?** Mean Absolute Error — the average absolute difference (in ₹/quintal) between predicted and actual prices.
7. **What is RMSE?** Root Mean Squared Error — penalizes larger forecast misses more heavily than MAE.
8. **Why did you choose Random Forest?** To capture non-linear interactions across lags, rolling means, weekday/month, and (for Onion) arrival quantities.
9. **Why did you choose ARIMA?** ARIMA(1,1,0) models short-term autoregressive price momentum and provides 95% prediction intervals.
10. **Which model performed best?** On several series (`Tomato / Davangere`, `Tomato / Chikkamagalore`), simple baselines (`Naive` / `MA7`) achieved lower MAE than `RandomForest`, which we report transparently via `Improvement %`.
11. **How do you prevent data leakage?** By using chronological expanding-window backtesting (`train.py`) where training dates strictly precede held-out test dates.
12. **How is volatility calculated?** Standard deviation of valid consecutive daily percentage returns over a 7-day window (`<3%` Low, `3–7%` Moderate, `>7%` High).
13. **How is demand estimated?** Demand and storage capacity are explicit user-editable assumptions (defaulting to `1,000 q` demand and `100 q` free storage) and are clearly labeled as assumed/user-provided.
14. **How does storage affect surplus?** `Storable Surplus = min(Raw Gap, Free Storage)` and `Excess Beyond Capacity = max(0, Raw Gap - Free Storage)`, preventing double counting.
15. **How is transportation calculated?** Either `Distance (km) × Rate (₹/tonne-km) × (Quantity / 10)` OR a direct `₹/quintal × Quantity` rate—never both.
16. **How do you recommend a market?** Markets are ranked descending by estimated Net Revenue (`Gross Revenue − Transport Cost`) under an explicit full-sale assumption.
17. **What happens when arrivals increase?** Supply-demand balance shifts toward surplus/excess beyond storage capacity; our simulation explicitly states it does not fabricate a causal price crash.
18. **Is the data live?** The primary ML demo uses historical 2023–2024 data (forecasting Jan 1–7, 2025). Live AGMARKNET prices are supported separately via `/market-prices` when `DATA_GOV_API_KEY` is configured.
19. **How does RAG work?** `RagService` chunks Markdown knowledge files into a local cosine-similarity vector store (`LocalVectorStore`) and grounds responses with deterministic tool outputs.
20. **What are the current limitations?** `Bengaluru` lacks a 2023–2024 ML model (reported as unavailable), demand/storage are user-assumed, and Gemini/AGMARKNET require external API keys.
