import unittest
from decimal import Decimal as D
from scripts.sync_catalog import sale_price, build, rows_from_bytes

TIERS=[(D("100000"),D("25000")),(None,D("40000"))]
ROW={"brand":"Citizen","name":"Test watch","sku":"A1","mpn":"TEST-123","price":"129.99","currency":"USD","availability":"in stock"}

class CatalogTests(unittest.TestCase):
    def test_rounding_and_buffer(self):
        self.assertEqual(sale_price(D("129.99"),D("510"),TIERS),96000)
    def test_tier(self):
        self.assertEqual(sale_price(D("250"),D("500"),TIERS,D("0")),168000)
    def test_filter_and_no_private_data(self):
        data=build([ROW,{**ROW,"sku":"B","brand":"Other"},{**ROW,"sku":"C","availability":"out of stock"},{**ROW,"sku":"D","currency":"EUR"}],D("510"),TIERS,D(".025"),[])
        self.assertEqual(len(data["watches"]),1)
        w=data["watches"][0]
        self.assertEqual(w["fulfillment"],"order")
        self.assertNotIn("sku",w)
        self.assertNotIn("cost",w)
        self.assertNotIn("supplier_url",w)
    def test_cj_money_format(self):
        row={**ROW,"price":"129.99 USD"}
        row.pop("currency")
        data=build([row],D("510"),TIERS,D(".025"),[])
        self.assertEqual(data["watches"][0]["price"],96000)
    def test_currency_conflict(self):
        with self.assertRaises(ValueError):
            build([{**ROW,"price":"129.99 EUR"}],D("510"),TIERS,D(".025"),[])
    def test_empty_feed_preserves_previous(self):
        with self.assertRaises(ValueError):
            build([],D("510"),TIERS,D(".025"),[])
    def test_csv(self):
        self.assertEqual(rows_from_bytes(b"brand,price\nCitizen,100\n")[0]["brand"],"Citizen")
    def test_duplicate_and_drop(self):
        first=build([ROW,{**ROW,"price":"150"}],D("510"),TIERS,D(".025"),[])
        self.assertEqual(len(first["watches"]),1)
        second=build([{**ROW,"price":"100"}],D("510"),TIERS,D(".025"),first["watches"])
        self.assertGreater(second["watches"][0]["previous_price"],second["watches"][0]["price"])

if __name__ == "__main__":
    unittest.main()
