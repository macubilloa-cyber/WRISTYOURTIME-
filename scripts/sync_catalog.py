"""Build a public catalog from a licensed Jomashop export (JSON or CSV).
No scraping; source URL/token and tier policy are GitHub Actions secrets.
"""
import csv
import gzip
import hashlib
import io
import json
import os
import re
import tempfile
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_CEILING
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request, urlopen, build_opener, HTTPRedirectHandler

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "catalogo-pedido.json"
BRANDS = ("Citizen", "Seiko", "Orient", "Tissot", "Bulova", "Hamilton", "Invicta", "Casio")
MAX_BYTES = 50_000_000
RATE_URL = "https://open.er-api.com/v6/latest/USD"


def dec(value):
    n = Decimal(str(value))
    if not n.is_finite():
        raise ValueError("Número no válido")
    return n


def tiers_from_env():
    raw = json.loads(os.environ["WRT_MARGIN_TIERS"])
    if not isinstance(raw, list) or not raw:
        raise ValueError("Configurar tramos de ganancia")
    tiers, last = [], Decimal("0")
    for i, row in enumerate(raw):
        ceiling = None if row["max_cost_crc"] is None else dec(row["max_cost_crc"])
        profit = dec(row["profit_crc"])
        if profit < 0 or (ceiling is None and i != len(raw)-1) or (ceiling is not None and ceiling <= last):
            raise ValueError("Tramos inválidos")
        tiers.append((ceiling, profit))
        if ceiling is not None:
            last = ceiling
    if tiers[-1][0] is not None:
        raise ValueError("El último tramo debe ser abierto")
    return tiers


def sale_price(usd, rate, tiers, buffer=Decimal("0.025")):
    if usd <= 0 or rate <= 0 or not 0 <= buffer <= Decimal("0.20"):
        raise ValueError("Costo, tipo de cambio o margen cambiario inválido")
    cost = usd * rate * (1 + buffer) + 2500
    profit = next(profit for ceiling, profit in tiers if ceiling is None or cost <= ceiling)
    return int(((cost + profit) / 1000).to_integral_value(rounding=ROUND_CEILING) * 1000)


def download(url, token=None):
    if urlparse(url).scheme != "https" or not urlparse(url).hostname:
        raise ValueError("Se requiere URL HTTPS")
    headers = {"User-Agent": "WristYourTime-Catalog/1.0", "Accept": "application/json,text/csv,*/*"}
    if token:
        headers["Authorization"] = "Bearer " + token
    class SafeRedirect(HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, hdrs, newurl):
            old, new = urlparse(req.full_url), urlparse(newurl)
            if new.scheme != "https" or (token and (old.hostname, old.port) != (new.hostname, new.port)):
                raise ValueError("Redirección no permitida")
            return super().redirect_request(req, fp, code, msg, hdrs, newurl)
    try:
        with build_opener(SafeRedirect()).open(Request(url, headers=headers), timeout=60) as response:
            if urlparse(response.geturl()).scheme != "https":
                raise ValueError("Redirección insegura")
            data = response.read(MAX_BYTES + 1)
        if len(data) > MAX_BYTES:
            raise ValueError("Feed demasiado grande")
        if data.startswith(b"\x1f\x8b"):
            with gzip.GzipFile(fileobj=io.BytesIO(data)) as zipped:
                data = zipped.read(MAX_BYTES + 1)
            if len(data) > MAX_BYTES:
                raise ValueError("Feed descomprimido demasiado grande")
        return data
    except Exception as e:
        # Avoid printing secret URLs or credentials from HTTP errors.
        raise RuntimeError("No se pudo descargar la fuente (" + type(e).__name__ + ")") from None


def get_rate():
    d = json.loads(download(RATE_URL))
    if d.get("result") != "success" or d.get("base_code") != "USD":
        raise ValueError("Fuente de tipo de cambio inválida")
    when = datetime.fromtimestamp(d["time_last_update_unix"], timezone.utc)
    age = (datetime.now(timezone.utc) - when).total_seconds()
    rate = dec(d["rates"]["CRC"])
    if not -3600 <= age <= 172800 or not 100 < rate < 2000:
        raise ValueError("Tipo de cambio obsoleto o fuera de rango")
    return rate


def rows_from_bytes(data):
    s = data.decode("utf-8-sig")
    if s.lstrip().startswith(("[", "{")):
        d = json.loads(s)
        rows = d if isinstance(d, list) else d.get("products")
        if not isinstance(rows, list):
            raise ValueError("JSON debe ser una lista o contener products")
        return rows
    sample = s[:8192]
    dialect = csv.Sniffer().sniff(sample, delimiters=",\t;")
    return list(csv.DictReader(io.StringIO(s), dialect=dialect))


def norm_key(k):
    return re.sub(r"[^a-z0-9]", "", str(k).lower())


def public_watch(row, rate, tiers, buffer):
    r = {norm_key(k): v for k, v in row.items()}
    def field(*names):
        for name in names:
            val = r.get(norm_key(name))
            if val not in (None, ""):
                return str(val).strip()
        return ""
    brand = next((b for b in BRANDS if field("brand", "manufacturer").casefold() == b.casefold()), None)
    if not brand:
        return None
    # Explicit positive availability only; no guessing for blank fields.
    if field("availability", "stock_status", "in_stock", "instock").lower().replace("_", " ") not in {
        "in stock", "instock", "available", "yes", "true", "1"
    }:
        return None
    sku = field("sku", "product_id", "id", "advertiser_product_id")
    ref = field("mpn", "model_number", "manufacturer_part_number", "ref", "reference") or sku
    name = field("name", "title", "product_name")
    if not sku or not ref or not name:
        return None
    raw_price = field("sale_price", "price", "retail_price")
    currency = field("currency", "currency_code").upper()
    # CJ/Google formatted prices may carry the ISO currency inline.
    # Reject conflicts and ambiguous currency rather than convert incorrectly.
    money = re.fullmatch(r"\s*(?:(USD)\s*|\$\s*)?([0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?)\s*([A-Za-z]{3})?\s*", raw_price, re.I)
    if not money:
        return None
    prefix, amount, suffix = money.groups()
    explicit = {v.upper() for v in (currency, prefix, suffix) if v}
    if explicit != {"USD"}:
        return None
    raw_price = amount.replace(",", "")
    try:
        usd = dec(raw_price)
        if not 0 < usd < 100000:
            return None
        price = sale_price(usd, rate, tiers, buffer)
    except (InvalidOperation, ValueError):
        return None
    image = field("image_url", "image_link", "image", "product_image_url")
    imgs = [image] if urlparse(image).scheme == "https" and urlparse(image).hostname else []
    # Stable namespace for special orders; internal costs/source IDs never exported.
    ident = 1_000_000_000 + int(hashlib.sha256(("jomashop:" + sku).encode()).hexdigest()[:11], 16)
    return {"id": ident, "brand": brand, "name": name[:180], "ref": ref[:100], "price": price,
            "currency": "CRC", "active": True, "imgs": imgs,
            "movement": field("movement")[:100] or "Por confirmar",
            "dial": field("dial", "dial_color")[:100] or "Por confirmar",
            "material": field("material", "case_material")[:100] or "Por confirmar",
            "fulfillment": "order"}


def build(rows, rate, tiers, buffer, previous):
    watches = {}
    for row in rows:
        if not isinstance(row, dict):
            continue
        watch = public_watch(row, rate, tiers, buffer)
        if not watch:
            continue
        key = (watch["brand"].casefold(), re.sub(r"[^a-z0-9]", "", watch["ref"].casefold()))
        if key not in watches or watch["price"] < watches[key]["price"]:
            watches[key] = watch
    result = sorted(watches.values(), key=lambda w: (w["brand"], w["name"], w["id"]))
    if not result:
        raise ValueError("Feed sin relojes válidos; se conserva la última copia")
    if previous and len(result) < len(previous)*0.2:
        raise ValueError("Caída superior al 80%; revisar feed antes de publicar")
    old = {w["id"]: w for w in previous}
    for watch in result:
        prev = old.get(watch["id"], {})
        if prev.get("price", 0) > watch["price"]:
            watch["previous_price"] = prev["price"]
        elif prev.get("price") == watch["price"] and prev.get("previous_price", 0) > watch["price"]:
            watch["previous_price"] = prev["previous_price"]
    return {"schema": 1, "updated_at": datetime.now(timezone.utc).isoformat(), "watches": result}


def main():
    url = os.environ.get("JOMASHOP_FEED_URL")
    if not url:
        raise ValueError("Falta JOMASHOP_FEED_URL autorizado")
    tiers = tiers_from_env()
    buffer = dec(os.getenv("WRT_FX_BUFFER", "0.025"))
    rows = rows_from_bytes(download(url, os.getenv("JOMASHOP_FEED_TOKEN")))
    previous = json.loads(OUTPUT.read_text()).get("watches", []) if OUTPUT.exists() else []
    payload = build(rows, get_rate(), tiers, buffer, previous)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=ROOT, delete=False) as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
    os.replace(f.name, OUTPUT)
    print(f"Catálogo actualizado: {len(payload['watches'])} relojes.")


if __name__ == "__main__":
    main()
