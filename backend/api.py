import csv,json,os
from pathlib import Path
from fastapi import FastAPI,HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel,Field
from ML_MODULE.predict import predict_price
P=Path(__file__).parent
markets=list(json.loads((P/'ML_MODULE/markets.json').read_text()))
app=FastAPI(title='PS02 historical forecasts')
allowed_origins=[o.strip() for o in os.getenv('ALLOWED_ORIGINS','http://localhost:5173,http://127.0.0.1:5173').split(',') if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=['GET','POST','OPTIONS'],
    allow_headers=['*'],
)
@app.get('/health')
def health():
    return dict(status='ok',historical=True,markets=markets)
@app.get('/predict')
def predict(commodity:str='Onion',market:str='Davangere',days:int=7,model:str='ARIMA'):
    try:
        return dict(**predict_price(commodity,market,days,model),historical=True,uses_arrivals=commodity=='Onion' and model=='RandomForest')
    except ValueError as e:raise HTTPException(422,str(e))
@app.get('/tomato-pilot')
def pilot():
    with (P/'tomato_forecast.csv').open() as f:rows=list(csv.DictReader(f))
    for r in rows:
        for k in ['Naive','RandomForest','MA7']:r[k]=float(r[k])
    return dict(historical=True,as_of='2026-11-26',unit='INR/quintal',uses_arrivals='RandomForest only',metrics=json.loads((P/'tomato_metrics.json').read_text()),rows=rows)
@app.get('/metrics')
def metrics():
    return json.loads((P/'ml_delivery/model_metrics.json').read_text())
class Inputs(BaseModel):
    arrivals:float=Field(ge=0,le=1e9)
    demand:float=Field(ge=0,le=1e9)
    free_storage:float=Field(ge=0,le=1e9)
    transport:float=Field(ge=0,le=1e7)
    arrival_change_pct:float=Field(default=0,ge=-100,le=1000)
    demand_change_pct:float=Field(default=0,ge=-100,le=1000)
class Case(BaseModel):
    commodity:str
    day:int=Field(default=1,ge=1,le=7)
    quantity:float=Field(gt=0,le=1e8)
    model:str='ARIMA'
    inputs:dict[str,Inputs]
@app.post('/scenario')
def scenario(s:Case):
    if set(s.inputs)!=set(markets):raise HTTPException(422,'Provide all three markets from /health')
    result={}
    for changed in [False,True]:
        rows=[]
        for m,x in s.inputs.items():
            f=predict(s.commodity,m,s.day,s.model)
            supply=x.arrivals*(1+changed*x.arrival_change_pct/100)
            demand=x.demand*(1+changed*x.demand_change_pct/100)
            excess=max(0,supply-demand-x.free_storage)
            deficit=max(0,demand-supply)
            price=f['predicted_prices'][-1]
            rows.append(dict(market=m,date=f['dates'][-1],price=price,excess_q=excess,shortage_q=deficit,
                status='excess' if excess else 'shortage' if deficit else 'within capacity',
                net_revenue=round((price-x.transport)*s.quantity,2)))
        result['scenario' if changed else 'baseline']=sorted(rows,key=lambda r:-r['net_revenue'])
    return dict(historical=True,assumptions='User inputs in quintals and INR/q. Full sale at fixed forecast price. Shocks affect balance only. No existing stock.',**result)
