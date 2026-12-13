import pandas as pd
def features(d):
    p=d.Modal_Price
    x=pd.DataFrame(dict(last=p,prior=p.ffill().shift(),mean7=p.rolling(7,min_periods=1).mean(),mean28=p.rolling(28,min_periods=2).mean(),weekday=d.index.weekday,month=d.index.month))
    if d.Arrival_Quantity.notna().any():
        x['arrivals_q']=d.Arrival_Quantity
        x['mean_arrivals7']=d.Arrival_Quantity.rolling(7,min_periods=1).mean()
    return x
