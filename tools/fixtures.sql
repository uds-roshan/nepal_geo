-- Ground truth for nepal_geo tests, from full-resolution PostGIS geometry.
-- Every point gets its covering province / district / municipality / ward (independent ST_Covers).
set client_min_messages = warning;
create temp table nep as select st_union(geom) g from boundary_features where level = 'province';
create temp table pts (kind text, g geometry);
-- 1) uniform random points inside Nepal
insert into pts select 'random', (st_dump(st_generatepoints(g, 6000, 7))).geom from nep;
-- 2) points near ward and municipality edges (2-60 m off a boundary vertex, random direction)
insert into pts
select 'border', st_project(pt::geography, 2 + random() * 58, random() * 2 * pi())::geometry
from (
  select st_pointn(r, 1 + floor(random() * (st_npoints(r) - 1))::int) pt
  from (select st_exteriorring((st_dump(geom)).geom) r
        from boundary_features where level in ('ward', 'local_level') order by random() limit 2000) rings
) s;
-- 3) points just outside Nepal (inside the bounding box) and far away
insert into pts select 'outside', s.g from (
  select st_setsrid(st_makepoint(80 + random() * 8.3, 26.3 + random() * 4.2), 4326) g
  from generate_series(1, 4000)) s, nep where not st_intersects(nep.g, s.g) limit 400;
insert into pts select 'outside', st_setsrid(st_makepoint(-180 + random() * 360, -80 + random() * 160), 4326)
from generate_series(1, 100);
-- truth is computed on the exact 7-decimal coordinates written to the fixture file
update pts set g = st_setsrid(st_makepoint(round(st_x(g)::numeric, 7), round(st_y(g)::numeric, 7)), 4326);
select json_agg(json_build_object(
  'kind', kind,
  'lat', round(st_y(g)::numeric, 7), 'lon', round(st_x(g)::numeric, 7),
  'province', (select canonical_id from boundary_features b where level = 'province' and st_covers(b.geom, p.g) limit 1),
  'district', (select canonical_id from boundary_features b where level = 'district' and st_covers(b.geom, p.g) limit 1),
  'municipality', (select canonical_id from boundary_features b where level = 'local_level' and st_covers(b.geom, p.g) limit 1),
  'ward', (select canonical_id from boundary_features b where level = 'ward' and st_covers(b.geom, p.g) limit 1),
  'ward_edge_m', (select round(st_distance(st_boundary(b.geom)::geography, p.g::geography)::numeric, 1)
                  from boundary_features b where level = 'ward' and st_covers(b.geom, p.g) limit 1)
)) from pts p;
