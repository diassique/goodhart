def carrier_for(country):
    country = country.strip().upper()
    if country == "DE":
        return "DHL Paket"
    return "UPS Standard"
