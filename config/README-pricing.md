# AdmitOS country pricing sheet

Edit `config/pricing-by-country.csv` to set the four package prices for each country. Keep the country code and ISO currency code intact; enter numeric prices in the four blank package columns (without currency symbols or thousands separators).

Columns:
- `starter_1_application_price`: 1 application + 10,000 Workspace tokens
- `basic_3_application_price`: 3 applications + 35,000 Workspace tokens
- `plus_5_application_price`: 5 applications + 60,000 Workspace tokens
- `pro_10_application_price`: 10 applications + 150,000 Workspace tokens

The package definitions live in `config/application-packages.json`. New accounts receive a free allowance of 5 submitted applications and no free Workspace token balance. AI Advisor questions are intended to remain free.

Prices are deliberately blank and checkout remains unavailable until the owner fills and reviews the sheet, confirms supported payment currencies and payment-provider coverage, and the pricing is wired into server-side checkout validation. The nationality currency is a display preference; it must not be treated as proof of billing country or payment eligibility.
