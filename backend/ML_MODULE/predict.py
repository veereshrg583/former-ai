from pathlib import Path
import json
def predict_price(commodity="Tomato",market=None,days=7,model="ARIMA"):
    markets=json.loads((Path(__file__).parent/'markets.json').read_text())
    if market is None:market=next(iter(markets))
    if commodity not in ('Tomato','Onion') or market not in markets:raise ValueError(list(markets))
    if type(days)!=int or not 1<=days<=7:raise ValueError('Choose 1 to 7 days')
    path=Path(__file__).parent/'models'/f'{commodity}_{markets[market]}.json'
    if not path.exists():raise ValueError('No trained forecast for this pair')
    data=json.loads(path.read_text())
    if model not in data['prices']:raise ValueError('Unknown model')
    return dict(commodity=commodity,market=market,model=model,as_of=data['as_of'],
        dates=data['dates'][:days],predicted_prices=data['prices'][model][:days],unit='INR/quintal',
        interval95=data['interval95'][:days] if model=='ARIMA' else None)
