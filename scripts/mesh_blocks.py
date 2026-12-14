# Every mesh block with a dwelling in it: the ABS 2021 Census mesh block counts (dwellings, people) joined to the ASGS
# Edition 3 mesh block boundaries (GDA2020), each placed at a point inside its own shape (shapely's representative
# point, never outside an odd-shaped block), with its area and state. ABS, CC BY 4.0.
#   python3 py/mesh_blocks.py <build dir>   -> tables/mesh_blocks.csv, work/mb_totals.json
import sys, os, json, pandas as pd, geopandas as gpd, warnings
warnings.filterwarnings('ignore')
B = sys.argv[1]
xl = pd.ExcelFile(f'{B}/raw/mb_counts_2021.xlsx', engine='openpyxl')
parts = []
for s in xl.sheet_names:
    if not s.startswith('Table'): continue
    d = xl.parse(s, skiprows=6, dtype={'MB_CODE_2021': str})
    d = d[[c for c in d.columns if c in ('MB_CODE_2021', 'MB_CATEGORY_NAME_2021', 'AREA_ALBERS_SQKM', 'Dwelling', 'Person', 'State')]]
    d = d[d['MB_CODE_2021'].astype(str).str.match(r'^\d{11}$')]
    parts.append(d)
c = pd.concat(parts)
c['Dwelling'] = pd.to_numeric(c['Dwelling']).fillna(0).astype(int); c['Person'] = pd.to_numeric(c['Person']).fillna(0).astype(int)
tot = {'mesh_blocks': int(len(c)), 'dwellings': int(c.Dwelling.sum()), 'persons': int(c.Person.sum()),
       'by_state': {str(k): {'dwellings': int(v.Dwelling.sum()), 'persons': int(v.Person.sum()), 'mbs_with_dwellings': int((v.Dwelling > 0).sum())} for k, v in c.groupby('State')},
       'no_usual_address_dwellings': int(c[c.MB_CODE_2021.str.endswith('0000009499')].Dwelling.sum())}
print(json.dumps(tot, indent=1))
c = c[c.Dwelling > 0]
g = gpd.read_file(f'{B}/raw/mb/MB_2021_AUST_GDA2020.shp', columns=['MB_CODE21', 'SA1_CODE21', 'SA2_NAME21', 'GCC_NAME21', 'STE_NAME21'], engine='pyogrio')
g = g[g.MB_CODE21.isin(set(c.MB_CODE_2021))]
g = g[g.geometry.notna()]
pt = g.geometry.representative_point()
g = pd.DataFrame({'mb': g.MB_CODE21.values, 'sa1': g.SA1_CODE21.values, 'sa2': g.SA2_NAME21.values, 'gcc': g.GCC_NAME21.values, 'lat': pt.y.round(6).values, 'lng': pt.x.round(6).values})
m = c.merge(g, left_on='MB_CODE_2021', right_on='mb', how='left')
miss = m[m.lat.isna()]
tot['with_dwellings'] = int(len(m)); tot['no_shape'] = {'mesh_blocks': int(len(miss)), 'dwellings': int(miss.Dwelling.sum()), 'codes': miss.MB_CODE_2021.head(20).tolist()}
m = m[m.lat.notna()]
out = m[['MB_CODE_2021', 'State', 'MB_CATEGORY_NAME_2021', 'AREA_ALBERS_SQKM', 'Dwelling', 'Person', 'lat', 'lng', 'sa1', 'sa2', 'gcc']]
out.columns = ['mb', 'state', 'category', 'area_km2', 'dwellings', 'persons', 'lat', 'lng', 'sa1', 'sa2', 'gcc']
out.to_csv(f'{B}/tables/mesh_blocks.csv', index=False)
tot['placed'] = {'mesh_blocks': int(len(out)), 'dwellings': int(out.dwellings.sum())}
json.dump(tot, open(f'{B}/work/mb_totals.json', 'w'), indent=1)
print(json.dumps({k: tot[k] for k in ('with_dwellings', 'no_shape', 'placed')}, indent=1))
