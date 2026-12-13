from pathlib import Path
import json,joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from statsmodels.tsa.arima.model import ARIMA
from .preprocessing import clean,ROOT
from .feature_engineering import features
from .evaluate import score

def fit(d,save=None):
    p=d.Modal_Price
    ar=ARIMA(p,order=(1,1,0)).fit()
    fc=ar.get_forecast(7)
    x=features(d)
    y=pd.concat([p.shift(-i) for i in range(1,8)],axis=1)
    # One row per origin and horizon. Missing target dates never enter training.
    blocks=[]
    for h in range(7):
        blocks.append(x.assign(horizon=h+1,target=y.iloc[:,h]).dropna())
    xy=pd.concat(blocks)
    if len(xy)<30 or x.dropna().empty:
        raise ValueError('Sparse series. Supply more consecutive daily records.')
    rf=RandomForestRegressor(n_estimators=40,min_samples_leaf=3,random_state=42,n_jobs=1)
    rf.fit(xy.drop(columns='target'),xy.target)
    z=pd.concat([x.dropna().tail(1).assign(horizon=h) for h in range(1,8)])
    preds={'Naive':[p.dropna().iloc[-1]]*7,'MA7':[p.dropna().tail(7).mean()]*7,
        'ARIMA':fc.predicted_mean.tolist(),'RandomForest':rf.predict(z).tolist()}
    if not np.isfinite(list(preds.values())).all():raise ValueError('Unstable forecast')
    if save:
        if not ar.mle_retvals.get("converged",True): print("Warning: ARIMA convergence", save)
        ar.save(ROOT/'models/arima'/f'{save}.pkl')
        joblib.dump(rf,ROOT/'models/random_forest'/f'{save}.joblib',compress=3)
        data=dict(as_of=str(d.index[-1].date()),dates=fc.predicted_mean.index.strftime('%Y-%m-%d').tolist(),
                  prices=preds,interval95=fc.conf_int().to_numpy().tolist())
        (ROOT/'models'/f'{save}.json').write_text(json.dumps(data,allow_nan=False))
    return preds

def run():
    import re,shutil,tempfile
    for sub in ['datasets/processed','models/random_forest','models/arima']:
        (ROOT/sub).mkdir(parents=True,exist_ok=True)
    a=clean()
    counts=a.groupby(['Market','Commodity']).size().unstack(fill_value=0).reindex(columns=['Tomato','Onion'],fill_value=0)
    counts.to_csv(ROOT/'coverage.csv')
    metrics=[]; results=[]; manifest={}
    for market,n in counts.min(axis=1).sort_values(ascending=False).items():
        if n<90 or len(manifest)==3:break
        stem=re.sub('[^A-Za-z0-9]+','_',market)+str(len(manifest))
        batch=[]; scores=[]
        try:
            for crop in ['Tomato','Onion']:
                print(crop,market,flush=True)
                d=a[(a.Market==market)&(a.Commodity==crop)].set_index('Date').sort_index().asfreq('D')
                rows=[]; end=d.index.max()
                for _ in range(12):
                    tr=d.loc[:end-pd.Timedelta(days=7)].dropna(subset=['Modal_Price'])
                    if len(rows)>=80:break
                    if len(tr)<55:break
                    origin=tr.index.max()
                    target=d.loc[origin:].iloc[1:8].Modal_Price.dropna()
                    end=origin
                    if target.empty:continue
                    preds=fit(tr.asfreq('D'))
                    for date,value in target.items():
                        h=(date-origin).days
                        for model,v in preds.items():
                            rows.append(dict(commodity=crop,market=market,model=model,origin=origin,date=date,horizon=h,actual=value,predicted=v[h-1]))
                if len(rows)<20:raise ValueError('Too few held-out dates')
                for model,g in pd.DataFrame(rows).groupby('model'):
                    scores.append(dict(commodity=crop,market=market,model=model,**score(g)))
                batch.extend(rows)
                fit(d,crop+'_'+stem)
        except (ValueError,RuntimeError,np.linalg.LinAlgError) as e:
            print('Skipped',market,e);continue
        metrics.extend(scores);results.extend(batch);manifest[market]=stem
    if len(manifest)<3:raise ValueError('Insufficient eligible common markets. Inspect coverage.csv.')
    (ROOT/'markets.json').write_text(json.dumps(manifest))
    pd.DataFrame(results).to_csv(ROOT/'backtest.csv',index=False)
    t=pd.DataFrame(metrics)
    t.to_csv(ROOT/'model_metrics.csv',index=False)
    return t
