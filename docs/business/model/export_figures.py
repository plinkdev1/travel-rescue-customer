"""Reads the recalculated model and writes figures.json for the decks."""
from openpyxl import load_workbook
import json, os
HERE = os.path.dirname(os.path.abspath(__file__))
wb = load_workbook(os.path.join(HERE, "..", "RescueKit-Financial-Model.xlsx"), data_only=True)
s = wb["Summary"]
out = {"years": ["2027", "2028", "2029", "2030", "2031"]}
for key, start in [("revenue", 4), ("ebitda", 9), ("margin", 14), ("kits", 19)]:
    out[key] = {s.cell(start + i, 1).value: [s.cell(start + i, c).value for c in range(3, 8)] for i in range(3)}
out["breakeven"] = {s.cell(r, 1).value: {"year": s.cell(r, 3).value, "rev5": s.cell(r, 4).value, "ebitda5": s.cell(r, 5).value, "trough": s.cell(r, 6).value} for r in range(24, 27)}
u = wb["Unit economics"]
out["unit"] = {u.cell(r, 1).value: [u.cell(r, c).value for c in range(2, 7)] for r in range(10, 16)}
m = wb["Market check"]
out["share"] = {m.cell(r, 1).value: [m.cell(r, 3).value, m.cell(r, 4).value] for r in range(8, 11)}
p = wb["P&L"]; scen = None; mix = {}
for r in range(1, p.max_row + 1):
    a = p.cell(r, 1).value
    if isinstance(a, str) and a.endswith("scenario"):
        scen = a.split()[0]; mix[scen] = {}
    if scen and isinstance(a, str):
        mix[scen][a] = p.cell(r, 7).value
out["y5"] = mix
lc = wb["Item lifecycle"]
out["lifecycle"] = {"items": [lc.cell(14, c).value for c in range(2, 8)], "rows": {lc.cell(r, 1).value: [lc.cell(r, c).value for c in range(2, 8)] for r in list(range(5, 13)) + list(range(15, 25))}}
json.dump(out, open(os.path.join(HERE, "figures.json"), "w"), indent=1)
print("figures.json written")
