## 1.2.1

- Eight offline calls: `locate`, `search`, `get`, `parent`, `children`, `neighbors`, `outline`, `within`.
- All 7 provinces, 77 districts, 753 municipalities and 6,720 wards, with English and Nepali names and postal codes.
- `locate` takes the precision of the input into account, fixes swapped lat/lon and reports `exact`, `near-border` or `approximate`.
- Typo-tolerant search in English and Nepali, by ward ("Sandhikharka 4"), id or postal code.
- GeoJSON outlines with a bbox and label point; shared-border neighbours; point-in-area checks.
- JSON-Schema tool definitions for AI agents.
- The JavaScript and Flutter packages return identical results.
