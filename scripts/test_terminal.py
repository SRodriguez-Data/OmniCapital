"""Casos sintéticos de proveedores de investigación. Sin red ni escritura remota."""
import datetime as dt
import unittest
from bs4 import BeautifulSoup
from terminal import annual
from terminal_chile import parse_table


class TerminalSources(unittest.TestCase):
    def test_only_annual_and_latest_filing(self):
        common = dict(form='10-K', fp='FY', end='2025-12-31', filed='2026-01-31', val=5000000)
        facts = {'Assets': {'units': {'USD': [common]}},
                 'NetIncomeLoss': {'units': {'USD': [
                     dict(common, start='2025-01-01'),
                     dict(common, start='2025-01-01', form='10-K/A', filed='2026-02-01', val=6000000),
                     dict(common, start='2025-10-01', filed='2026-02-02', val=2000000)]}}}
        row, = annual(facts)
        self.assertEqual(row['income'], 6)
        self.assertEqual(row['assets'], 5)
        self.assertNotIn('ebit', row)

    def test_chile_dates_and_decimals(self):
        page = BeautifulSoup('<p>Dólar observado Año 2025</p><table id="gr">'
                             '<tr><td>Día Enero Febrero</td></tr><tr><td>1</td><td>1.025,25</td>'
                             '<td>ND</td><td>999</td>' + '<td></td>'*9 + '</tr></table>', 'html.parser')
        row, = parse_table('PRE_TCO', page, dt.date(2025, 2, 20))
        self.assertEqual(row['date'], '2025-01-01')
        self.assertEqual(row['value'], 1025.25)
        with self.assertRaises(ValueError):
            parse_table('TPM', page, dt.date(2025, 2, 20))


if __name__ == '__main__':
    unittest.main()
