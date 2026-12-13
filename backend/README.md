# PS02 | Historical demo · 1–7 January 2025
Extract separately from earlier versions. From this directory run python demo.py to verify all six series. The API reads saved forecast JSON with standard Python. No package installation needed for inference.

    from ML_MODULE.predict import predict_price
    print(predict_price("Onion","Davangere",7,model="RandomForest"))

Markets are Davangere, Chikkamagalore and Mysore (Bandipalya). Use exact strings. ARIMA is the default. RandomForest uses arrival features only for Onion. Other options are MA7 and Naive. Approximate 95% intervals are only provided for ARIMA. Do not present these as live forecasts. Do not use null quantities as zero. No demand or storage estimates are included.

## Data
Prepared CSV contains 2023–24 Karnataka daily prices from the supplied HackIgnite_price_only archive (Hugging Face DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026, daily median of reported modal prices, INR/quintal). Onion arrivals from Shelar, Hajare & Mangarule (2025), https://doi.org/10.17632/ds9jmxp9zy.1 CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ . Supplied Karnataka extract of a preprocessed dataset. Filtered by market and date, multiplied tonnes by 10 for quintals, verified price equality. No added imputation of quantities. Upstream estimated values cannot be ruled out. No Tomato quantities for these dates. Mysore replaces Shimoga for this demo only.

## Evaluation
Up to twelve expanding-window seven-day backtests through December 2024 (stopping after at least 20 scored dates per series when available), starting at observed feature dates. Scores exclude missing targets. N counts scored dates. Inspect ML_MODULE/backtest.csv and model_metrics.csv. Naive repeats the last observation. MA7 averages the last seven observations. ARIMA(1,1,0) uses daily calendar gaps. RandomForest uses origin history and forecast horizon. The January comparison is separate and includes only reported targets. Small samples do not establish future performance.
For retraining from the included CSV use Python 3.12, python -m pip install -r requirements.txt and python -c "from ML_MODULE.train import run; print(run())". Rebuild the January comparison separately if training changes.
