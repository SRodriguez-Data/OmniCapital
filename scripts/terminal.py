"""Actualiza exclusivamente la caché local de investigación. No usa credenciales de trading."""
import argparse
import datetime as dt
import json
import math
import os
import re
import time
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import requests

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / 'web' / '.terminal'
CACHE.mkdir(exist_ok=True)
KEYS = {'SEC_CONTACTO','SUPABASE_URL','SUPABASE_ANON_KEY','FRED_API_KEY','BCCH_USER','BCCH_PASS'}
for line in (ROOT/'.env').read_text('utf8').splitlines() if (ROOT/'.env').exists() else []:
    key, _, value = line.partition('=')
    if key in KEYS:
        os.environ.setdefault(key, value.strip().strip('"').strip("'"))

def get(url, params=None, headers=None):
    r = requests.get(url, params=params, headers=headers, timeout=(6,25))
    r.raise_for_status()
    return r.json()

def db(table, **params):
    return get(os.environ['SUPABASE_URL'].rstrip('/')+'/rest/v1/'+table,params,
               {'apikey':os.environ['SUPABASE_ANON_KEY']})

def save(name, fn, hours=12):
    path = CACHE/(name+'.json')
    if path.exists() and time.time()-path.stat().st_mtime < hours*3600:
        return json.loads(path.read_text('utf8'))['data']
    try:
        data = fn()
        if name.startswith('macro-cl-') and path.exists() and data and data[0]['freq']=='Diaria':
            old=json.loads(path.read_text('utf8'))['data']
            merged={r['date']:r for r in old+data}
            data=[merged[d] for d in sorted(merged)]
        if not data:
            raise ValueError('vacío')
        temp = path.with_suffix('.tmp')
        temp.write_text(json.dumps(dict(asOf=dt.datetime.now(dt.timezone.utc).isoformat(),data=data),
                                   allow_nan=False,ensure_ascii=False),encoding='utf8')
        temp.replace(path)
        print(name, len(data),flush=True)
        return data
    except Exception as err:
        print(name,'sin actualizar',type(err).__name__,getattr(getattr(err,'response',None),'status_code',''),flush=True)
        if path.exists():
            return json.loads(path.read_text('utf8'))['data']

def catalog():
    fields = ['price','assetProfile','summaryDetail','defaultKeyStatistics','financialData']
    out=[]
    for offset in range(0,5000,250):
        rows=db('fundamentales',select='ticker,actualizado,'+','.join(k+':datos->'+k for k in fields),
                order='ticker',offset=offset,limit=250)
        for row in rows:
            p,a,s,k,f=[row.get(key) or {} for key in fields]
            def num(x):
                return x if isinstance(x,(float,int)) and math.isfinite(x) else None
            if p.get('currency') not in ('USD','CLP'):
                continue
            out.append(dict(symbol=row['ticker'],date=row['actualizado'][:10],name=p.get('longName') or p.get('shortName'),
                sector=a.get('sector'),industry=a.get('industry'),description=(a.get('longBusinessSummary') or '')[:750],
                currency=p.get('currency'),market=p.get('exchangeName') or p.get('exchange'),kind=p.get('quoteType'),
                cap=num(p.get('marketCap') or s.get('marketCap')),pe=num(s.get('trailingPE')),pb=num(k.get('priceToBook')),
                ev=num(k.get('enterpriseToEbitda')),roe=num(f.get('returnOnEquity')),beta=num(s.get('beta')),
                ret=num(k.get('52WeekChange'))))
        if len(rows)<250:
            break
    return out

TAGS = {
 'sales':'RevenueFromContractWithCustomerExcludingAssessedTax Revenues SalesRevenueNet',
 'gross':'GrossProfit','ebit':'OperatingIncomeLoss','income':'NetIncomeLoss ProfitLoss',
 'tax':'IncomeTaxExpenseBenefit','pretax':'IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest',
 'assets':'Assets','current':'AssetsCurrent','cash':'CashAndCashEquivalentsAtCarryingValue',
 'liabilities':'Liabilities','payable':'LiabilitiesCurrent','equity':'StockholdersEquity StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest',
 'short':'LongTermDebtCurrent','long':'LongTermDebtNoncurrent','paper':'CommercialPaper',
 'cfo':'NetCashProvidedByUsedInOperatingActivities','cfi':'NetCashProvidedByUsedInInvestingActivities',
 'cff':'NetCashProvidedByUsedInFinancingActivities','capex':'PaymentsToAcquirePropertyPlantAndEquipment',
 'da':'DepreciationDepletionAndAmortization DepreciationAndAmortization','shares':'CommonStockSharesOutstanding'
}
def annual(facts):
    years={}
    for key,names in TAGS.items():
        for priority,name in enumerate(names.split()):
            unit='shares' if key=='shares' else 'USD'
            for x in facts.get(name,{}).get('units',{}).get(unit,[]):
                if x.get('form') not in ('10-K','10-K/A') or x.get('fp')!='FY':
                    continue
                end=x['end']
                if 'start' in x and not 345 <= (dt.date.fromisoformat(end)-dt.date.fromisoformat(x['start'])).days <= 380:
                    continue
                row=years.setdefault(end,{})
                candidate=(x['filed'],-priority,x['val']/1e6)
                if key not in row or candidate[:2]>row[key][:2]:
                    row[key]=candidate
    return [dict(end=end,filed=max(v[0] for v in row.values()),**{k:v[2] for k,v in row.items()})
            for end,row in sorted(years.items()) if 'assets' in row and ('income' in row or 'sales' in row)][-8:]

def sec(symbols):
    contact=os.getenv('SEC_CONTACTO')
    if not contact:
        print('SEC requiere contacto configurado')
        return
    def read(url):
        time.sleep(.5)
        return get(url,headers={'User-Agent':'OmniCapital Research '+contact})
    mapping=save('ciks',lambda:{r['ticker']:r['cik_str'] for r in read('https://www.sec.gov/files/company_tickers.json').values()},168)
    for t in symbols:
        cik=(mapping or {}).get(t.replace('.','-'))
        if cik and t not in ('VOO','QQQ','ACWI'):
            def profile():
                row=read(f'https://data.sec.gov/submissions/CIK{cik:010}.json')
                sic=int(row.get('sic') or 0)
                return dict(symbol=t,name=row['name'],industry=row.get('sicDescription'),
                    sector='Financial Services' if 6000<=sic<6800 else None,
                    market=', '.join(dict.fromkeys(row.get('exchanges') or [])),currency='USD',kind='EQUITY',date=str(dt.date.today()))
            save('issuer-'+t,profile,168)
            save('sec-'+t,lambda:annual(read(f'https://data.sec.gov/api/xbrl/companyfacts/CIK{cik:010}.json')['facts']['us-gaap']),24)

def price(t):
    def fetch():
        data=db('precios_historicos',select='date,close',ticker='eq.'+t,order='date.desc',limit=800)
        if not data:
            return
        points={r['date'][:10]:r['close'] for r in data if r['close'] and r['close']>0}
        meta=db('series_meta',select='dividendos_revisados',ticker='eq.'+t)
        div=db('dividendos',select='fecha,monto',ticker='eq.'+t,fecha='gte.'+min(points))
        return dict(prices=sorted(points.items()),dividends=div,checked=meta[0]['dividendos_revisados'] if meta else None)
    save('px-'+t,fetch,6)

def treasury():
    import csv,io
    year=dt.date.today().year
    base='https://home.treasury.gov/resource-center/data-chart-center/interest-rates/'
    res=requests.get(base+f'daily-treasury-rates.csv/{year}/all',params={'type':'daily_treasury_yield_curve','field_tdr_date_value':year,'page':'_all','_format':'csv'},timeout=20)
    res.raise_for_status()
    return [dict(name='UST '+tenor,source='US Treasury',date=dt.datetime.strptime(r['Date'],'%m/%d/%Y').date().isoformat(),
                 value=float(r[tenor]),unit='%',freq='Diaria') for r in csv.DictReader(io.StringIO(res.content.decode('utf-8-sig')))
            for tenor in ['1 Mo','3 Mo','6 Mo','1 Yr','2 Yr','5 Yr','10 Yr','20 Yr','30 Yr'] if r.get(tenor) not in ('N/A','',None)]

def macro():
    from terminal_chile import refresh
    refresh(save)
    save('macro-ust',treasury)
    if os.getenv('BCCH_USER') and os.getenv('BCCH_PASS'):
        for name,code,unit,freq in [('TPM','F022.TPM.TIN.D001.NO.Z.D','%','Diaria'),('USDCLP','F073.TCO.PRE.Z.D','CLP/USD','Diaria'),('IMACEC','F032.IMC.IND.Z.Z.EP18.Z.Z.0.M','Índice','Mensual')]:
            def bde():
                rows=get('https://si3.bcentral.cl/SieteRestWS/SieteRestWS.ashx',dict(user=os.environ['BCCH_USER'],**{'pass':os.environ['BCCH_PASS']},firstdate='2015-01-01',lastdate=str(dt.date.today()),timeseries=code,function='GetSeries'))['Series']['Obs']
                return [dict(name=name+' BCCh',source='BCCh · '+code,date=dt.datetime.strptime(r['indexDateString'],'%d-%m-%Y').date().isoformat(),unit=unit,value=float(r['value']),freq=freq) for r in rows if r['statusCode']=='OK']
            save('macro-bcch-'+name,bde)
    for key,code,unit in [('PIB','NY.GDP.MKTP.CD','USD'),('IPC','FP.CPI.TOTL.ZG','% anual'),('Desempleo','SL.UEM.TOTL.ZS','%')]:
        def wb():
            rows=get('https://api.worldbank.org/v2/country/CHL;USA;BRA;PER;MEX/indicator/'+code,dict(format='json',per_page=1000,date='1990:2030'))[1]
            return [dict(name=key+' '+r['countryiso3code'],source='Banco Mundial · '+code,date=r['date']+'-12-31',
                        value=r['value'],unit=unit,freq='Anual') for r in rows if r['value'] is not None]
        save('macro-'+code,wb,48)
    if os.getenv('FRED_API_KEY'):
        for term in ['DGS1','DGS2','DGS5','DGS10','DGS30']:
            def fred():
                result=get('https://api.stlouisfed.org/fred/series/observations',dict(series_id=term,api_key=os.environ['FRED_API_KEY'],file_type='json',sort_order='desc',limit=500))
                return [dict(name=term,source='FRED',date=x['date'],value=float(x['value']),unit='%',freq='Diaria') for x in result['observations'] if x['value']!='.']
            save('macro-'+term,fred)

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('symbols',nargs='*',default=['AAPL','MSFT','GOOGL','NVDA','JPM','TSLA','JNJ','KHC','VRSN','TJX','APA','MELI','VOO','ACWI','QQQ','BSANTANDER.SN','CFMITNIPSA.SN','CHILE.SN','SQM-B.SN'])
    args.add_argument('--universe',action='store_true')
    args.add_argument('--macro',action='store_true')
    opt=args.parse_args()
    if len(opt.symbols)>40 or any(not re.fullmatch(r'[A-Z0-9][A-Z0-9.-]{0,18}',t) for t in opt.symbols):
        args.error('Máximo 40 símbolos en mayúsculas')
    with ThreadPoolExecutor(4) as pool:
        jobs=[pool.submit(save,'catalog',catalog),pool.submit(sec,opt.symbols)]
        if opt.macro:
            jobs.append(pool.submit(macro))
        universe=[r['symbol'] for r in (jobs[0].result() or [])] if opt.universe else []
        jobs.extend(pool.submit(price,t) for t in dict.fromkeys(opt.symbols+universe) if re.fullmatch(r'[A-Z0-9][A-Z0-9.-]{0,18}',t))
        for job in jobs:
            job.result()
