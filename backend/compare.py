import pandas as pd
from ML_MODULE.predict import predict_price
from pathlib import Path
actual=pd.read_csv('actual_week.csv')
r=[]
for market in ['Chikkamagalore','Davangere','Mysore (Bandipalya)']:
 for crop in ['Tomato','Onion']:
    for model in ['Naive','MA7','ARIMA','RandomForest']:
        x=predict_price(crop,market,7,model)
        for dt,v in zip(x['dates'],x['predicted_prices']):
            r.append(dict(Market=market,Commodity=crop,Date=dt,model=model,prediction=v))
b=pd.DataFrame(r).merge(actual,how='left',validate='m:1')
b.to_csv('January_comparison.csv',index=False)
print((b.prediction-b.Modal_Price).abs().groupby(b.model).agg(['count','mean']))
