-- Geometry for every area as "id|geojson" lines, rounded to 1e-5 degrees.
set client_min_messages = warning;
select case level
         when 'ward' then (external_ids->>'ocha_local_pcode') || '-' || lpad(ward_number::text, 2, '0')
         else source_code end,
       st_asgeojson(geom, 5)
from boundary_features order by 1;
