"""Sincroniza solamente los informes públicos normalizados y las series económicas."""
import argparse
import json
import os
import re
from datetime import datetime
import requests

from terminal import CACHE, ROOT, sec, macro, save, catalog

SYMBOLS = 'AAPL MSFT GOOGL NVDA JPM TSLA JNJ KHC VRSN TJX APA MELI'.split()
MACRO = {'cl-PRE_TCO','cl-LIBRA_COBRE','cl-TPM','cl-UF','cl-IPC','cl-IMC_EP03_YTYPCT',
         'cl-PIB_RE_EP03','cl-TAS_DES_INE','ust','NY.GDP.MKTP.CD','FP.CPI.TOTL.ZG','SL.UEM.TOTL.ZS'}
ALLOWED = {'catalog'} | {'macro-'+k for k in MACRO} | {p+s for s in SYMBOLS for p in ['issuer-','sec-']}

def bundle():
    out = {}
    for key in sorted(ALLOWED):
        path = CACHE / (key+'.json')
        if not path.is_file() or path.is_symlink():
            continue
        payload = json.loads(path.read_text('utf8'))
        if not payload.get('data'):
            continue
        out[key] = {'data':payload['data'],'asOf':payload['asOf']}
    if not {'catalog','sec-AAPL','macro-NY.GDP.MKTP.CD'} <= out.keys():
        raise ValueError('Cobertura insuficiente. Se conserva la copia anterior.')
    return out

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--refresh',action='store_true')
    args=parser.parse_args()
    key=os.environ.get('SUPABASE_SECRET_KEY')
    if not key and (ROOT/'.env').is_file():
        from dotenv import dotenv_values
        key=dotenv_values(ROOT/'.env')['SUPABASE_SECRET_KEY']
    if not key:
        raise RuntimeError('Falta acceso del servidor')
    headers={'apikey':key}
    if key.startswith('ey'):
        headers['Authorization']='Bearer '+key
    base=os.environ['SUPABASE_URL'].rstrip('/')+'/storage/v1/object/'
    obj='terminal-research/current.json'
    if args.refresh:
        if not os.getenv('GITHUB_ACTIONS'):
            raise RuntimeError('Actualización remota reservada para el trabajo programado')
        old=requests.get(base+'authenticated/'+obj,headers=headers,timeout=30)
        old.raise_for_status()
        for name,value in old.json().items():
            if name in ALLOWED:
                path=CACHE/(name+'.json')
                path.write_text(json.dumps(value),encoding='utf8')
                stamp=datetime.fromisoformat(value['asOf']).timestamp()
                os.utime(path,(stamp,stamp))
        os.environ.setdefault('SUPABASE_ANON_KEY',key)
        save('catalog',catalog)
        sec(SYMBOLS)
        macro()
    data=bundle()
    encoded=json.dumps(data,separators=(',',':'),allow_nan=False,ensure_ascii=False).encode()
    if key.encode() in encoded or b'@' in encoded or re.search(rb'"(?:user_id|account_id|balance|email|password|secret)"\s*:',encoded):
        raise ValueError('Contenido ajeno a la investigación')
    response=requests.post(base+obj,headers={**headers,'Content-Type':'application/json','x-upsert':'true','cache-control':'120'},data=encoded,timeout=40)
    response.raise_for_status()
    print('Instantáneas actualizadas:',len(data))

if __name__=='__main__':
    main()
