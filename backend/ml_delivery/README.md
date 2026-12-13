# HackIgnite PS02 | Backend delivery
Historical forecasts for 1–7 January 2025 using Karnataka data through 31 December 2024. No live updates. Extract and run from ml_delivery. Use Python 3.12 and these tested packages.

```sh
python -m pip install joblib==1.5.3 numpy==2.3.5 pandas==2.2.3 scikit-learn==1.8.0 scipy==1.17.0 statsmodels==0.14.6
```

Only unpickle trusted files. The pickle is a nested dictionary, not a single estimator. Example for both models

```python
import pickle, json
import pandas as pd
with open("trained_model.pkl","rb") as f:
    models = pickle.load(f)
crop, market = "Onion", "Davangere"
pair = models[crop][market]
print(pair["ARIMA"].forecast(7))
df = pd.read_csv("historical_prices.csv",parse_dates=["Date"])
d = df[(df.Commodity==crop)&(df.Market==market)].set_index("Date").sort_index().asfreq("D")
import pandas as pd
def features(d):
    p=d.Modal_Price
    x=pd.DataFrame(dict(last=p,prior=p.ffill().shift(),mean7=p.rolling(7,min_periods=1).mean(),mean28=p.rolling(28,min_periods=2).mean(),weekday=d.index.weekday,month=d.index.month))
    if d.Arrival_Quantity.notna().any():
        x['arrivals_q']=d.Arrival_Quantity
        x['mean_arrivals7']=d.Arrival_Quantity.rolling(7,min_periods=1).mean()
    return x

cols = json.load(open("feature_columns.json"))[crop][market]["RandomForest"]
X = pd.concat([features(d).tail(1).assign(horizon=h) for h in range(1,8)])
print(pair["RandomForest"].predict(X[cols]))
```

Crops are Onion and Tomato. Markets are Davangere, Chikkamagalore and Mysore (Bandipalya). ARIMA uses the price series internally. Only the Onion forest uses arrivals. See feature_columns.json for input order. Metrics are a list of records per crop, market and method, including two baselines without serialized weights. N is observed target count. MAE and RMSE are in INR/quintal.

Prepared CSV contains 2023–24 Karnataka daily prices from the supplied HackIgnite_price_only archive (Hugging Face DHIVAKARNAIDUSUNKARI/mandi-india-daily-prices-2001-2026, daily median of reported modal prices, INR/quintal). Onion arrivals from Shelar, Hajare & Mangarule (2025), https://doi.org/10.17632/ds9jmxp9zy.1 CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ . Supplied Karnataka extract of a preprocessed dataset. Filtered by market and date, multiplied tonnes by 10 for quintals, verified price equality. No added imputation of quantities. Upstream estimated values cannot be ruled out. No Tomato quantities for these dates. Mysore replaces Shimoga for this demo only.

## Evaluation
Up to twelve expanding-window seven-day backtests through December 2024 (stopping after at least 20 scored dates per series when available), starting at observed feature dates. Scores exclude missing targets. N counts scored dates. Inspect ML_MODULE/backtest.csv and model_metrics.csv. Naive repeats the last observation. MA7 averages the last seven observations. ARIMA(1,1,0) uses daily calendar gaps. RandomForest uses origin history and forecast horizon. The January comparison is separate and includes only reported targets. Small samples do not establish future performance.
