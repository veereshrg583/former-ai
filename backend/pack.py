import json,pickle,joblib,shutil,zipfile
from pathlib import Path
import pandas as pd,numpy as np
from ML_MODULE.feature_engineering import features
p=Path('ML_MODULE');o=Path('ml_delivery');o.mkdir(exist_ok=True)
shutil.copy(p/'datasets/processed/clean.csv',o/'historical_prices.csv')
pd.read_csv(p/'model_metrics.csv').to_json(o/'model_metrics.json',orient='records',indent=2,double_precision=12)
models={};cols={};refs={}
for c in ['Onion','Tomato']:
 models[c]={};cols[c]={}
 for m,k in json.loads((p/'markets.json').read_text()).items():
  f=c+'_'+k
  ar=pickle.loads((p/'models/arima'/f'{f}.pkl').read_bytes())
  rf=joblib.load(p/'models/random_forest'/f'{f}.joblib')
  refs[c,m]=json.loads((p/'models'/f'{f}.json').read_text())['prices']
  models[c][m]={'ARIMA':ar,'RandomForest':rf}
  cols[c][m]={'ARIMA':['Modal_Price'],'RandomForest':list(rf.feature_names_in_)}
(o/'feature_columns.json').write_text(json.dumps(cols,indent=2))
(o/'trained_model.pkl').write_bytes(pickle.dumps(models,protocol=5))
(o/'README.md').write_text('''# HackIgnite PS02 | Backend delivery
Historical forecasts for 1–7 January 2025 using Karnataka data through 31 December 2024. No live updates. Extract and run from ml_delivery. Use Python 3.12 and these tested packages.

```sh
python -m pip install '''+' '.join(Path('requirements.txt').read_text().split())+'''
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
'''+Path('ML_MODULE/feature_engineering.py').read_text()+'''
cols = json.load(open("feature_columns.json"))[crop][market]["RandomForest"]
X = pd.concat([features(d).tail(1).assign(horizon=h) for h in range(1,8)])
print(pair["RandomForest"].predict(X[cols]))
```

Crops are Onion and Tomato. Markets are Davangere, Chikkamagalore and Mysore (Bandipalya). ARIMA uses the price series internally. Only the Onion forest uses arrivals. See feature_columns.json for input order. Metrics are a list of records per crop, market and method, including two baselines without serialized weights. N is observed target count. MAE and RMSE are in INR/quintal.
'''+Path('README.md').read_text().split('## Data')[1].split('For retraining')[0])
with zipfile.ZipFile('ml_delivery.zip','w',zipfile.ZIP_DEFLATED) as z:
 for path in o.iterdir():z.write(path,'ml_delivery/'+path.name)
with zipfile.ZipFile('ml_delivery.zip') as z:
 assert len(z.namelist())==5 and not z.testzip()
 b=pickle.loads(z.read('ml_delivery/trained_model.pkl'))
df=pd.read_csv(o/'historical_prices.csv',parse_dates=['Date'])
for (c,m),r in refs.items():
 d=df[(df.Commodity==c)&(df.Market==m)].set_index('Date').sort_index().asfreq('D')
 x=pd.concat([features(d).tail(1).assign(horizon=h) for h in range(1,8)])
 np.testing.assert_allclose(b[c][m]['ARIMA'].forecast(7),r['ARIMA'])
 np.testing.assert_allclose(b[c][m]['RandomForest'].predict(x[cols[c][m]['RandomForest']]),r['RandomForest'])
print('PASS',len(df),len(json.loads((o/'model_metrics.json').read_text())))
