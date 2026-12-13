from ML_MODULE.predict import predict_price
for market in ['Chikkamagalore','Davangere','Mysore (Bandipalya)']:
    for crop in ['Tomato','Onion']:
        for model in ['Naive','MA7','ARIMA','RandomForest']:
            x=predict_price(crop,market,7,model)
            assert x['dates']==[f'2025-01-0{i}' for i in range(1,8)]
            assert all(p>0 for p in x['predicted_prices'])
            print(crop,market,model,[round(p,2) for p in x['predicted_prices']])
