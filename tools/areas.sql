-- Attributes, bbox, area, label point and neighbours for every area (one JSON object per line).
set client_min_messages = warning;
create temp table a as
select b.canonical_id cid, b.level, b.parent_id, b.name_en, b.name_ne, b.local_type, b.ward_number,
       b.external_ids, b.geom,
       case b.level
         when 'ward' then (b.external_ids->>'ocha_local_pcode') || '-' || lpad(b.ward_number::text, 2, '0')
         else b.source_code end id
from boundary_features b;
create index on a using gist (geom);
create index on a (level);

-- neighbours: share a border line (or overlap, for community ward lines that are not a clean coverage)
create temp table nb as
select x.id a, y.id b from a x join a y
  on x.level = y.level and x.id < y.id and x.geom && y.geom
 where st_relate(x.geom, y.geom, '****1****') or st_relate(x.geom, y.geom, '2********');

select json_build_object(
  'id', id, 'level', level,
  'name_en', name_en, 'name_ne', name_ne, 'type', local_type, 'ward', ward_number,
  'postal', coalesce(external_ids->>'postal_ward_code', external_ids->>'postal_local_code'),
  'area_km2', round((st_area(geom::geography) / 1e6)::numeric, 2),
  'bbox', json_build_array(floor(st_xmin(geom) * 1e5)::int, floor(st_ymin(geom) * 1e5)::int,
                           ceil(st_xmax(geom) * 1e5)::int, ceil(st_ymax(geom) * 1e5)::int),
  'label', (select json_build_array(round(st_x(c)::numeric * 1e5)::int, round(st_y(c)::numeric * 1e5)::int)
            from (select (st_maximuminscribedcircle(geom)).center c) s),
  'neighbors', (select coalesce(json_agg(n order by n), '[]') from (
                  select b n from nb where nb.a = a.id union select nb.a from nb where nb.b = a.id) s),
  'expected_wards', (select expected_ward_count from boundary_coverage c where c.canonical_id = a.cid)
)
from a order by id;
