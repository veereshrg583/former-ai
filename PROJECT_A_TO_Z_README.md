# AgriPulse AI — Complete A-to-Z Project Guide

**Tagline:** *Predict the Market. Reduce the Loss. Maximize Farmer Revenue.*  
**Event:** HACKIGNITE 1.0 (JCET, Hubballi · 12–13 December 2026)  
**Problem Statement:** PS02 — Agricultural Supply-Demand Mismatch & Price Volatility Prediction Engine

---

## 1. Complete Project Overview

### What is this project?
**AgriPulse AI** is an agricultural market intelligence website built to help farmers, Farmer Producer Organizations (FPOs), traders, and food processors decide **when to sell**, **how much to store**, and **which market (mandi) gives the best net income after transport costs**.

### What problem does it solve?
In India, farmers often harvest perishable crops like **Tomato** and **Onion** at the same time and bring them to the nearest local mandi without knowing:
- Whether that mandi already has too much supply (causing a price drop or spoilage).
- Whether another nearby mandi has a shortage and is paying a higher price.
- Whether the extra price at a distant mandi actually covers the truck transport cost.
- How prices have moved over the past 1–2 weeks and what range is expected over the next 3–14 days.

### Why does this problem exist?
- **Perishability:** Tomatoes spoil quickly if a mandi runs out of storage space.
- **Information gap:** Farmers see today's local price, not supply/storage pressure across neighboring mandis.
- **Transport guesswork:** A mandi offering ₹200 more per quintal looks attractive, until ₹250/quintal transport wipes out the gain.
- **Language & literacy barriers:** Many farmers prefer **Kannada (ಕನ್ನಡ)** or **Hindi (हिन्दी)** and find voice questions easier than typing.

### Who are the target users?
1. **Small & medium farmers** deciding which mandi to send their harvest to today.
2. **Farmer Producer Organizations (FPOs)** aggregating 50–500 quintals from member farmers and planning transport under a budget.
3. **Agricultural traders & commission agents** spotting surplus/shortage imbalances across Karnataka markets.
4. **Food processors** planning procurement when arrivals are high and prices soften.

### What is the main objective?
To combine **official government mandi prices (AGMARKNET)**, **multi-model historical price forecasting**, **storage-aware supply-demand mismatch detection**, **budget-constrained transport optimization**, and a **multilingual voice AI assistant** into one simple, easy-to-read platform.

---

## 2. Complete Website Walkthrough

### A. Public Landing Page (`/` or `#home`)
The landing page is open to everyone without logging in so anyone (including judges) can immediately understand and test key insights:
1. **Top Navigation Bar:**
   - **AgriPulse AI Logo:** Animated leaf-and-pulse logo; clicking returns to top.
   - **Links:** *Home*, *Our focus* (scrolls to harvest transport comparison), *AI Assistant* (scrolls to the voice/chat showcase).
   - **Language Selector (`English` / `ಕನ್ನಡ` / `हिन्दी`):** Instantly translates the entire website without reloading and remembers the choice.
   - **Open Dashboard Button:** Takes logged-in users to the Analytics Dashboard, or redirects unauthenticated users to the **Login** screen first.
2. **Cinematic Hero (`FarmStory`):**
   - 3 rotating agricultural scenes (*First light*, *On the vine*, *After harvest*) with Play/Pause and Previous/Next controls.
   - *How it works* button opens a quick step-by-step guide modal.
3. **Quick Tool Strip:** 4 shortcut cards (*Live Mandi Prices*, *Price Forecasts*, *Supply & Demand*, *Voice AI Assistant*).
4. **Our Focus (`ProjectFocus` — "Where should the harvest go?"):**
   - Explains mandi gluts and features an interactive **10-quintal tomato transport slider** (`₹0` to `₹300/q`) comparing Local Mandi (`₹2,000/q`) vs Distant Mandi (`₹2,100/q`) after transport.
   - *Example:* At `₹150/q` transport, Local gives `₹20,000`, Distant gives `(2100 - 150) × 10 = ₹19,500` — so **Local mandi pays ₹500 more**.
5. **Smarter Decisions for Farmers (3-Card Section):**
   - Shared **Crop Selector** (`Tomato` / `Onion`) and **Market Selector** (`Davanagere`, `Chikkamagaluru`, `Mysuru (Bandipalya)`).
   - **Card 1 — Weather Impact:** Marked **"Simulated Weather Scenario"**. Lets users pick *Heavy Rainfall*, *Moderate Rainfall*, *Dry / Low Rainfall*, or *Normal Seasonal* to see estimated supply impact (`-18%` arrivals under heavy rain) and price direction (`+8.64%` upward pressure).
   - **Card 2 — Price Prediction:** Shows latest observed price & date (`2024-12-31`), expected 7-day price, 80% prediction interval, a mini trend chart, and an expandable **"View Model Comparison"** table (*Moving Average*, *ARIMA*, *XGBoost* with real held-out MAE & RMSE).
   - **Card 3 — Smart Redistribution:** Minimal inputs (**Quantity in quintals** + **Transport Budget in ₹**) + **"Find Best Market"** button. Displays the best destination route (e.g., `Davangere → Chikkamagalore`), allocated quintals, transport cost, remaining budget, and estimated net proceeds.
6. **Meet Your AI Farming Assistant (`AiAssistantShowcase`):**
   - Introduces voice and multilingual chat capabilities with **"Talk to AgriPulse AI"** (opens chat) and **"Speak with Voice"** (opens chat and starts microphone listening) plus a sample conversation preview.
7. **Methodology Strip ("What goes into a forecast?"):** 3 simple steps explaining data checks, 14-day uncertainty bands, and held-out error testing.

### B. Authentication Pages (`#login` and `#register`)
- **Split-Screen Layout:** Left 40% displays a sunrise photograph of an Indian farmer holding freshly harvested tomatoes with *"Empowering Farmers, Connecting Markets."* (on mobile, appears as a top banner); Right 60% holds the form.
- **Login Form:**
  - *Username*, *Password* (with show/hide eye icon), *Remember me* (keeps session for 30 days instead of 24 hours), *Forgot password?* link, *Login* button, *Create account* link, and *Back to home* button.
- **Registration Form:**
  - *Full name*, *Unique username*, *Password*, *Confirm password*, *Create account* button, and *Already have an account? Login* link.
  - Upon registration, issues a **One-Time Recovery Code** (e.g., `AGP-71F41C`) to save for future password resets.
- **Forgot Password Form:**
  - *Username*, *One-time recovery code*, and *New password*.

### C. Protected Dashboard (6 Pages via Sidebar or Bottom Floating Dock)
- **Top Dashboard Header:**
  - Sidebar toggle button, Page title, **Global Search** (quickly jumps to a crop+market pair), **Dataset Switcher** (`Historical 2023–2024`, `Synthetic Seed 42`, or user-imported CSV), **Commodity Selector** (`Tomato`, `Onion`), **Market Selector** (`Davangere`, `Chikkamagalore`, `Mysore (Bandipalya)`, `Bengaluru`), **Dynamic Status Badges** (`AGMARKNET Connected` / `Cached Market Data` / `Government Feed Unavailable`, active dataset, and `ML Forecast · Historical Model`), **Language Selector**, **Notifications Bell** (surplus/shortage alerts), and **User Profile Menu** (shows logged-in user's full name, `@username`, and **Logout**).
- **Page 1 — Overview (`#overview`):**
  - Hero summary, **Download Farmer Report (EN/KN/HI)** button, **4 KPI Cards** (Current Modal Price, 7-Day Forecast Price, Supply-Demand Status, Best Net Market), the **Live Mandi Prices** auto-scrolling board, Price Trend & Forecast chart, Market Price Comparison chart, and Supply vs Demand bar chart.
- **Page 2 — Data Management (`#data-management`):**
  - Drag-and-drop or browse CSV upload, **Unit Selectors** (Price: ₹/quintal, ₹/kg, ₹/tonne; Arrivals: quintals, tonnes, kg), **Synthetic Dataset Generator** (seed `42`), validation summary (accepted rows, rejected rows, imputed prices, duplicates, unit conversions, outliers), **Import to Database**, **Download Cleaned CSV**, and **Share with AI Assistant** toggle.
- **Page 3 — Price Forecasting (`#price-forecasting`):**
  - Model selector (*SeasonalMA*, *MA7*, *ARIMA*, *RandomForest*, *Naive*), Horizon selector (*3, 5, 7, 10, 14 days*), Historical vs Forecast chart with 80% uncertainty band & Naive baseline comparison, 7-day rolling volatility metrics, and 14-day held-out evaluation table (MAE, RMSE, MAPE). Displays *"Forecast unavailable for this market"* if `Bengaluru` is chosen (because no model is trained for Bengaluru).
- **Page 4 — Supply-Demand Intelligence (`#supply-demand`):**
  - Editable Arrivals, Demand, and Free Storage per market, **Advanced Stock Mode** toggle (adds Opening Stock & Target Closing Stock), storage utilization gauges, imbalance badges (*Acute Shortage*, *Surplus*, *Excess Beyond Storage*, *Balanced*), and Supply vs Demand bar chart.
- **Page 5 — Market Recommendation (`#market-recommendation`):**
  - Quantity (quintals) and Transport Rate input (either **Distance-based ₹/tonne-km** or **Direct ₹/quintal**), Destination checkboxes, ranked table showing Gross Revenue, Transport Cost, Net Revenue, and best-vs-second-best difference, plus a **Redistribution Transfer Plan** showing suggested inter-mandi transfers.
- **Page 6 — What-If Simulation (`#what-if`):**
  - Quick Preset Buttons: **Scenario A (Arrivals +30%)**, **Scenario B (Demand +20%)**, **Scenario C (Both +30% / +20%)**, **Reset**, custom sliders (`-50%` to `+80%`), Free Storage slider, Before-vs-After comparison chart, **Save Scenario**, **Load Saved Scenario**, and **Export Scenario JSON**.

### D. Persistent Draggable AI Chatbot (`FloatingAssistant`)
- Available on both the Landing Page and all 6 Dashboard Pages.
- Draggable launcher button + expandable/minimizable chat window.
- **Language selector** (`Auto`, `English`, `ಕನ್ನಡ`, `हिंदी`, `Hinglish`), **Microphone button** (`Start Listening` / `Stop Listening` with live editable speech transcript), **Read Aloud / Stop Speaking** buttons on replies, **Suggested Questions**, **Source Citations**, and **Copy / Retry**.

---

## 3. Complete Feature Analysis

| Feature | Purpose | Inputs | Output | Real-World Use Case | Status & Limitations |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Live Mandi Prices Board** | Show real Karnataka mandi rates | State, optional search/filters/category | Auto-scrolling table of modal/min/max prices, change vs previous day, report date | Farmer checks today's or latest official prices across 59+ crops | **Verified Working** (155 SQLite-cached records from `2026-12-12` served in `<200ms`; upstream `api.data.gov.in` refreshes in background when daily data is published) |
| **3-Tier Live Data Fallback** | Never show fake prices or hang | Live API -> SQLite cache -> Optional Historical button | Honest badge (*AGMARKNET Connected*, *Cached Market Data*, *Historical Not Live*) | Early morning before mandis upload today's prices | **Verified Working** |
| **Synthetic Weather Impact** | Estimate rain/dry spell supply effect | Crop, Market, Scenario (`heavy_rain`, etc.) | Supply % change, price direction, correlations | Farmer checks how heavy monsoon rain may tighten tomato arrivals | **Demo / Synthetic-Data Based** (seed `42`; clearly labeled *"Simulated Weather Scenario"*) |
| **Multi-Model Price Forecasting** | Predict 3–14 day price movement | Crop, Market, Model, Horizon, Dataset | Forecast curve, 80% range, MAE/RMSE/MAPE | Trader checks whether tomato prices are trending up next week | **Verified Working** (uses historical `2023–2024` `clean.csv` or synthetic/imported CSV; not live 2026 prices) |
| **Supply-Demand & Storage Engine** | Detect surplus, shortage & wastage risk | Arrivals, Demand, Free Storage, Stock | Supply ratio, storable surplus, uncovered excess, alerts | FPO sees 200 q surplus with only 100 q storage -> 100 q needs transport | **Verified Working** (uses configurable default demand/storage assumptions in `market_config.json`) |
| **Market Recommendation & LP Optimizer** | Maximize net proceeds within transport budget | Origin, Quantity (q), Transport rate or Budget (₹) | Ranked destinations, allocated quintals, transport cost, net proceeds | Farmer with 20 q and ₹3,000 budget finds Chikkamagalore beats Davangere | **Verified Working** (uses SciPy HiGHS or pure-NumPy LP fallback on Windows DLL-restricted systems) |
| **What-If Simulator & Persistence** | Test supply/demand shocks before selling | Arrival % slider, Demand % slider, Storage | Before vs after mismatch, saved scenarios in SQLite | FPO tests +30% harvest arrivals + +20% festival demand | **Verified Working** |
| **CSV Upload, Cleaning & Imputation** | Let users analyze their own mandi CSV | `.csv` file + unit selections | Quality report, cleaned CSV export, private SQLite dataset | Cooperative uploads its own 2025 mandi register | **Verified Working** (requires login; isolated per user) |
| **Multilingual UI (`EN / ಕನ್ನಡ / हिन्दी`)** | Make platform accessible to local farmers | Language dropdown | Instant UI translation + `localStorage` persistence | Kannada-speaking farmer reads mandi board & cards in ಕನ್ನಡ | **Verified Working** (landing, header, nav, live board, 3 cards, report, chatbot translated; some deep sub-page analytical copy remains English) |
| **Voice Assistant (STT + TTS)** | Hands-free questions & spoken replies | Microphone speech (`en-IN`, `kn-IN`, `hi-IN`) | Editable text transcript + spoken Read Aloud | Farmer speaks in Kannada instead of typing | **Implemented — Hardware-Dependent** (UI & error handling verified; physical mic/speaker requires Chrome/Edge hardware test) |
| **Unicode Farmer Report** | Downloadable summary for sharing/printing | Active crop, market, dataset, language | Printable HTML/PDF report in EN/KN/HI | Farmer takes printed plan to FPO meeting | **Verified Working** |
| **Username/Password Auth & Isolation** | Protect private datasets & saved scenarios | Full name, Username, Password | `HttpOnly` session cookie, one-time recovery code (`AGP-XXXXXX`) | Two users log in separately without seeing each other's CSVs | **Verified Working** |

---

## 4. Dashboard, Charts and Graphs

1. **Price Trend & Forecast Chart (`PriceTrendChart`):**
   - **Represents:** Observed past prices (solid green line) followed by modeled future prices (dashed gold/amber line), optional Naive baseline, and shaded 80% uncertainty range.
   - **Axes & Units:** X-axis = Calendar Date (`YYYY-MM-DD`); Y-axis = Modal Price in **₹ per quintal (`₹/q`)**.
   - **Decision & Example:** If Tomato in Davangere was `₹1,150/q` on `2024-12-31` and the 7-day forecast is `₹1,173/q` (range `₹1,050–₹1,295/q`), prices are relatively flat—holding carries storage risk without strong upside.
2. **Market Price Comparison Chart (`MarketPriceComparisonChart`):**
   - **Represents:** Latest dataset modal prices side-by-side across Karnataka markets.
   - **Axes & Units:** X-axis = Market Name; Y-axis = Price (`₹/q`).
   - **Decision & Example:** Quickly spot if Mysuru (`₹2,610/q`) pays more than Davangere (`₹2,450/q`) before factoring transport.
3. **Supply vs Demand Bar Chart (`SupplyDemandBarChart`):**
   - **Represents:** Available Supply vs Net Requirement vs Free Storage per market.
   - **Units:** Quintals (`q`, where `1 q = 100 kg`, `10 q = 1 tonne`).
   - **Formulas:**
     - `Supply Ratio = Arrivals ÷ Demand`
     - `Raw Gap = Arrivals − Demand`
     - `Storable Surplus = min(max(Raw Gap, 0), Free Storage)`
     - `Uncovered Excess = max(0, Raw Gap − Free Storage)`
     - `Storage Utilization % = Occupied Storage ÷ Total Storage × 100`
   - **Example:** Arrivals = `1,200 q`, Demand = `1,000 q`, Free Storage = `100 q` → Raw Gap = `+200 q` surplus; `100 q` can be stored and **`100 q` is uncovered excess** at spoilage/price-drop risk.
4. **Before vs After Simulation Chart (`SimulationComparisonChart`):**
   - **Represents:** Baseline vs Shocked arrivals, demand, and surplus/shortage bars.
   - **Example:** Under Scenario A (Arrivals `+30%` on `1,200 q`), arrivals jump to `1,560 q`, widening the gap from `+200 q` to `+560 q`.
5. **Live Mandi Prices Scrolling Board (`LiveMarketBoard`):**
   - **Represents:** Real government AGMARKNET records across Karnataka districts with Commodity, Market, District, Variety, Min/Max/Modal Price (`₹/q`), Price Change (`↑`/`↓` vs previous saved snapshot), and Report Date.
   - **Controls:** `Pause`/`Play`, `Slow`/`Normal`/`Fast` scroll speed, `Expand` (fullscreen terminal), `Refresh`, Category chips, Search, and `Export CSV`.

---

## 5. Data and Information

- **Official Government Data (Live / Cached):** Fetched from **AGMARKNET via data.gov.in** (resource `9ef84268-d588-465a-a308-a864a43d0070`). Every successful fetch is saved in a local SQLite database (`live_mandi_history.db`). Previously saved official Karnataka records (`155` records across `59` commodities and `19` markets, latest date `2026-12-12`) are served immediately (`<200ms`) while fresh data is checked in the background. Empty daily responses never overwrite valid cached reports.
- **Bundled Historical Dataset (`clean.csv`):** Daily historical records (`2023-01-01` to `2024-12-31`) for **Tomato** and **Onion** across **Davangere**, **Chikkamagalore**, and **Mysore (Bandipalya)**. Used for ML model training, evaluation, and historical demonstrations—never mixed with live 2026 AGMARKNET prices.
- **Reproducible Synthetic Dataset (`seed=42`):** Generated deterministically (`4,386` rows across `2024-01-01` to `2025-12-31`) with seasonal/weekly patterns, ~3% missing values, and documented outliers for testing data cleaning pipelines.
- **Synthetic Weather Data (`seed=42`):** Generated for Karnataka seasons (*Winter*, *Summer*, *Kharif Monsoon*, *Rabi Post-Monsoon*) to simulate rainfall-supply relationships.
- **User-Uploaded CSVs:** Stored privately per logged-in user in SQLite with unit normalization (`1 tonne = 10 q`, `100 kg = 1 q`), duplicate detection, and causal `<=3`-day forward-fill imputation (never copying across crops/markets or using future dates).

---

## 6. AI and Prediction Features

1. **Multi-Model Forecasting (`Moving Average`, `ARIMA`, `XGBoost`, `SeasonalMA`, `RandomForest`, `Naive`):**
   - **Why needed:** Farmers need to know if prices are likely to rise or fall over the next week and how wide the uncertainty is.
   - **How it works simply:** The system splits past prices strictly in time order (Train → Validation → Final 14-day Held-Out Test) with zero future leakage. It picks the lowest-error validation model and reports honest held-out **MAE** (average rupee error per quintal) and **RMSE**.
   - **Sample Real Held-Out Metrics (`Tomato` · `Davangere`, cutoff `2024-12-31`):** Moving Average (`MAE ₹470.41`), ARIMA (`MAE ₹478.57`), XGBoost (`MAE ₹558.39`).
   - **Actual vs Predicted:** Live AGMARKNET rows show *observed mandi prices*; forecast curves show *modeled estimates* with an explicit historical cutoff notice.
2. **Budget-Constrained Redistribution Optimizer (Linear Programming):**
   - Evaluates selling price, distance, transport cost, spoilage/handling cost, destination demand, and the farmer's **transport budget** to allocate quintals to the highest net-proceeds market without exceeding budget or demand.
3. **Voice & Multilingual RAG AI Chatbot:**
   - Uses browser speech recognition (`en-IN`, `kn-IN`, `hi-IN`) + text-to-speech (`Read Aloud`).
   - Answers market price, weather impact, 7-day forecast, and budget transport questions using **deterministic backend calculations and saved SQLite data** (in `<350ms`), plus local knowledge retrieval (RAG) and optional Gemini natural-language explanation when configured.

---

## 7. Complete User Journey (Step-by-Step Farmer Scenarios)

### Scenario 1: Ramesh (Tomato Farmer in Davanagere with 20 Quintals & ₹3,000 Budget)
1. Ramesh opens `http://localhost:5173/`, switches the top language selector to **ಕನ್ನಡ**, and checks the **Smarter Decisions for Farmers** cards:
   - **Weather Impact** shows *Heavy Rainfall* could cut arrivals by `-18%` and push prices up.
   - **Smart Redistribution** (`20 q`, `₹3,000` budget) recommends **Davangere → Chikkamagalore**: Transport cost = `₹2,325`, Remaining budget = `₹675`, Estimated net proceeds = **`₹37,207`** (`₹17,607` more than selling locally under that model's reference prices).
2. Ramesh clicks **Open Dashboard**, creates an account (`ramesh_gowda`), saves his one-time recovery code (`AGP-XXXXXX`), and sees **155 Karnataka AGMARKNET records** on the Overview board.
3. He clicks **Download Farmer Report** to save a Kannada summary for his FPO.

### Scenario 2: Kavitha (FPO Manager Checking Storage & Arrival Surge)
1. Kavitha logs in and opens **Supply & Demand** (`#supply-demand`). With `1,200 q` arrivals, `1,000 q` demand, and `100 q` free storage, she sees a `+200 q` surplus (`100 q` uncovered excess).
2. She opens **What-If Simulation** (`#what-if`), clicks **Scenario A (+30% Arrivals)**, sees uncovered excess jump, saves the scenario (`"Monsoon Arrival Shock"`), and uses **Market Recommendation** to plan inter-mandi transfers.

---

## 8. Important Terminologies

- **Quintal (`q`):** Standard Indian agricultural weight unit equal to **100 kg** (`10 quintals = 1 metric tonne`).
- **Modal Price:** The most common selling price at which the maximum quantity of a crop was traded in a mandi on that day.
- **Min / Max Price:** Lowest and highest traded prices for that crop/variety on that day.
- **AGMARKNET:** Official Indian government agricultural marketing portal publishing mandi prices via `data.gov.in`.
- **Supply Ratio (`Arrivals ÷ Demand`):** Above `1.3` signals excess supply risk; below `0.7` signals acute shortage.
- **Uncovered Excess:** Surplus produce that exceeds both daily demand and available free storage—the portion most at risk of spoilage or distress selling.
- **MAE (Mean Absolute Error):** Average prediction error in `₹/quintal` (lower is better).
- **RMSE (Root Mean Squared Error):** Error metric that penalizes large prediction misses more heavily.
- **MAPE:** Average percentage error (`excluded` when actual price is zero).
- **Naive Baseline:** Simplest benchmark that predicts tomorrow's price equals today's last observed price.
- **Net Proceeds:** Expected selling value minus transport and handling/spoilage costs (distinct from full farm profit, which also includes cultivation costs).
- **RAG (Retrieval-Augmented Generation):** AI technique where the chatbot looks up verified project facts before answering so it does not guess.

---

## 9. Innovation and Uniqueness

1. **Storage-Aware Mismatch Detection:** Instead of only comparing arrivals vs demand, AgriPulse explicitly models **free storage capacity** to flag *uncovered excess* before produce spoils.
2. **Budget-Constrained Linear Programming:** Most apps rank markets by gross price; AgriPulse optimizes net proceeds under the farmer's real **truck transport budget**.
3. **Honest 3-Tier Data Separation:** Never mixes `2023–2024` historical ML demonstrations with `2026` AGMARKNET reports, and never replaces empty daily feeds with fake numbers.
4. **Full EN / ಕನ್ನಡ / हिन्दी + Voice Accessibility:** Lowers barriers for regional farmers using zero-cost browser speech APIs.

**Honest Current Limitations:**
- Historical ML forecasts use `2023–2024` data (`clean.csv`) rather than continuously retrained `2026` daily prices.
- Weather impact uses deterministic synthetic weather (`seed=42`), not a live meteorological API.
- Demand and storage parameters are configurable defaults (`market_config.json`) unless entered by the user.
- Voice recognition & Read Aloud depend on browser/OS hardware support (Chrome/Edge).

---

## 10. Hackathon Judge Questions and Answers (52 Q&As)

### Problem Statement & Objective
1. **What problem does AgriPulse AI solve?** It helps farmers avoid distress selling and spoilage by predicting short-term price trends, detecting mandi supply-storage mismatches, and recommending the best selling market after transport costs.
2. **Why focus on Tomato and Onion?** Both are high-volatility, perishable staple crops in Karnataka where sudden arrival gluts cause steep price drops.
3. **Who is the primary user?** Individual farmers, FPOs, agricultural traders, and food processors.
4. **How does it align with PS02?** It implements all five PS02 pillars: CSV ingestion/cleaning, multi-model forecasting vs baseline, storage-aware mismatch detection, net-revenue recommendation with what-if simulation, and interactive visualization.
5. **Why is transport cost included?** A distant mandi paying `₹150/q` more is actually a loss if transport costs `₹200/q`.

### Features & Walkthrough
6. **What is on the Landing Page?** Cinematic agricultural story, 10-quintal transport trade-off card, *Smarter Decisions for Farmers* (Weather, Price Prediction, Smart Redistribution), and *Meet Your AI Farming Assistant*.
7. **Why did you remove the old landing demo?** To replace static demo snippets with genuine backend-powered Weather, Multi-Model Forecast, LP Redistribution, and AI Assistant cards while keeping the full tools inside the authenticated dashboard.
8. **Why add Login & Registration?** So each farmer or FPO can upload private CSVs, save what-if scenarios, and keep their data isolated in SQLite.
9. **How does password recovery work without paid SMS?** During registration, each user gets a unique one-time recovery code (`AGP-XXXXXX`) stored hashed in SQLite, which resets the password safely offline.
10. **What happens if someone clicks Open Dashboard without logging in?** They are redirected to the split-screen Login page and returned to their requested dashboard tab right after signing in.

### Data Sources & Live AGMARKNET
11. **Where do live mandi prices come from?** From the Government of India's AGMARKNET dataset on `data.gov.in`.
12. **What happens if `data.gov.in` has not uploaded today's Karnataka records yet (like early morning)?** Our backend detects `0` records, preserves the `155` previously saved official Karnataka records (`2026-12-12`) in SQLite, displays them immediately with a **Cached Market Data** badge and exact report date, and checks for fresh records in the background.
13. **Do you ever show 2023–2024 historical data as live prices?** No. Historical data is strictly labeled `Historical (Not Live)` and only shown when explicitly selected.
14. **How many crops does the Live Mandi Board support?** Any commodity returned by AGMARKNET—currently `59` commodities across `19` Karnataka markets, not limited to Tomato and Onion.
15. **How is the price change arrow (`↑` / `↓`) calculated?** By comparing the latest modal price against the previous saved SQLite snapshot for the exact same market, commodity, variety, and grade—never randomly generated.
16. **Why did the header previously say "DEMO DATA" and how did you fix it?** It was a static banner; we replaced it with live independent badges showing actual AGMARKNET status, active dataset, and historical model label.

### Dashboard, Charts & Math
17. **How is Available Supply calculated?** `Expected Arrivals + Opening Stock` (or Expected Arrivals when advanced stock mode is off).
18. **How is Uncovered Excess calculated?** `max(0, (Arrivals − Demand) − Free Storage)`—this is the surplus that neither buyers nor storage can absorb.
19. **What triggers a Surplus vs Shortage alert?** Supply Ratio above `1.30` flags excess supply risk; below `0.70` flags acute shortage; projected storage utilization above `80%` flags high storage risk.
20. **How does the What-If Simulator work?** Users test `+30%` arrivals, `+20%` demand, both together, or custom sliders (`-50%` to `+80%`) and see before-vs-after storage and imbalance changes.
21. **Does changing arrivals in What-If automatically invent a new price?** No. For price-only models, forecast prices remain unchanged and the UI honestly explains why supply shocks do not fabricate a new price.
22. **What is the difference between Net Proceeds and Profit?** Net Proceeds = `Selling Value − Transport − Handling/Spoilage`. We do not call it "profit" because farming/harvesting costs and mandi commissions are not included.

### Machine Learning & Predictions
23. **Which forecasting models are available?** *Moving Average (MA7)*, *SeasonalMA*, *ARIMA*, *Random Forest*, *XGBoost*, and *Naive* baseline.
24. **How do you prevent data leakage?** By using strict chronological splits (Train → Validation → Final 14-day Held-Out Test) and causal forward-fill (`<=3` days) per crop-market without looking at future rows.
25. **Why include the Naive baseline?** To prove honestly whether a complex model actually beats simply repeating the last known price.
26. **What if Bengaluru is selected for forecasting?** Because no model is trained on Bengaluru in `clean.csv`, the UI honestly displays *"Forecast unavailable for this market"* instead of mapping Bengaluru to another city.
27. **Why are forecast dates anchored to late 2024 / early 2025?** Because the bundled `clean.csv` ends on `2024-12-31`, and we clearly label those forecasts as historical model demonstrations rather than pretending they are live 2026 forecasts.
28. **How are prediction intervals calculated?** Using ARIMA confidence intervals where available or empirical validation residual standard deviations (`80%` interval).
29. **How is volatility measured?** Using 7-day rolling standard deviation of consecutive daily percentage price changes and largest observed drop.

### Weather, Optimization & CSV
30. **Is the Weather Impact card using live weather?** No—it is clearly labeled **"Simulated Weather Scenario"** using reproducible synthetic weather (`seed=42`) correlated with historical arrivals.
31. **How does Smart Redistribution choose a market?** It solves a budget-constrained Linear Programming problem (`scipy.optimize.linprog` with pure-NumPy fallback) maximizing net proceeds subject to quantity, demand, and transport budget limits.
32. **What happens if the farmer's transport budget is ₹0?** The optimizer enforces the budget constraint (`₹0` transport spent) and only recommends zero-cost local options or flags infeasibility.
33. **How does CSV upload handle different units?** Users select price (`₹/q`, `₹/kg`, `₹/tonne`) and arrival (`q`, `tonnes`, `kg`) units, and the backend converts everything to standard quintals (`1 tonne = 10 q`, `100 kg = 1 q`).
34. **How does CSV cleaning handle missing values vs zero arrivals?** Zero arrivals are preserved as `0`; blank prices are only forward-filled up to 3 consecutive days within the same crop-market, and gaps >3 days are flagged and excluded.
35. **Can two users see each other's uploaded CSVs?** No. Every imported dataset and saved scenario is tagged with `owner_user_id` and protected by `HttpOnly` session cookies.

### Multilingual, Voice & Chatbot
36. **Which languages are supported?** English, Kannada (`ಕನ್ನಡ`), and Hindi (`हिन्दी`).
37. **Does switching language reload the page?** No, it updates instantaneously and persists in `localStorage`.
38. **How does the Voice Assistant work?** It uses browser-native speech recognition (`en-IN`, `kn-IN`, `hi-IN`) to transcribe into an editable input box, and `speechSynthesis` (`Read Aloud`) to speak replies.
39. **Can farmers edit voice transcripts before sending?** Yes, recognized text populates the chat box so farmers can fix any word before pressing Send.
40. **Why didn't the chatbot get stuck waiting for Gemini or AGMARKNET?** We added a `10s` Gemini timeout, `15s` frontend stream abort, and `allow_network=False` on chatbot market queries so it reads SQLite in `<200ms`.
41. **What if Gemini API key is missing or offline?** The chatbot still answers using deterministic backend tools (live/cached prices, weather, forecasts, LP redistribution) and local RAG knowledge, clearly labeled as local tools.
42. **Can the chatbot answer in Kannada and Hindi?** Yes—tested with Kannada (`ದಾವಣಗೆರೆಯಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?`) and Hindi (`आज प्याज की कीमत क्या है?`) returning localized answers.

### Real-World Implementation, Limitations & Future Scope
43. **How fast is the application locally?** Cached AGMARKNET board loads in `<1s` (`173ms` API, `955ms` browser) and deterministic chatbot queries respond in `<350ms`.
44. **What are the main limitations right now?** Historical ML models stop at `2024-12-31`, weather is synthetic (`seed=42`), demand/storage defaults are assumed unless edited, and physical mic/audio requires Chrome/Edge hardware.
45. **How can this scale to real deployment?** Host the FastAPI backend on a cloud server with persistent PostgreSQL/SQLite, set `VITE_API_BASE_URL` on Vercel, schedule daily AGMARKNET retraining, and connect a live IMD weather API + SMS gateway.
46. **How do you prevent fake data in demonstrations?** Every data source badge (`AGMARKNET Connected`, `Cached Market Data`, `Historical (Not Live)`, `Simulated Weather Scenario`) explicitly tells the user what type of data they are viewing.
47. **What does the Farmer Report include?** AgriPulse logo, timestamp, crop/market/dataset summary, 7-day forecast & interval, weather scenario, LP route & net proceeds, rationale, and limitations in EN, KN, or HI.
48. **Are any paid APIs required to run the core project?** No. Core forecasting, SQLite caching, LP optimization, local RAG, and browser voice work with zero paid APIs.
49. **How do you handle duplicate registrations?** Duplicate usernames return `409 Conflict` with a clear prompt to choose another username.
50. **How are passwords stored?** Salted `PBKDF2-HMAC-SHA256` (`260,000` iterations)—never plain text.
51. **What if a farmer has a slow internet connection?** Previously fetched AGMARKNET prices are cached in SQLite and served immediately, and the historical/synthetic modes work 100% offline.
52. **Why is AgriPulse AI practical for small farmers?** It hides complex math behind simple cards, spoken Kannada/Hindi support, and clear rupee-per-quintal recommendations.

---

## 11. Presentation Preparation

### 30-Second Introduction
> "Hi, I'm presenting **AgriPulse AI**, built for PS02. Small farmers often lose money by selling perishable crops like tomatoes and onions in an oversupplied local mandi or paying more in truck transport than the extra price they earn elsewhere. AgriPulse AI brings together real government AGMARKNET prices, multi-model price forecasting, storage-aware surplus alerts, and a budget-constrained transport optimizer—accessible in English, Kannada, and Hindi with built-in voice assistance."

### 1-Minute Explanation
> "Farmers face three linked problems: price volatility, mandi storage gluts, and transport guesswork. On our public home page, any farmer can immediately test **Weather Impact**, **7-Day Price Prediction** comparing Moving Average, ARIMA, and XGBoost, and **Smart Redistribution**, which uses Linear Programming to find the best mandi within their truck budget. Logging in with a simple username and password unlocks the 6-page analytics dashboard: live auto-scrolling Karnataka AGMARKNET prices cached in SQLite, private CSV upload with automatic unit conversion, supply-demand storage mismatch gauges, what-if shock simulations, downloadable multilingual farmer reports, and a voice-enabled AI assistant in English, ಕನ್ನಡ, and हिन्दी."

### 3-Minute Presentation & Live Demo Script
1. **0:00–0:35 (Landing Page & Language Switch):** Show the cinematic landing page, switch the top language dropdown from **English** to **ಕನ್ನಡ** and back, and explain the 10-quintal transport slider (*Local vs Distant mandi*).
2. **0:35–1:15 (Smarter Decisions 3 Cards):** Demonstrate **Weather Impact** (*Simulated Weather Scenario*), expand **View Model Comparison** on **Price Prediction** (showing genuine MAE/RMSE), and click **Find Best Market** on **Smart Redistribution** (`20 q`, `₹3,000` budget → `Davangere → Chikkamagalore`).
3. **1:15–1:45 (Authentication & Overview):** Click **Open Dashboard**, show the split-screen Login/Register page, sign in, and highlight the **155 Karnataka AGMARKNET records** on the auto-scrolling Live Mandi Board + **Download Farmer Report**.
4. **1:45–2:30 (Deep Analytics):** Briefly open **Supply & Demand** (highlighting *Uncovered Excess* beyond storage) and **What-If Simulation** (click *Scenario A: Arrivals +30%* and show Before-vs-After chart).
5. **2:30–3:00 (Voice & Multilingual Chatbot):** Open the **AgriPulse Assistant**, point out the Microphone (`Start Listening`) and `Read Aloud` buttons, ask `"What is the latest tomato price?"` or `"ದಾವಣಗೆರೆಯಲ್ಲಿ ಟೊಮೆಟೊ ಬೆಲೆ ಎಷ್ಟು?"`, and conclude with the instant grounded answer.

---

## 12. Feature Verification Matrix

| Feature | Classification | Evidence Observed |
| :--- | :--- | :--- |
| **Landing Page & 3 Decision Cards** | **Fully working and verified** | Playwright verified Weather, Multi-Model Comparison (`MA`, `ARIMA`, `XGBoost`), and LP Redistribution (`20 q`, `₹3,000` budget) with `0` page/console errors |
| **Live Mandi Board & SQLite Fallback** | **Fully working and verified** | Backend returned `155` saved AGMARKNET records (`2026-12-12`) in `173.2ms`; browser rendered in `955ms` |
| **Username/Password Auth & Isolation** | **Fully working and verified** | `test_auth_system.py` + `pw_auth_v2.mjs` (`8/8 PASS`) verified registration, recovery code, `409` duplicate check, persistence, logout, and cross-user isolation |
| **Price Forecasting, Supply-Demand, Recommendation, What-If, CSV** | **Fully working and verified** | `42/42` backend tests + `test_api.py` (`PASS`) + `tsc --noEmit` (`TSC=0`) + `vite build` (`BUILD=0`) |
| **EN / ಕನ್ನಡ / हिन्दी Translation** | **Partially working** *(core UI complete; deep sub-page copy English)* | Verified instant switching & `localStorage` persistence on landing, header, nav, live board, 3 cards, report, and chatbot |
| **Weather Impact Card** | **Demo or synthetic-data based** | Uses reproducible `seed=42` synthetic weather; explicitly labeled *"Simulated Weather Scenario"* |
| **Voice Assistant (Mic & Read Aloud)** | **Implemented but not verified** *(hardware-dependent)* | Controls, permissions, error handling, and `Read Aloud` button verified in Chromium; physical mic/speaker requires manual hardware test |
| **Vercel Live Backend (`/api/*`)** | **Broken / Not Implemented on Vercel** | `https://former-ai.vercel.app` serves static frontend (`200`), while `/api/markets/live` returns `404` without a hosted FastAPI backend |

---

## 13. Quick Revision Cheat Sheet (Read Before Presenting)

- **One-Liner:** *AgriPulse AI helps farmers decide where and when to sell using live AGMARKNET prices, ML forecasts, storage mismatch alerts, and budget-constrained route optimization.*
- **Key Numbers:** `155` Karnataka AGMARKNET records (`59` crops, `19` markets, `2026-12-12`); `1 quintal = 100 kg`, `10 q = 1 tonne`; historical dataset `clean.csv` covers `2023-01-01` to `2024-12-31` across `Davangere`, `Chikkamagalore`, `Mysore (Bandipalya)`.
- **Key Formulas:**
  - `Supply Ratio = Arrivals ÷ Demand` (`> 1.3` excess supply risk, `< 0.7` acute shortage)
  - `Uncovered Excess = max(0, (Arrivals − Demand) − Free Storage)`
  - `Net Proceeds = (Price × Qty) − Transport − Spoilage/Handling`
- **Honest Disclaimers Judges Love:**
  1. Never mix `2023–2024` historical forecasts with `2026` AGMARKNET prices.
  2. Weather Impact is a **Simulated Weather Scenario (`seed=42`)**.
  3. Bengaluru has no trained ML model, so the app honestly says *Forecast unavailable* instead of guessing.
  4. Chatbot reads SQLite cache (`<350ms`) so it never hangs or fabricates prices.
- **Local Startup Command:** `python run.py` → Frontend `http://localhost:5173/`, Backend Docs `http://127.0.0.1:8000/docs`.


---

## AgriPulse AI 2.0 — Implemented Marketplace & AI Assistant Guide (Through Phase 11)

### 1. Dual-Role Marketplace (Farmer & Buyer)
- **Authentication & Role Switching:** Users register as Farmers, Buyers, or both, and can switch active roles without mixing private role context.
- **Farmer Workspace:** Manage produce listings (`My Products`), publish selling requests (`Sell Products`), review nearby buyer matches (`Incoming Requests`), compare competing offers ranked by **Estimated Net Proceeds** (`Live Offers`), negotiate privately (`Messages`), and manage bilateral deals & inventory (`My Deals`).
- **Buyer Workspace:** Browse genuine farmer inventory (`Browse Produce`), publish household or bulk purchase requests (`Buy Products`), review farmer matches (`Incoming Requests`), compare offers ranked by **Lowest Total Purchase Cost** (`Live Offers`), negotiate (`Messages`), and track purchases (`My Purchases`).

### 2. Real-Time Matching, Notifications, Chat & Deal Management
- **Geographical Matching:** Haversine distance & district matching with configurable search radius (`5–50 km`) and privacy-safe approximate areas.
- **Real-Time WebSockets:** Authenticated notifications, private messages, typing indicators, delivery/read receipts, and structured counteroffers delivered over `/api/notifications/ws`.
- **Bilateral Deal Confirmation & Fulfillment:** Both Farmer and Buyer independently confirm immutable deal terms, coordinate pickup/delivery, confirm handover and receipt (reconciling listing inventory once via `inventory_ledger`), rate partners, raise disputes, and download EN/KN/HI transaction summaries.

### 3. Intelligent Marketplace AI Assistant (Phase 10)
- **Role-Aware Answers:** Answers Farmer and Buyer questions using authorized SQLite records (best net-proceeds offer, lowest total-cost offer, available/reserved stock, deal status, budget checks, and cached AGMARKNET prices with actual report dates).
- **Natural-Language Request Drafting:** Extracts commodity, quantity, unit, price/budget, and location into a prefilled draft card (`Review & Prefill Form →`) that always requires explicit user submission.
- **Honest Limitations:** Off-platform payments are labeled `unverified_off_platform`; historical price forecasts are based on 2023–2024 or imported CSV datasets; background Web Push requires production VAPID keys.

### 4. Administration, Verification, Moderation & Security (Phase 11)
- **Granular Admin RBAC:** Independent `admin`, `moderator`, and `dispute_reviewer` roles provisioned via local CLI (`backend/provision_admin.py`) and enforced on all `/api/admin/*` endpoints; public registration cannot grant admin privileges.
- **Manual Account Verification:** Farmers and Buyers submit adult-confirmed (18+) verification requests in `#profile` without government ID numbers or bank credentials; administrators approve or reject requests in `#admin-console` with real-time notifications.
- **Moderation, Fraud Prevention & Auditability:** Listing/rating moderation (`hidden`/`removed` listings excluded from public discovery), rule-based fraud risk detection, dispute resolution, immediate session revocation for suspended accounts, HTTP security headers middleware, and append-only `admin_audit_logs`.


---

## 5. Complete Live Demonstration Script (3–4 Minutes)

1. **Landing Page (`http://localhost:5173`):** Show the multilingual switcher (`English` / `ಕನ್ನಡ` / `हिन्दी`), hero visual, and Farmer/Buyer entry buttons.
2. **Farmer Flow:** Log in as a Farmer (`#farmer-home`), open **Sell Products**, enter `300 kg` of `Nati Tomato` at `₹26/kg` in `Davangere` (`25 km` radius), and publish.
3. **Buyer Flow:** In a second browser session, log in as a Buyer (`#buyer-home`), open **Incoming Requests** or **Browse Produce**, submit a competing offer (`200 kg` at `₹25.50/kg`, buyer-paid `₹300` transport), and show the **Purchase Budget Calculator**.
4. **Live Offer Comparison & Negotiation:** Back on the Farmer tab, open **Live Offers** to see offers ranked by **Estimated Net Proceeds**, open **Messages** for private chat/counteroffer, and select the best offer.
5. **Bilateral Deal Confirmation:** Both Farmer and Buyer confirm the exact deal snapshot in **My Deals** / **My Purchases**, reserving inventory cleanly via the inventory ledger and downloading an EN/KN/HI transaction summary.
6. **AI Assistant & Market Intelligence:** Ask the floating AI Assistant *"Which buyer offer gives me the highest net proceeds?"* or *"What is the latest AGMARKNET tomato price?"*, then show **Live Mandi Prices** and **Price Forecasting** (explicitly labeled as historical ML models).
7. **Admin Console (`#admin-console`):** Log in with the CLI-provisioned Admin account to show verification approvals, listing moderation, risk alerts, user suspension with instant session revocation, and immutable audit logs.

---

## 6. 50 Hackathon Judge Questions & Honest Answers

1. **What problem does AgriPulse AI 2.0 solve?** It connects farmers and buyers directly with transparent transport-adjusted net proceeds and total purchasing costs, reducing middleman opacity and post-harvest waste.
2. **Who are the target users?** Farmers, household/bulk Buyers (retailers, restaurants, wholesalers, traders), and platform Administrators.
3. **How is it different from a static price dashboard?** It is a two-sided marketplace with persistent listings, buy/sell requests, geographical matching, real-time notifications, competitive bidding, private negotiation, and bilateral deal confirmation.
4. **What inspired the request-and-matching flow?** Rapido-style real-time matching: a farmer or buyer posts a request, nearby eligible partners are notified immediately, and competing offers arrive in one ranked view.
5. **Can one user be both a Farmer and a Buyer?** Yes, users can hold both roles and switch active roles without mixing private role data.
6. **How do you prevent fake or self-dealing matches?** The matching engine excludes a user's own listings/requests and requires explicit opt-in and compatible commodity/radius criteria.
7. **How are Farmer offers ranked?** By **Estimated Net Proceeds** (gross value minus farmer-paid transport, handling, and disclosed charges), flagging any unknown costs.
8. **How are Buyer offers ranked?** By **Lowest Estimated Total Purchase Cost** (product value plus buyer-paid transport and handling).
9. **Why use integer paise on the backend?** To avoid floating-point rounding errors in financial comparisons and deal snapshots.
10. **What units are supported?** Kilograms (`kg`), quintals (`100 kg`), and tonnes (`1,000 kg`), normalized automatically to kilograms.
11. **How do you prevent overselling inventory?** Atomic stock reservation and an `inventory_ledger` table track reserved, fulfilled, and released quantities per listing.
12. **What happens if a deal or request is cancelled or expires?** Reserved stock is automatically released back to the listing's available quantity.
13. **Does AgriPulse AI process online payments?** No. Off-platform payment settlement is explicitly labeled `unverified_off_platform`.
14. **How do farmers and buyers agree on final terms?** Through **bilateral confirmation**: both parties independently confirm the exact immutable deal snapshot.
15. **Can users negotiate prices before confirming?** Yes, via private chat and structured two-way counteroffers synced with offer revision history.
16. **How is user privacy protected in location matching?** Only district/approximate trading areas and straight-line radius (`5–50 km`) are used; exact private coordinates are never displayed publicly.
17. **What happens if a user denies browser GPS permission?** They can manually select their district and approximate area and still use the entire platform.
18. **How are uploaded product photos secured?** Images are validated and EXIF metadata (such as GPS tags) is stripped before saving.
19. **How do real-time notifications work?** Authenticated per-user WebSocket connections (`/api/notifications/ws`) backed by a transactional outbox and missed-event recovery.
20. **Does closed-tab Web Push work right now?** The service worker and subscription endpoints are implemented, but closed-tab delivery is `unverified_pending_vapid` until production VAPID keys are configured.
21. **What languages does the website support?** English, Kannada (`ಕನ್ನಡ`), and Hindi (`हिन्दी`).
22. **Does the AI Assistant support Kannada and Hindi?** Yes, including multilingual text responses and browser Web Speech voice controls.
23. **Has physical microphone/speaker voice hardware been verified?** Software controls are verified, while physical microphone and speaker playback remain unverified hardware steps.
24. **How does the AI Assistant avoid hallucinating prices or deals?** It calls deterministic backend tools backed by SQLite and cached AGMARKNET records rather than inventing numbers.
25. **Can the AI Assistant submit requests or confirm deals on its own?** No. Natural-language drafting only prefills a review card that the user must explicitly submit.
26. **How do you prevent cross-user data leaks in the AI Assistant?** Every AI tool query is scoped to the authenticated user's ID and active role, with prompt-injection guards.
27. **What happens if the Gemini API key is missing or rate-limited?** The assistant falls back cleanly to local deterministic calculations and local RAG knowledge without crashing.
28. **Where do Live Mandi Prices come from?** From the official Government of India AGMARKNET API via `data.gov.in`, cached in SQLite (`live_mandi_history.db`).
29. **What happens if the government API is slow or down?** The dashboard immediately serves previously cached official records with their real reporting dates and `Cached Market Data` badge.
30. **Do you ever show 2023–2024 historical data as live prices?** Never. Historical datasets and live/cached AGMARKNET feeds are strictly separated and labeled.
31. **What ML models are used for price forecasting?** `Naive` baseline, `MA7`, `ARIMA`, and `RandomForest`, evaluated on held-out dates using MAE, RMSE, and MAPE.
32. **Are ML forecasts claimed as guaranteed future prices?** No, they are labeled `ML Forecast · Historical Model` based on 2023–2024 or user-uploaded CSV datasets.
33. **Can users upload their own mandi CSV files?** Yes, via Data Management with validation, missing-value handling, and unit normalization.
34. **What does Supply-Demand Intelligence compute?** Surplus/shortage ratios, price-crash risk, and spoilage risk using explicit demand and storage capacity assumptions.
35. **Are weather scenarios in What-If Simulation live weather forecasts?** No, they are user-adjustable simulation scenarios for stress-testing arrivals and demand.
36. **How are Admin accounts created?** Only via the local CLI script (`backend/provision_admin.py`) using environment or prompted credentials—never via public signup.
37. **Can a regular farmer or buyer access `/api/admin/*`?** No, all admin endpoints enforce `admin_role` and return HTTP `403`.
38. **What can Administrators do in `#admin-console`?** Review manual verification requests, moderate listings/ratings, inspect rule-based fraud risk alerts, resolve disputes, suspend accounts, and view audit logs.
39. **How is account verification handled without sensitive KYC documents?** Users submit an adult-confirmed (18+) manual review request without uploading government ID numbers or bank credentials.
40. **What happens when an admin suspends an account?** The user is blocked from logging in (`403`) and all active sessions are immediately revoked.
41. **Can admins read private user chat messages arbitrarily?** Private conversations are isolated to participants, with moderation triggered by explicit user reports/disputes.
42. **How are passwords stored?** Using salted cryptographic hashing (`HttpOnly` session cookies, never plain text).
43. **How is password recovery handled without SMS?** Via a one-time recovery code issued during registration.
44. **What security headers are enabled?** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`.
45. **How did you optimize frontend performance in Phase 12?** Removed single-file bundling, added `React.lazy` route splitting and Rollup `manualChunks`, compressed images by 84%, and fixed the landing hero image—cutting `index.html` from `6,390.27 kB` to `1.13 kB` (`324.9 kB` initial transfer).
46. **How fast is the backend test suite?** `58 passed, 25 subtests passed` in `29.08s` with `0` warnings.
47. **Were multi-user browser workflows tested end-to-end?** Yes, Playwright verified Farmer, Buyer, AI Assistant, Admin RBAC, and responsive viewports (`320px`, `390px`, `1366px`) with `0` page errors.
48. **What is needed before deploying to public production?** Persistent storage for SQLite/images (or Postgres + object storage), `VITE_WS_URL` for WebSockets, production `ALLOWED_ORIGINS`, and VAPID keys.
49. **Why is SQLite noted as a scaling limitation?** Multiple backend instances cannot share local SQLite files or in-memory WebSocket state without PostgreSQL and Redis.
50. **What is the overall Go/No-Go verdict?** **GO** for local demo/development, **CONDITIONAL GO** for controlled single-instance pilot with persistent disk, and **NO-GO** for open public payments until escrow, Postgres, and VAPID push are added.
