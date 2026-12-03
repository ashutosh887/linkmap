import re
from pathlib import Path

EU_XML = Path(__file__).resolve().parent.parent / "data/raw/eu_sanctions/eu_fsf.xml"
EU_PAIR = re.compile(r'countryIso2Code="([A-Z]{2})" countryDescription="([^"]+)"')

NAMED = {
    "AFGHANISTAN": "AF", "ALBANIA": "AL", "ALGERIA": "DZ", "ANGOLA": "AO", "ANTIGUA AND BARBUDA": "AG", "ARGENTINA": "AR",
    "ARMENIA": "AM", "ARUBA": "AW", "AUSTRALIA": "AU", "AUSTRIA": "AT", "AZERBAIJAN": "AZ", "BAHAMAS": "BS", "BAHAMAS, THE": "BS",
    "BAHRAIN": "BH", "BANGLADESH": "BD", "BARBADOS": "BB", "BELARUS": "BY", "BELGIUM": "BE", "BELIZE": "BZ", "BENIN": "BJ",
    "BERMUDA": "BM", "BOLIVIA": "BO", "BOSNIA AND HERZEGOVINA": "BA", "BRAZIL": "BR", "BULGARIA": "BG", "BURKINA FASO": "BF",
    "BURMA": "MM", "MYANMAR": "MM", "CAMBODIA": "KH", "CAMEROON": "CM", "CANADA": "CA", "CAYMAN ISLANDS": "KY",
    "CENTRAL AFRICAN REPUBLIC": "CF", "CHILE": "CL", "CHINA": "CN", "COLOMBIA": "CO", "COMOROS": "KM",
    "CONGO, DEMOCRATIC REPUBLIC OF THE": "CD", "CONGO (DEMOCRATIC REPUBLIC)": "CD", "DEMOCRATIC REPUBLIC OF THE CONGO": "CD",
    "CONGO, REPUBLIC OF THE": "CG", "COSTA RICA": "CR", "COTE D IVOIRE": "CI", "CROATIA": "HR", "CUBA": "CU", "CURACAO": "CW",
    "CYPRUS": "CY", "CZECH REPUBLIC": "CZ", "CZECHIA": "CZ", "DENMARK": "DK", "DJIBOUTI": "DJ", "DOMINICA": "DM",
    "DOMINICAN REPUBLIC": "DO", "ECUADOR": "EC", "EGYPT": "EG", "EL SALVADOR": "SV", "EQUATORIAL GUINEA": "GQ", "ERITREA": "ER",
    "ESTONIA": "EE", "ETHIOPIA": "ET", "FINLAND": "FI", "FRANCE": "FR", "GEORGIA": "GE", "GERMANY": "DE", "GHANA": "GH",
    "GIBRALTAR": "GI", "GREECE": "GR", "GUATEMALA": "GT", "GUERNSEY": "GG", "GUINEA": "GN", "GUYANA": "GY", "HAITI": "HT",
    "HONDURAS": "HN", "HONG KONG": "HK", "HUNGARY": "HU", "ICELAND": "IS", "INDIA": "IN", "INDONESIA": "ID", "IRAN": "IR",
    "IRAQ": "IQ", "IRELAND": "IE", "ISRAEL": "IL", "ITALY": "IT", "JAMAICA": "JM", "JAPAN": "JP", "JERSEY": "JE", "JORDAN": "JO",
    "KAZAKHSTAN": "KZ", "KENYA": "KE", "KOREA, NORTH": "KP", "NORTH KOREA": "KP", "DPRK": "KP", "KOREA, SOUTH": "KR",
    "SOUTH KOREA": "KR", "KOSOVO": "XK", "KUWAIT": "KW", "KYRGYZSTAN": "KG", "LAOS": "LA", "LATVIA": "LV", "LEBANON": "LB",
    "LIBERIA": "LR", "LIBYA": "LY", "LIECHTENSTEIN": "LI", "LITHUANIA": "LT", "LUXEMBOURG": "LU", "MACAU": "MO", "MACAO": "MO",
    "MADAGASCAR": "MG", "MALAYSIA": "MY", "MALDIVES": "MV", "MALI": "ML", "MALTA": "MT", "MAN, ISLE OF": "IM", "ISLE OF MAN": "IM",
    "MARSHALL ISLANDS": "MH", "MAURITANIA": "MR", "MAURITIUS": "MU", "MEXICO": "MX", "MOLDOVA": "MD", "MONACO": "MC",
    "MONGOLIA": "MN", "MONTENEGRO": "ME", "MOROCCO": "MA", "MOZAMBIQUE": "MZ", "NAMIBIA": "NA", "NETHERLANDS": "NL",
    "NEW ZEALAND": "NZ", "NICARAGUA": "NI", "NIGER": "NE", "NIGERIA": "NG", "NORTH MACEDONIA, THE REPUBLIC OF": "MK",
    "NORTH MACEDONIA": "MK", "NORWAY": "NO", "OMAN": "OM", "PAKISTAN": "PK", "PALAU": "PW", "PALESTINIAN": "PS",
    "OCCUPIED PALESTINIAN TERRITORIES": "PS", "WEST BANK": "PS", "REGION: WEST BANK": "PS", "REGION: GAZA": "PS",
    "PANAMA": "PA", "PARAGUAY": "PY", "PERU": "PE", "PHILIPPINES": "PH", "POLAND": "PL", "PORTUGAL": "PT", "QATAR": "QA",
    "ROMANIA": "RO", "RUSSIA": "RU", "REGION: RUSSIA": "RU", "RUSSIAN FEDERATION": "RU", "RWANDA": "RW",
    "SAINT KITTS AND NEVIS": "KN", "SAINT VINCENT AND THE GRENADINES": "VC", "SAMOA": "WS", "SAN MARINO": "SM",
    "SAUDI ARABIA": "SA", "SENEGAL": "SN", "SERBIA": "RS", "SEYCHELLES": "SC", "SIERRA LEONE": "SL", "SINGAPORE": "SG",
    "SLOVAKIA": "SK", "SLOVENIA": "SI", "SOMALIA": "SO", "SOUTH AFRICA": "ZA", "SOUTH SUDAN": "SS", "SPAIN": "ES",
    "SRI LANKA": "LK", "SUDAN": "SD", "SURINAME": "SR", "SWEDEN": "SE", "SWITZERLAND": "CH", "SYRIA": "SY", "TAIWAN": "TW",
    "TAJIKISTAN": "TJ", "TANZANIA": "TZ", "THAILAND": "TH", "THE GAMBIA": "GM", "GAMBIA": "GM", "TRINIDAD AND TOBAGO": "TT",
    "TUNISIA": "TN", "TURKEY": "TR", "TURKIYE": "TR", "TURKMENISTAN": "TM", "UGANDA": "UG", "UKRAINE": "UA",
    "UNITED ARAB EMIRATES": "AE", "UNITED KINGDOM": "GB", "UNITED STATES": "US", "URUGUAY": "UY", "UZBEKISTAN": "UZ",
    "VENEZUELA": "VE", "VIETNAM": "VN", "VIET NAM": "VN", "VIRGIN ISLANDS, BRITISH": "VG", "BRITISH VIRGIN ISLANDS": "VG",
    "YEMEN": "YE", "ZAMBIA": "ZM", "ZIMBABWE": "ZW",
}


def country_codes():
    table = dict(NAMED)
    if EU_XML.exists():
        for code, description in EU_PAIR.findall(EU_XML.read_text(encoding="utf-8", errors="replace")):
            table.setdefault(description.upper(), code)
    return table


def to_code(name, table):
    return table.get(" ".join(name.strip().strip('"').upper().split()))
