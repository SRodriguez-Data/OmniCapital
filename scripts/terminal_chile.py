"""Tablas públicas de Indicadores Diarios del Banco Central de Chile."""
import calendar
import datetime as dt
import re
import time
from urllib.parse import urljoin, urlparse

import requests
from bs4 import BeautifulSoup

URL = 'https://si3.bcentral.cl/Indicadoressiete/secure/Indicadoresdiarios.aspx'
SERIES = {
    'PRE_TCO': ('Dólar observado', 'CLP/USD', 'Diaria', 'Dólar observado'),
    'LIBRA_COBRE': ('Cobre', 'USD/lb', 'Diaria', 'Precio del Cobre'),
    'TPM': ('TPM', '% anual', 'Diaria', 'política monetaria'),
    'UF': ('UF', 'CLP/UF', 'Diaria', 'fomento'),
    'IPC': ('IPC mensual', '% mensual', 'Mensual', 'IPC General'),
    'IMC_EP03_YTYPCT': ('IMACEC interanual', '% interanual', 'Mensual', 'Imacec'),
    'PIB_RE_EP03': ('PIB real Chile', 'Miles de millones CLP · ref. 2018', 'Trimestral', 'PIB volumen'),
    'TAS_DES_INE': ('Desempleo Chile · INE', '%', 'Mensual', 'desocupación nacional'),
}


def parse_table(code, page, today):
    name, unit, frequency, check = SERIES[code]
    content = ' '.join(page.stripped_strings)
    if check.casefold() not in content.casefold():
        raise ValueError('Cambió el encabezado de la serie')
    table = page.select('#gr tr')
    if not table:
        raise ValueError('Tabla ausente')
    header = table[0].get_text(' ', strip=True)
    daily = frequency == 'Diaria'
    quarterly = frequency == 'Trimestral'
    if not header.startswith('Día' if daily else 'Año') or ('Enero' not in header and not quarterly):
        raise ValueError('Cabecera no reconocida')
    year = re.search(r'Año\s+(\d{4})\s+Día', content) if daily else None
    if daily and not year:
        raise ValueError('Año ausente')
    result = {}
    for row in table[1:]:
        cells = [x.get_text(strip=True) for x in row.select('td')]
        if not cells or not cells[0].isdigit():
            continue
        if len(cells) != (5 if quarterly else 13):
            raise ValueError('Columnas incompletas')
        y = int(year[1]) if daily else int(cells[0])
        for i, text in enumerate(cells[1:], 1):
            if not re.fullmatch(r'-?\d+(?:\.\d{3})*(?:,\d+)?', text):
                continue
            month = 3*i if quarterly else i
            day = int(cells[0]) if daily else calendar.monthrange(y, month)[1]
            date = dt.date(y, month, day)
            if date > today:
                continue
            result[date] = float(text.replace('.', '').replace(',', '.'))
    return [dict(name=name, value=result[d], source='BCCh · '+code, date=str(d), unit=unit, freq=frequency)
            for d in sorted(result)]


def fetch(url):
    if urlparse(url).hostname != 'si3.bcentral.cl' or not url.startswith('https://'):
        raise ValueError('Enlace fuera del proveedor')
    time.sleep(1)
    response = requests.get(url, timeout=(6, 18), allow_redirects=False)
    response.raise_for_status()
    return BeautifulSoup(response.content.decode('utf8'), 'html.parser')


def refresh(save):
    index = None
    def read(code):
        nonlocal index
        if index is None:
            index = fetch(URL)
        link = index.find('a', href=re.compile(r'^Serie\.aspx\?gcode='+re.escape(code)+r'(&|$)'))
        if not link:
            raise ValueError('Serie no disponible')
        rows = parse_table(code, fetch(urljoin(URL, link['href'])), dt.date.today())
        # En diciembre la serie de UF puede abrir directamente en enero del próximo año.
        if code == 'UF' and not rows:
            stamp = index.select_one('#txtDate')['value'].lower().split()
            month = 'ene feb mar abr may jun jul ago sep oct nov dic'.split().index(stamp[1])+1
            day = dt.date(int(stamp[2]), month, int(stamp[0]))
            if day <= dt.date.today() and 'fomento' in index.select_one('#lblSerie1_1').get_text().lower():
                text = index.select_one('#lblValor1_1').get_text(strip=True)
                rows = [dict(name='UF', value=float(text.replace('.', '').replace(',', '.')), source='BCCh · UF', date=str(day), unit='CLP/UF', freq='Diaria')]
        return rows
    for code in SERIES:
        save('macro-cl-'+code, lambda: read(code), 12)
