"""Generate the low-detail fallback from Natural Earth v5.1.2 with Python GDAL.
Run from the repo root with the unzipped 10m shapefiles in the supplied directory.
https://github.com/nvkelso/natural-earth-vector/tree/v5.1.2 (public domain).
"""
import gzip
import json
import math
from pathlib import Path
import sys
from osgeo import ogr

root = Path(sys.argv[1])
scale = 2 ** 24  # world pixels at zoom 16
shapes, places = [], []


def point(lon, lat):
    y = math.asinh(math.tan(math.radians(max(-85.05113, min(85.05113, lat)))))
    return round(scale * (lon + 180) / 360), round(scale * (1 - y / math.pi) / 2)


def features(name):
    dataset = ogr.Open(str(root / f'ne_10m_{name}.shp'))
    yield from dataset.GetLayer()


def add(kind, geometry):
    if geometry.IsEmpty():
        return
    if geometry.GetGeometryName().startswith('MULTI') or geometry.GetGeometryName() == 'GEOMETRYCOLLECTION':
        for item in geometry:
            add(kind, item)
        return
    if geometry.GetGeometryName() not in ('LINESTRING', 'POLYGON'):
        return
    x1, x2, y1, y2 = geometry.GetEnvelope()
    box = [*point(x1, y2), *point(x2, y1)]
    parts = [geometry] if geometry.GetGeometryName() == 'LINESTRING' else geometry
    paths = []
    for part in parts:
        path = []
        lastX, lastY = box[:2]
        for x, y in part.GetPoints():
            px, py = point(x, y)
            path.extend([px - lastX, py - lastY])
            lastX, lastY = px, py
        paths.append(path)
    shapes.append([kind, box, paths])


# IGN Admin Express COG 2018, Licence ouverte. Keep the land/sea boundary
# inside the French coastal zone only. The ends stop at the two land borders.
# https://raw.githubusercontent.com/gregoiredavid/france-geojson/master/departements.geojson
france = ogr.Open(str(root / 'departements.geojson'))
coast = ogr.Geometry(ogr.wkbMultiPolygon)
for feature in france.GetLayer():
    if feature['code'] not in ['66', '11', '34', '30', '13', '83', '06', '2A', '2B']:
        continue
    area = feature.GetGeometryRef()
    for polygon in area if area.GetGeometryName() == 'MULTIPOLYGON' else [area]:
        coast.AddGeometry(polygon)
mask = ogr.CreateGeometryFromWkt('MULTIPOLYGON(((2.9 42.55,3.167 42.436,3.35 42.3,6.9 42.3,7.53 43.782,7.42 43.885,7.09 43.83,6.7 43.6,6.2 43.3,5.75 43.34,5.4 43.55,4.7 43.65,4.1 43.69,3.45 43.47,2.95 43.05,2.9 42.55)),((8.4 41.31,9.7 41.31,9.7 43.1,8.4 43.1,8.4 41.31)))')
land = coast.UnionCascaded().MakeValid().Intersection(mask)
for name, kind, tolerance in [('land', 'land', .003), ('urban_areas', 'urban', .008),
                              ('lakes', 'water', .012), ('rivers_lake_centerlines', 'river', .015),
                              ('roads', 'road', .01)]:
    if kind == 'urban':
        add('land', land)
    for feature in features(name):
        geom = feature.GetGeometryRef()
        if kind == 'land':
            # Split the continents so a local canvas tile can skip distant paths.
            for part in geom if geom.GetGeometryName() == 'MULTIPOLYGON' else [geom]:
                if part.GetArea() < .00008:
                    continue
                simple = part.SimplifyPreserveTopology(tolerance)
                x1, x2, y1, y2 = simple.GetEnvelope()
                if max(x2 - x1, y2 - y1) < 10:
                    add(kind, simple)
                    continue
                for x in range(math.floor(x1/10)*10, math.ceil(x2), 10):
                    for y in range(math.floor(y1/10)*10, math.ceil(y2), 10):
                        tile = ogr.CreateGeometryFromWkt(f'POLYGON(({x} {y},{x+10} {y},{x+10} {y+10},{x} {y+10},{x} {y}))')
                        add(kind, simple.Intersection(tile))
        elif kind == 'road':
            if feature['type'] in ('Major Highway', 'Beltway', 'Secondary Highway', 'Road'):
                add('highway' if feature['type'] == 'Major Highway' else 'road', geom.Simplify(tolerance))
        elif kind == 'river' or geom.GetArea() > .001:
            add(kind, geom.Simplify(tolerance))

add('water', mask.Difference(land))
for place in features('populated_places_simple'):
    places.append([*point(place['longitude'], place['latitude']), place['name'], place['scalerank']])

# Additional label anchors in the Bootstrap exercise area.
for name, lon, lat in [('Cassis', 5.538, 43.215), ('La Ciotat', 5.605, 43.176),
                       ('Hyères', 6.128, 43.12), ('Saint-Tropez', 6.638, 43.27),
                       ('Bandol', 5.754, 43.136), ('Antibes', 7.124, 43.58),
                       ('Fréjus', 6.735, 43.435), ('Sète', 3.696, 43.405),
                       ('Porquerolles', 6.20, 43.001), ('Santa Monica', -118.49, 34.02), ('Burbank', -118.31, 34.18),
                       ('Torrance', -118.34, 33.84), ('Anaheim', -117.91, 33.84),
                       ('Malibu', -118.78, 34.03), ('Glendale', -118.25, 34.14),
                       ('Pomona', -117.75, 34.06), ('Downey', -118.13, 33.94),
                       ('Alhambra', -118.13, 34.095), ('Hollywood', -118.34, 34.10),
                       ('Inglewood', -118.35, 33.96), ('El Monte', -118.03, 34.07)]:
    places.append([*point(lon, lat), name, 9])

# Local context at zoom 12 and closer, away from the overview labels.
for name, lon, lat in [('Saint-Mandrier', 5.929, 43.079), ('Six-Fours', 5.84, 43.094),
                       ('Sanary', 5.801, 43.118), ('Le Pradet', 6.023, 43.106),
                       ('La Garde', 6.012, 43.125), ('La Valette', 5.984, 43.138),
                       ('Ollioules', 5.848, 43.139), ('Le Revest', 5.927, 43.178),
                       ('Carqueiranne', 6.075, 43.095), ('Giens', 6.13, 43.04),
                       ('Port-Cros', 6.396, 43.008), ('La Londe', 6.235, 43.138),
                       ('Le Lavandou', 6.368, 43.138), ('Cavalaire', 6.529, 43.173),
                       ('Sainte-Maxime', 6.641, 43.309), ('Saint-Raphaël', 6.767, 43.425),
                       ('Menton', 7.502, 43.776), ('Carry-le-Rouet', 5.151, 43.332),
                       ('Martigues', 5.049, 43.406), ('Port-Saint-Louis', 4.805, 43.387),
                       ('Saintes-Maries', 4.428, 43.452), ('Le Grau-du-Roi', 4.136, 43.538),
                       ('Palavas', 3.931, 43.529), ('Agde', 3.475, 43.311), ('Gruissan', 3.087, 43.107),
                       ('Leucate', 3.027, 42.909), ('Collioure', 3.083, 42.526),
                       ('Calvi', 8.757, 42.567), ('Porto-Vecchio', 9.281, 41.592),
                       ('Bonifacio', 9.159, 41.388)]:
    if not any(item[2] == name for item in places):
        places.append([*point(lon, lat), name, 11])

data = json.dumps([shapes, places], separators=(',', ':')).encode()
Path('components/earth.bin').write_bytes(gzip.compress(data, mtime=0))
