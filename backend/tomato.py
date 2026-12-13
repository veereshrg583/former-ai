import pandas as pd, numpy as np,joblib,json
from sklearn.ensemble import RandomForestRegressor
from pathlib import Path
d=pd.read_csv('tomato_nov.csv',parse_dates=['Date']).sort_values(['Market','Date'])
assert not d.duplicated(['Market','Date']).any()
assert (d.Arrival_Quantity>=0).all() and (d.Modal_Price>0).all()
names=['Davangere','Mysuru','Chikkamagaluru']
def build(cut):
    a=d[d.Date<=cut].copy()
    g=a.groupby('Market')
    a['mean7']=g.Modal_Price.transform(lambda x:x.rolling(7,min_periods=1).mean())
    a['volume7']=g.Arrival_Quantity.transform(lambda x:x.rolling(7,min_periods=1).mean())
    a['weekday']=a.Date.dt.dayofweek
    a=pd.get_dummies(a,columns=['Original_Market'],dtype=int)
    cols=['Modal_Price','Arrival_Quantity','mean7','volume7','weekday','horizon']+[k for k in a if k.startswith('Original_Market_')]
    pool=pd.concat([a.assign(horizon=h,target=a.Date+pd.Timedelta(days=h)) for h in range(1,8)])
    train=pool.merge(a[['Market','Date','Modal_Price']].rename(columns={'Date':'target','Modal_Price':'actual'}),on=['Market','target'])
    assert train.target.max()<=pd.Timestamp(cut)
    rf=RandomForestRegressor(n_estimators=120,min_samples_leaf=4,random_state=42).fit(train[cols],train.actual)
    test=pool[(pool.Date==pd.Timestamp(cut))&pool.Market.isin(names)].copy()
    test['RandomForest']=rf.predict(test[cols])
    test['Naive']=test.Modal_Price
    test['MA7']=test.mean7
    return rf,test[['Market','target','RandomForest','Naive','MA7']]
print(d[d.Market.isin(names)].groupby('Date').size().loc[lambda x:x==3].tail(10))
_,test=build('2026-11-20')
v=test.merge(d[['Market','Date','Modal_Price']],left_on=['Market','target'],right_on=['Market','Date'])
v.to_csv('tomato_test.csv',index=False)
scores={}
for k in ['Naive','MA7','RandomForest']:
    e=v[k]-v.Modal_Price
    scores[k]=dict(N=len(e),MAE=float(e.abs().mean()),RMSE=float(np.sqrt((e**2).mean())))
print(scores)
Path('tomato_metrics.json').write_text(json.dumps(scores,indent=2))
# Refit for historical demonstration after scoring. No post-origin prices enter features.
rf,forecast=build('2026-11-26')
joblib.dump(rf,'tomato_rf.joblib',compress=3)
forecast['target']=forecast.target.dt.strftime('%Y-%m-%d')
forecast.to_csv('tomato_forecast.csv',index=False)
assert len(forecast)==21
