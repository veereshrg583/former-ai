from fastapi.testclient import TestClient
from api import app,markets
c=TestClient(app)
for m in markets:
 for crop in ['Onion','Tomato']:
    for model in ['Naive','ARIMA','RandomForest','MA7']:
        f=c.get('/predict',params=dict(market=m,commodity=crop,model=model)).json()
        assert len(f['predicted_prices'])==7 and f['dates'][0]=='2025-01-01'
assert c.get('/predict?days=8').status_code==422
assert c.get('/predict?market=unknown').status_code==422
assert len(c.get('/metrics').json())==24
assert len(c.get('/tomato-pilot').json()['rows'])==21
assert len(c.get('/health').json()['markets'])==3
s=dict(commodity='Onion',quantity=100,inputs={m:dict(arrivals=1000,demand=1000,free_storage=100,transport=50,arrival_change_pct=30) for m in markets})
r=c.post('/scenario',json=s).json()
assert r['baseline'][0]['excess_q']==0 and r['scenario'][0]['excess_q']==200
print('PASS')
