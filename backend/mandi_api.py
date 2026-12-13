from api import app
import os,time,re,threading
from datetime import datetime,timezone,timedelta
from fastapi import HTTPException
import httpx

URL="https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"
DEFAULT_HEADERS={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AgriPulse/1.0","Accept":"application/json"}
IST=timezone(timedelta(hours=5,minutes=30))
cache={}
lock=threading.Lock()
def norm(s):
    return re.sub('[^a-z0-9]','',str(s).lower()).removesuffix('apmc')
aliases={'davangere':'Davangere','davanagere':'Davangere','chikkamagalore':'Chikkamagalore',
         'chikkamagaluru':'Chikkamagalore','chikmagalur':'Chikkamagalore',
         'mysorebandipalya':'Mysore (Bandipalya)','mysurubandipalya':'Mysore (Bandipalya)'}
class FeedError(Exception):
    pass

def reason(exc):
    if isinstance(exc, FeedError): return str(exc)
    if isinstance(exc, httpx.HTTPStatusError):
        code=exc.response.status_code
        msg={401:'Authentication failed',403:'Access denied by provider or gateway',429:'Rate limit or quota reached',400:'Request parameters rejected',404:'Resource not found',407:'Proxy authentication required'}.get(code)
        return f"HTTP {code}: "+(msg or ('Upstream service error' if code>=500 else 'Unexpected upstream status'))
    if isinstance(exc,httpx.TimeoutException): return 'Timeout while contacting api.data.gov.in'
    if isinstance(exc,httpx.ConnectError):
        return 'TLS certificate verification failed' if 'CERTIFICATE_VERIFY_FAILED' in str(exc) else 'Connection failed: check network and DNS'
    if isinstance(exc,httpx.HTTPError):return 'Network error: '+type(exc).__name__
    return 'Unexpected response format or pagination metadata'

def load(crop,key):
    rows=[]
    offset=0
    for _ in range(20):
        r=None
        for attempt in range(3):
            try:
                r=httpx.get(URL,params={'api-key':key,'format':'json','filters[state]':'Karnataka',
                  'filters[commodity]':crop,'limit':50,'offset':offset},headers=DEFAULT_HEADERS,timeout=60.0)
                if r.status_code in (429,500,502,503,504) and attempt<2:
                    time.sleep(0.8*(2**attempt))
                    continue
                r.raise_for_status()
                break
            except (httpx.TimeoutException,httpx.ConnectError) as exc:
                if attempt<2:
                    time.sleep(0.8*(2**attempt))
                    continue
                raise exc from None
        if r is None:
            raise FeedError('No response received from api.data.gov.in')
        try: data=r.json()
        except ValueError: raise FeedError('Received non-JSON response from upstream') from None
        if not isinstance(data,dict):raise FeedError('Unexpected JSON format')
        page=data.get('records')
        if not isinstance(page,list) or data.get('error') or str(data.get('status','')).lower() in ('error','failed','failure'):
            message=str([data.get(k) for k in ('message','error','status','error_description')]).lower()
            if 'quota' in message or 'rate limit' in message:raise FeedError('Provider reports quota or rate limit')
            if 'key' in message or 'unauthorized' in message:raise FeedError('Provider reports an authentication or API key issue')
            raise FeedError('No valid records array in provider response')

        for rec in page:
            v={norm(k):str(x).strip() for k,x in rec.items()}
            if v.get('state','').lower()!='karnataka' or v.get('commodity','').lower()!=crop.lower():continue
            for fmt in ('%d/%m/%Y','%Y-%m-%d','%d-%m-%Y'):
                try:
                    day=datetime.strptime(v.get('arrivaldate',''),fmt).date()
                    break
                except ValueError:pass
            else:continue
            try:price=float(v['modalprice'].replace(',',''))
            except (ValueError,KeyError):continue
            if not 0<price<float('inf') or day>datetime.now(IST).date() or not v.get('market'):continue
            rows.append(dict(market=v['market'],matched_market=aliases.get(norm(v['market'])),
                variety=v.get('variety'),grade=v.get('grade'),report_date=day.isoformat(),modal_price=price))
        offset+=len(page)
        if not page or offset>=int(str(data.get('total') or offset).replace(',','')):break
    else:raise FeedError('Too many results; check provider filters')
    if offset and not rows:raise FeedError('Records received but none matched crop, state, date and price checks')
    return rows

@app.get('/market-prices')
def market_prices(commodity:str='Tomato'):
    crop=commodity.strip().title()
    if crop not in ('Tomato','Onion'):raise HTTPException(422,'Choose Tomato or Onion')
    key=os.getenv('DATA_GOV_API_KEY','').strip()
    if not key:raise HTTPException(503,'Set DATA_GOV_API_KEY in the server terminal')
    fallback=False
    with lock:
        item=cache.get(crop)
        if not item or time.monotonic()-item[0]>=900:
            try:
                rows=load(crop,key)
                item=cache[crop]=(time.monotonic(),datetime.now(IST).isoformat(timespec='seconds'),rows)
            except (FeedError,httpx.HTTPError,ValueError,KeyError,TypeError,AttributeError) as exc:
                if not item or time.monotonic()-item[0]>86400:
                    raise HTTPException(502,reason(exc)) from None
                fallback=True
    today=datetime.now(IST).date().isoformat()
    latest={}
    for row in item[2]:
        k=(row['market'],row['variety'],row['grade'])
        if k not in latest or latest[k]['report_date']<row['report_date']:latest[k]=row
    return dict(source='AGMARKNET via data.gov.in',commodity=crop,unit='INR/quintal',
        fetched_at=item[1],fallback=fallback,records=[dict(r,reported_today=r['report_date']==today) for r in latest.values()])

if __name__=='__main__':
    from getpass import getpass
    import uvicorn
    key=getpass('Paste data.gov.in key (hidden), then press Enter: ').strip()
    if not key or any(c.isspace() for c in key) or '://' in key:
        raise SystemExit('Enter only your API key, without spaces or URL.')
    os.environ['DATA_GOV_API_KEY']=key
    try:
        records=market_prices('Tomato')['records']
        print('RESULT:',len(records),'Karnataka Tomato records')
    except HTTPException as exc:
        print('RESULT:',exc.detail)
    uvicorn.run(app,host='127.0.0.1',port=8000)

