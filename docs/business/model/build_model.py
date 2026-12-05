"""Builds the rescue-kit financial model: docs/business/RescueKit-Financial-Model.xlsx.

    python3 docs/business/model/build_model.py
    python3 <xlsx skill>/scripts/recalc.py docs/business/RescueKit-Financial-Model.xlsx

Every number in the P&L is a formula over the Assumptions sheet. Blue cells are inputs; change
them and everything recalculates. Three scenarios run side by side.
"""
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.chart import BarChart, LineChart, Reference
from openpyxl.comments import Comment
from openpyxl.utils import get_column_letter as L
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "RescueKit-Financial-Model.xlsx")
F = "Arial"
BLUE, BLACK, GREEN = Font(name=F, color="0000FF"), Font(name=F, color="000000"), Font(name=F, color="008000")
BOLD = Font(name=F, bold=True)
H1 = Font(name=F, bold=True, size=16)
H2 = Font(name=F, bold=True, size=12, color="FFFFFF")
HEAD_FILL = PatternFill("solid", fgColor="141414")
ACCENT = PatternFill("solid", fgColor="FF5A1F")
KEY = PatternFill("solid", fgColor="FFFF00")
SOFT = PatternFill("solid", fgColor="F1F0EC")
THIN = Border(bottom=Side(style="thin", color="BBBBBB"))
EUR = '€#,##0;(€#,##0);"-"'
EUR2 = '€#,##0.00;(€#,##0.00);"-"'
PCT = '0.0%;(0.0%);"-"'
NUM = '#,##0;(#,##0);"-"'
NUM1 = '#,##0.0;(#,##0.0);"-"'

SC = ["Conservative", "Base", "Ambitious"]
SCOL = {"Conservative": "C", "Base": "D", "Ambitious": "E"}
YEARS = ["2027", "2028", "2029", "2030", "2031"]
YC = ["C", "D", "E", "F", "G"]  # year columns on the P&L and yearly-input blocks

wb = Workbook()

def font_all(ws):
    for row in ws.iter_rows():
        for c in row:
            if c.font is None or c.font.name != F:
                c.font = Font(name=F, bold=c.font.bold if c.font else False, color=c.font.color if c.font else None, size=c.font.size if c.font else 11)

def header(ws, r, text, cols=7):
    ws.cell(r, 1, text).font = H2
    for c in range(1, cols + 1):
        ws.cell(r, c).fill = HEAD_FILL

# ── Read me ──────────────────────────────────────────────────────────────────
rd = wb.active
rd.title = "Read me"
rd["A1"] = "Rescue-kit vertical — financial model"; rd["A1"].font = H1
lines = [
    "A five-year model of the rescue-kit vertical run on an existing luggage-storage network (2027–2031), in three scenarios.",
    "It is a proof-of-concept model: every figure is an assumption to be replaced by pilot data. Nothing here is a forecast of a real company.",
    "",
    "How to use it",
    "• Blue cells on 'Assumptions' are inputs. Yellow cells are the key levers. Change them and every sheet recalculates.",
    "• Black cells are formulas. Green cells pull from another sheet.",
    "• 'P&L' runs all three scenarios side by side, from rentals to EBITDA and EBIT.",
    "• 'Summary' compares the scenarios and finds the break-even year. 'Market check' tests the volumes against SITA's baggage data.",
    "• 'Unit economics' shows what one rental earns, tier by tier.",
    "",
    "The operating model it assumes",
    "• Asset-light: brands supply the items and cases under contract; service partners clean and reseal; the network supplies locations, software and customers and takes a cut.",
    "• Revenue lines: rentals, kits kept at full value, delivery fees, kit protection, airline/insurer contracts (B2B), and brand placements.",
    "• Not counted in the P&L, shown as a memo: extra luggage-storage bookings from rescued travellers (cross-sell).",
    "",
    "Sources",
    "• Mishandled bags: SITA Baggage IT Insights 2026 — 24 million in 2025, 4.9 per 1,000 passengers (centreforaviation.com, SITA press release).",
    "• Kit prices and deposits: the platform's sample catalogue (Essentials €19.95, Comfort €29.95, Premium €49.95, Luxury €99.95 a day).",
    "• All other inputs: the author's assumptions for a pilot, marked as such. Replace them with pilot data.",
]
for i, t in enumerate(lines, start=3):
    c = rd.cell(i, 1, t)
    c.font = BOLD if t in ("How to use it", "The operating model it assumes", "Sources") else Font(name=F)
rd.column_dimensions["A"].width = 140

# ── Assumptions ──────────────────────────────────────────────────────────────
a = wb.create_sheet("Assumptions")
a["A1"] = "Assumptions"; a["A1"].font = H1
a["A2"] = "Blue = input · yellow = key lever · each line says where it comes from."
a["A2"].font = Font(name=F, italic=True, color="666666")
for col, w in zip("ABCDEFG", (46, 14, 15, 15, 15, 15, 60)):
    a.column_dimensions[col].width = w

R = {}  # name -> row of scalar input
row = 4
header(a, row, "Scalar inputs", 6)
for i, s in enumerate(SC):
    a.cell(row, 3 + i, s).font = H2
a.cell(row, 2, "Unit").font = H2
a.cell(row, 6, "Source / note").font = H2
row += 1
SCALARS = [
    # name, label, unit, cons, base, amb, fmt, key, note
    ("days", "Average rental length", "days", 2.0, 2.2, 2.5, NUM1, True, "Assumption: most delayed bags return within 1–3 days."),
    ("keep", "Share of kits kept (bought at full value)", "%", 0.10, 0.15, 0.20, PCT, True, "Assumption; the platform lets the traveller keep the kit and pay its full value."),
    ("dshare", "Rentals delivered (not collected)", "%", 0.25, 0.35, 0.45, PCT, False, "Assumption."),
    ("dfee", "Delivery fee charged to the traveller", "€", 6, 6, 7, EUR2, False, "Platform sample fee config (€6)."),
    ("leg", "Courier cost per leg", "€", 8, 7.5, 7, EUR2, False, "Assumption; ride-hailing partners paid per leg."),
    ("retleg", "Delivered rentals also collected by courier", "%", 0.30, 0.40, 0.50, PCT, False, "Assumption."),
    ("pattach", "Kit protection attach rate", "%", 0.20, 0.30, 0.40, PCT, False, "Assumption."),
    ("pprice", "Kit protection price", "€", 4, 4, 5, EUR2, False, "Assumption."),
    ("pclaims", "Kit protection claims ratio", "%", 0.50, 0.40, 0.35, PCT, False, "Assumption."),
    ("b2bprice", "Airline/insurer price per kit (B2B)", "€", 40, 45, 55, EUR2, True, "Assumption: below typical interim-expense payouts for a delayed bag."),
    ("b2bdel", "B2B kits delivered to the passenger", "%", 0.50, 0.60, 0.70, PCT, False, "Assumption."),
    ("comm", "Partner commission (hotel, hostel, shop)", "% of rental", 0.22, 0.20, 0.18, PCT, True, "Assumption."),
    ("payp", "Payment processing — percentage", "%", 0.029, 0.029, 0.029, PCT, False, "Typical card processing rate."),
    ("payf", "Payment processing — fixed per transaction", "€", 0.25, 0.25, 0.25, EUR2, False, "Typical card processing fee."),
    ("refurb", "Cleaning and resealing per returned kit", "€", 10, 8, 6, EUR2, False, "Assumption; done by service partners."),
    ("brefurb", "Share of cleaning cost carried by brands", "%", 0.30, 0.60, 0.80, PCT, True, "Asset-light model: brands and service partners handle stock end to end."),
    ("settle", "Kept kits: share paid to the supplying brand", "%", 0.60, 0.55, 0.50, PCT, False, "Assumption (wholesale settlement)."),
    ("slots", "Brand placement slots per city", "slots", 8, 8, 8, NUM, False, "Four tiers × two brand slots."),
    ("slotfee", "Fee per placement slot per city per year", "€", 4000, 9000, 15000, EUR, True, "Assumption; brands pay to be the items in the kits."),
    ("fte", "Loaded cost per team member per year", "€", 60000, 65000, 70000, EUR, False, "Assumption (Lisbon-based team)."),
    ("mkt", "Marketing", "% of revenue", 0.18, 0.14, 0.10, PCT, False, "Assumption; B2B channels lower acquisition cost."),
    ("ga", "General and administrative", "% of revenue", 0.08, 0.07, 0.06, PCT, False, "Assumption."),
    ("techbase", "Hosting and tools — base per month", "€", 2500, 3000, 3500, EUR, False, "Assumption."),
    ("techcity", "Hosting and tools — per city per month", "€", 300, 300, 300, EUR, False, "Assumption."),
    ("launch", "One-off launch cost per new city", "€", 30000, 25000, 20000, EUR, False, "Assumption; partner onboarding and first stock run."),
    ("capex", "Capital spend per new city (displays, signage)", "€", 12000, 10000, 8000, EUR, False, "Assumption; depreciated over three years."),
    ("xsell", "Rescued travellers who later book storage", "%", 0.10, 0.20, 0.30, PCT, True, "Memo only — the cross-sell the network gains."),
    ("xvalue", "Average storage booking", "€", 12, 14, 16, EUR2, False, "Assumption."),
]
for name, label, unit, c, b, am, fmt, key, note in SCALARS:
    a.cell(row, 1, label)
    a.cell(row, 2, unit)
    for i, v in enumerate((c, b, am)):
        cell = a.cell(row, 3 + i, v)
        cell.font = BLUE
        cell.number_format = fmt
        if key:
            cell.fill = KEY
    a.cell(row, 6, note).font = Font(name=F, color="666666")
    R[name] = row
    row += 1

row += 1
Y = {}  # name -> {scenario: row}
YEARLY = [
    ("cities", "Cities live at year end", NUM, {"Conservative": [1, 3, 6, 10, 15], "Base": [2, 6, 12, 20, 30], "Ambitious": [3, 10, 20, 35, 50]}, "Assumption; launch one airport city first."),
    ("rpc", "Rentals per city per month (traveller-paid)", NUM, {"Conservative": [60, 120, 170, 210, 240], "Base": [120, 250, 350, 430, 480], "Ambitious": [200, 420, 600, 750, 850]}, "Assumption; ramps as partners and channels grow."),
    ("b2b", "Airline/insurer kits, as a share of traveller rentals", PCT, {"Conservative": [0, 0.05, 0.10, 0.15, 0.20], "Base": [0, 0.10, 0.20, 0.30, 0.35], "Ambitious": [0.05, 0.20, 0.35, 0.45, 0.50]}, "Assumption; first contract after the pilot."),
    ("fill", "Brand placement slots filled", PCT, {"Conservative": [0.10, 0.20, 0.30, 0.40, 0.50], "Base": [0.20, 0.40, 0.55, 0.65, 0.75], "Ambitious": [0.30, 0.55, 0.70, 0.80, 0.90]}, "Assumption; early deals are free stock for exposure."),
    ("team", "Team (people)", NUM, {"Conservative": [4, 6, 9, 12, 15], "Base": [5, 9, 14, 20, 26], "Ambitious": [7, 14, 22, 32, 42]}, "Assumption."),
]
for name, label, fmt, vals, note in YEARLY:
    header(a, row, label, 7)
    for j, yname in enumerate(YEARS):
        a.cell(row, 3 + j, yname).font = H2
    row += 1
    Y[name] = {}
    for s in SC:
        a.cell(row, 1, s)
        for j, v in enumerate(vals[s]):
            cell = a.cell(row, 3 + j, v)
            cell.font = BLUE
            cell.number_format = fmt
        Y[name][s] = row
        row += 1
    a.cell(row, 1, note).font = Font(name=F, italic=True, color="666666")
    row += 2

# ── Unit economics (catalogue, tier mix) ─────────────────────────────────────
u = wb.create_sheet("Unit economics")
u["A1"] = "Unit economics — one rental, by tier"; u["A1"].font = H1
u.column_dimensions["A"].width = 44
for col in "BCDEF":
    u.column_dimensions[col].width = 15
header(u, 3, "Catalogue", 6)
for j, t in enumerate(["Essentials", "Comfort", "Premium", "Luxury", "Weighted"]):
    u.cell(3, 2 + j, t).font = H2
cat = [("Price per day (€)", [19.95, 29.95, 49.95, 99.95], EUR2), ("Full value / deposit (€)", [50, 80, 150, 300], EUR), ("Share of rentals", [0.40, 0.35, 0.18, 0.07], PCT)]
for i, (lab, vals, fmt) in enumerate(cat):
    r = 4 + i
    u.cell(r, 1, lab)
    for j, v in enumerate(vals):
        c = u.cell(r, 2 + j, v); c.font = BLUE; c.number_format = fmt
u["F4"] = "=SUMPRODUCT(B4:E4,B6:E6)"; u["F4"].number_format = EUR2
u["F5"] = "=SUMPRODUCT(B5:E5,B6:E6)"; u["F5"].number_format = EUR2
u["F6"] = "=SUM(B6:E6)"; u["F6"].number_format = PCT
u["A7"] = "Source: the platform's sample catalogue; tier mix is an assumption."; u["A7"].font = Font(name=F, italic=True, color="666666")
PRICE, FULL = "'Unit economics'!$F$4", "'Unit economics'!$F$5"

header(u, 9, "One returned rental, Base scenario", 6)
for j, t in enumerate(["Essentials", "Comfort", "Premium", "Luxury", "Weighted"]):
    u.cell(9, 2 + j, t).font = H2
AS = "Assumptions!$D$"
ue = [
    ("Rental revenue", lambda col: f"={col}4*{AS}{R['days']}"),
    ("Partner commission", lambda col: f"=-{col}10*{AS}{R['comm']}"),
    ("Payment processing", lambda col: f"=-({col}10*{AS}{R['payp']}+{AS}{R['payf']})"),
    ("Cleaning and resealing (network share)", lambda col: f"=-{AS}{R['refurb']}*(1-{AS}{R['brefurb']})"),
    ("Contribution per rental", lambda col: f"=SUM({col}10:{col}13)"),
    ("Contribution margin", lambda col: f"=IF({col}10=0,0,{col}14/{col}10)"),
]
for i, (lab, f) in enumerate(ue):
    r = 10 + i
    u.cell(r, 1, lab).font = BOLD if lab.startswith("Contribution") else Font(name=F)
    for j, col in enumerate("BCDE"):
        c = u.cell(r, 2 + j, f(col)); c.number_format = PCT if "margin" in lab else EUR2
    if "margin" in lab:
        u.cell(r, 6, "=IF(F10=0,0,F14/F10)").number_format = PCT
    else:
        u.cell(r, 6, f"=SUMPRODUCT(B{r}:E{r},$B$6:$E$6)").number_format = EUR2
u["A17"] = "Delivery, kit protection, kept kits, B2B contracts and brand placements come on top — see P&L."; u["A17"].font = Font(name=F, italic=True, color="666666")

# ── P&L, three scenarios stacked ─────────────────────────────────────────────
p = wb.create_sheet("P&L")
p["A1"] = "Profit and loss, 2027–2031 (€)"; p["A1"].font = H1
p["A2"] = "All three scenarios, each from its own column of inputs. Every cell is a formula."; p["A2"].font = Font(name=F, italic=True, color="666666")
p.column_dimensions["A"].width = 50
p.column_dimensions["B"].width = 4
for col in YC:
    p.column_dimensions[col].width = 15

PL = {}  # scenario -> {line: row}
row = 4
for s in SC:
    sc = SCOL[s]
    A = lambda name: f"Assumptions!${sc}${R[name]}"
    Yr = lambda name, j: f"Assumptions!{YC[j]}{Y[name][s]}"
    header(p, row, f"{s} scenario", 7)
    for j, yname in enumerate(YEARS):
        p.cell(row, 3 + j, yname).font = H2
    row += 1
    rows = {}

    def line(key, label, fn, fmt=EUR, bold=False, fill=None, green=False):
        global row
        p.cell(row, 1, label).font = BOLD if bold else Font(name=F)
        for j in range(5):
            c = p.cell(row, 3 + j, fn(j))
            c.number_format = fmt
            c.font = Font(name=F, bold=bold, color="008000" if green else "000000")
            if fill:
                c.fill = fill
        if fill:
            p.cell(row, 1).fill = fill
        rows[key] = row
        row += 1

    def prev(key, j):
        return f"{YC[j-1]}{rows[key]}" if j > 0 else "0"

    def r(key, j):
        return f"{YC[j]}{rows[key]}"

    p.cell(row, 1, "Volume").font = BOLD; row += 1
    line("cities", "Cities live at year end", lambda j: f"={Yr('cities', j)}", NUM, green=True)
    line("avgc", "Average cities live in the year", lambda j: f"=({prev('cities', j)}+{r('cities', j)})/2", NUM1)
    line("newc", "New cities launched", lambda j: f"={r('cities', j)}-{prev('cities', j)}", NUM)
    line("rent", "Traveller-paid rentals", lambda j: f"={r('avgc', j)}*{Yr('rpc', j)}*12", NUM)
    line("b2bk", "Airline/insurer kits (B2B)", lambda j: f"={r('rent', j)}*{Yr('b2b', j)}", NUM)
    line("kits", "Kits handed out", lambda j: f"={r('rent', j)}+{r('b2bk', j)}", NUM, bold=True)
    row += 1
    p.cell(row, 1, "Revenue").font = BOLD; row += 1
    line("rrev", "Rentals", lambda j: f"={r('rent', j)}*{PRICE}*{A('days')}")
    line("krev", "Kits kept at full value", lambda j: f"={r('rent', j)}*{A('keep')}*{FULL}")
    line("drev", "Delivery fees", lambda j: f"={r('rent', j)}*{A('dshare')}*{A('dfee')}")
    line("prev", "Kit protection", lambda j: f"={r('rent', j)}*{A('pattach')}*{A('pprice')}")
    line("brev", "Airline and insurer contracts", lambda j: f"={r('b2bk', j)}*{A('b2bprice')}")
    line("srev", "Brand placements", lambda j: f"={r('avgc', j)}*{A('slots')}*{Yr('fill', j)}*{A('slotfee')}")
    line("rev", "Total revenue", lambda j: f"=SUM({YC[j]}{rows['rrev']}:{YC[j]}{rows['srev']})", bold=True, fill=SOFT)
    row += 1
    p.cell(row, 1, "Cost of revenue").font = BOLD; row += 1
    line("ccomm", "Partner commission", lambda j: f"=-({r('rrev', j)}+{r('brev', j)})*{A('comm')}")
    line("cpay", "Payment processing", lambda j: f"=-(({r('rrev', j)}+{r('krev', j)}+{r('drev', j)}+{r('prev', j)})*{A('payp')}+{r('rent', j)}*{A('payf')})")
    line("cleg", "Courier legs", lambda j: f"=-({r('rent', j)}*{A('dshare')}+{r('b2bk', j)}*{A('b2bdel')})*(1+{A('retleg')})*{A('leg')}")
    line("cref", "Cleaning and resealing (network share)", lambda j: f"=-({r('rent', j)}*(1-{A('keep')})+{r('b2bk', j)})*{A('refurb')}*(1-{A('brefurb')})")
    line("cset", "Kept kits — paid to brands", lambda j: f"=-{r('krev', j)}*{A('settle')}")
    line("ccl", "Kit protection claims", lambda j: f"=-{r('prev', j)}*{A('pclaims')}")
    line("gp", "Gross profit", lambda j: f"={r('rev', j)}+SUM({YC[j]}{rows['ccomm']}:{YC[j]}{rows['ccl']})", bold=True, fill=SOFT)
    line("gm", "Gross margin", lambda j: f"=IF({r('rev', j)}=0,0,{r('gp', j)}/{r('rev', j)})", PCT)
    row += 1
    p.cell(row, 1, "Operating costs").font = BOLD; row += 1
    line("oteam", "Team", lambda j: f"=-{Yr('team', j)}*{A('fte')}")
    line("omkt", "Marketing", lambda j: f"=-{r('rev', j)}*{A('mkt')}")
    line("olaunch", "City launches", lambda j: f"=-{r('newc', j)}*{A('launch')}")
    line("otech", "Hosting and tools", lambda j: f"=-12*({A('techbase')}+{A('techcity')}*{r('avgc', j)})")
    line("oga", "General and administrative", lambda j: f"=-{r('rev', j)}*{A('ga')}")
    line("ebitda", "EBITDA", lambda j: f"={r('gp', j)}+SUM({YC[j]}{rows['oteam']}:{YC[j]}{rows['oga']})", bold=True, fill=ACCENT)
    line("em", "EBITDA margin", lambda j: f"=IF({r('rev', j)}=0,0,{r('ebitda', j)}/{r('rev', j)})", PCT)
    line("da", "Depreciation (3-year straight line)", lambda j: "=-(" + "+".join(f"{YC[k]}{rows['newc']}" for k in range(max(0, j - 2), j + 1)) + f")*{A('capex')}/3")
    line("ebit", "EBIT", lambda j: f"={r('ebitda', j)}+{r('da', j)}", bold=True)
    line("cum", "Cumulative EBITDA", lambda j: f"={YC[j-1]}{row}+{r('ebitda', j)}" if j else f"={r('ebitda', j)}")
    row += 1
    p.cell(row, 1, "Memo — value to the storage network (not in the P&L)").font = BOLD; row += 1
    line("xs", "Storage bookings from rescued travellers", lambda j: f"=({r('rent', j)}+{r('b2bk', j)})*{A('xsell')}", NUM)
    line("xv", "Value of those bookings", lambda j: f"={r('xs', j)}*{A('xvalue')}")
    PL[s] = rows
    row += 2

# ── Summary ──────────────────────────────────────────────────────────────────
sm = wb.create_sheet("Summary", 1)
sm["A1"] = "Summary — three scenarios"; sm["A1"].font = H1
sm.column_dimensions["A"].width = 40
for col in "BCDEFG":
    sm.column_dimensions[col].width = 15
def block(title, key, fmt, start):
    header(sm, start, title, 7)
    sm.cell(start, 2, "").fill = HEAD_FILL
    for j, yname in enumerate(YEARS):
        sm.cell(start, 3 + j, yname).font = H2
    for i, s in enumerate(SC):
        r = start + 1 + i
        sm.cell(r, 1, s)
        for j in range(5):
            c = sm.cell(r, 3 + j, f"='P&L'!{YC[j]}{PL[s][key]}")
            c.font = GREEN; c.number_format = fmt
    return start + 1
REV = block("Revenue (€)", "rev", EUR, 3)
EB = block("EBITDA (€)", "ebitda", EUR, 8)
block("EBITDA margin", "em", PCT, 13)
block("Kits handed out", "kits", NUM, 18)
header(sm, 23, "Break-even and totals", 7)
for j, t in enumerate(["First year EBITDA > 0", "5-year revenue (€)", "5-year EBITDA (€)", "Lowest cumulative EBITDA (€)"]):
    sm.cell(23, 3 + j, t).font = H2
for i, s in enumerate(SC):
    r = 24 + i
    rr = PL[s]
    sm.cell(r, 1, s)
    eb = [f"'P&L'!{YC[j]}{rr['ebitda']}" for j in range(5)]
    f = '"Beyond 2031"'
    for j in reversed(range(5)):
        f = f'IF({eb[j]}>0,"{YEARS[j]}",{f})'
    sm.cell(r, 3, "=" + f)
    sm.cell(r, 4, f"=SUM('P&L'!C{rr['rev']}:G{rr['rev']})").number_format = EUR
    sm.cell(r, 5, f"=SUM('P&L'!C{rr['ebitda']}:G{rr['ebitda']})").number_format = EUR
    sm.cell(r, 6, f"=MIN('P&L'!C{rr['cum']}:G{rr['cum']})").number_format = EUR
    for c in range(3, 7):
        sm.cell(r, c).font = GREEN
sm["A28"] = "Lowest cumulative EBITDA is the deepest the vertical goes before paying back — roughly the funding it needs."
sm["A28"].font = Font(name=F, italic=True, color="666666")

from openpyxl.chart.series import SeriesLabel
ch = BarChart(); ch.type = "col"; ch.title = "EBITDA by scenario (€)"
for i, s in enumerate(SC):
    ref = Reference(sm, min_col=3, max_col=7, min_row=EB + i, max_row=EB + i)
    ch.add_data(ref, from_rows=True, titles_from_data=False)
    ch.series[-1].tx = SeriesLabel(v=s)
ch.set_categories(Reference(sm, min_col=3, max_col=7, min_row=8, max_row=8))
ch.height, ch.width = 8, 18
ch.roundedCorners = False
ch.legend.overlay = False
ch.title.overlay = False
ch.x_axis.delete = False; ch.y_axis.delete = False
sm.add_chart(ch, "A30")
lc = LineChart(); lc.title = "Revenue by scenario (€)"
for i, s in enumerate(SC):
    lc.add_data(Reference(sm, min_col=3, max_col=7, min_row=REV + i, max_row=REV + i), from_rows=True, titles_from_data=False)
    lc.series[-1].tx = SeriesLabel(v=s)
lc.set_categories(Reference(sm, min_col=3, max_col=7, min_row=3, max_row=3))
lc.height, lc.width = 8, 18
lc.roundedCorners = False; lc.legend.overlay = False; lc.title.overlay = False
lc.x_axis.delete = False; lc.y_axis.delete = False
sm.add_chart(lc, "E30")

# ── Item lifecycle ───────────────────────────────────────────────────────────
lc_ws = wb.create_sheet("Item lifecycle")
lc_ws["A1"] = "Item lifecycle — how long a piece lasts, how often it works, what it earns"; lc_ws["A1"].font = H1
lc_ws["A2"] = "Per item type, Base scenario rental length. Blue = input (assumption until the pilot measures it); black = formula."
lc_ws["A2"].font = Font(name=F, italic=True, color="666666")
lc_ws.column_dimensions["A"].width = 52
for col in "BCDEFG":
    lc_ws.column_dimensions[col].width = 15
items = ["T-shirt / top", "Trousers", "Knit / hoodie", "Outerwear", "Shoes", "Bag / case"]
header(lc_ws, 4, "Inputs", 7)
for j, t in enumerate(items):
    lc_ws.cell(4, 2 + j, t).font = H2
LIN = [
    ("Wholesale cost to the brand (€)", [6, 14, 16, 35, 28, 30], EUR2, "Assumption; brands supply under contract, so this is the brand's cost, not the network's."),
    ("Rental cycles before retirement", [15, 20, 20, 30, 10, 60], NUM, "Assumption: industrial washing wears cotton faster than outerwear; shoes retire soonest for hygiene."),
    ("Days out per rental", [None] * 6, NUM1, "Equals the scenario's average rental length (Base)."),
    ("Days back to shelf (return, clean, reseal, restock)", [3, 3, 4, 5, 3, 2], NUM1, "Assumption; done by service partners."),
    ("Days on the shelf before the next rental (idle)", [6, 6, 6, 8, 8, 6], NUM1, "Assumption; falls as demand per location grows."),
    ("Share kept by the traveller per rental", [None] * 6, PCT, "Equals the scenario's keep rate (Base); kept pieces are paid at full value."),
    ("Share lost or written off per rental", [0.01, 0.01, 0.01, 0.01, 0.02, 0.005], PCT, "Assumption: damage beyond repair, missing pieces."),
    ("Share of the kit's rental revenue this item carries", [0.12, 0.15, 0.15, 0.22, 0.20, 0.16], PCT, "Assumption: rough share of a Comfort kit's price by item."),
]
for i, (lab, vals, fmt, note) in enumerate(LIN):
    r = 5 + i
    lc_ws.cell(r, 1, lab)
    for j, v in enumerate(vals):
        col = L(2 + j)
        if lab.startswith("Days out"):
            cell = lc_ws.cell(r, 2 + j, f"=Assumptions!$D${R['days']}"); cell.font = GREEN
        elif lab.startswith("Share kept"):
            cell = lc_ws.cell(r, 2 + j, f"=Assumptions!$D${R['keep']}"); cell.font = GREEN
        else:
            cell = lc_ws.cell(r, 2 + j, v); cell.font = BLUE
        cell.number_format = fmt
    lc_ws.cell(r, 8, note).font = Font(name=F, color="666666")
lc_ws.column_dimensions["H"].width = 70
# rows: 5 cost, 6 cycles, 7 days out, 8 back, 9 idle, 10 kept, 11 lost, 12 revenue share
header(lc_ws, 14, "Results", 7)
for j, t in enumerate(items):
    lc_ws.cell(14, 2 + j, t).font = H2
RES = [
    ("Days per cycle (out + back + idle)", lambda c: f"={c}7+{c}8+{c}9", NUM1),
    ("Utilisation — share of its life out with a traveller", lambda c: f"=IF({c}15=0,0,{c}7/{c}15)", PCT),
    ("Chance a piece leaves the pool each rental (kept + lost)", lambda c: f"={c}10+{c}11", PCT),
    ("Expected rentals in its life (wear-out or leaving the pool)", lambda c: f"=IF({c}17=0,{c}6,MIN({c}6,(1-(1-{c}17)^{c}6)/{c}17))", NUM1),
    ("Expected life in days", lambda c: f"={c}18*{c}15", NUM),
    ("Rental revenue this item earns per rental (€)", lambda c: f"={c}12*'Unit economics'!$C$4*Assumptions!$D${R['days']}", EUR2),
    ("Lifetime rental revenue (€)", lambda c: f"={c}18*{c}20", EUR2),
    ("Lifetime revenue ÷ wholesale cost", lambda c: f"=IF({c}5=0,0,{c}21/{c}5)", '0.0"x"'),
    ("Cleaning cost over its life (network share, €)", lambda c: f"={c}18*Assumptions!$D${R['refurb']}*(1-Assumptions!$D${R['brefurb']})*{c}12", EUR2),
    ("Loss to write off per piece (lost share × cost, €)", lambda c: f"={c}18*{c}11*{c}5", EUR2),
]
for i, (lab, fn, fmt) in enumerate(RES):
    r = 15 + i
    lc_ws.cell(r, 1, lab).font = BOLD if lab.startswith(("Utilisation", "Expected rentals", "Lifetime revenue")) else Font(name=F)
    for j in range(6):
        c = L(2 + j)
        cell = lc_ws.cell(r, 2 + j, fn(c)); cell.number_format = fmt
lc_ws["A26"] = ("Reading: utilisation is low on purpose — kits wait near where people need them, so most of an item's life is shelf time. "
                "Each piece still earns many times its wholesale cost before it retires, and when it retires it goes to charity or recycling.")
lc_ws["A26"].font = Font(name=F, italic=True, color="666666")

# ── Market check ─────────────────────────────────────────────────────────────
m = wb.create_sheet("Market check")
m["A1"] = "Market check — are the volumes plausible?"; m["A1"].font = H1
m.column_dimensions["A"].width = 58
for col in "BCDE":
    m.column_dimensions[col].width = 16
m["A3"] = "Mishandled bags worldwide, 2025"; m["B3"] = 24_000_000; m["B3"].font = BLUE; m["B3"].number_format = NUM
m["C3"] = "Source: SITA Baggage IT Insights 2026 (4.9 per 1,000 passengers)."
m["A4"] = "Non-airline losses (theft, scams, water, trains) as a multiple of airline cases"; m["B4"] = 0.5; m["B4"].font = BLUE; m["B4"].fill = KEY; m["B4"].number_format = "0.00x"
m["C4"] = "Assumption — nobody counts these well; shown only as an upside."
m["A5"] = "Addressable incidents per year"; m["B5"] = "=B3*(1+B4)"; m["B5"].number_format = NUM
header(m, 7, "Kits handed out in 2031 as a share of…", 5)
m["B7"], m["C7"] = "Kits 2031", "…airline bags"; m["D7"] = "…all incidents"
for c in "BCD":
    m[f"{c}7"].font = H2
for i, s in enumerate(SC):
    r = 8 + i
    m.cell(r, 1, s)
    m.cell(r, 2, f"='P&L'!G{PL[s]['kits']}").number_format = NUM
    m.cell(r, 2).font = GREEN
    m.cell(r, 3, f"=B{r}/$B$3").number_format = '0.00%'
    m.cell(r, 4, f"=B{r}/$B$5").number_format = '0.00%'
m["A12"] = "Reading: even the Ambitious case serves a small fraction of airline-mishandled bags alone — the volumes do not depend on capturing the market, only on a few cities and a few contracts."
m["A12"].font = Font(name=F, italic=True, color="666666")

header(m, 14, "The network's lens — one point of luggage-storage share", 5)
m["A15"] = "Global luggage-storage market (bookings per year, €)"; m["B15"] = 1_000_000_000; m["B15"].font = BLUE; m["B15"].fill = KEY; m["B15"].number_format = EUR
m["C15"] = "Rough order of magnitude; third-party estimates vary widely — replace with the network's own figure."
m["A16"] = "Extra share gained through the vertical"; m["B16"] = 0.01; m["B16"].font = BLUE; m["B16"].number_format = PCT
m["A17"] = "Extra storage bookings per year (€)"; m["B17"] = "=B15*B16"; m["B17"].number_format = EUR

for ws in wb.worksheets:
    font_all(ws)
    ws.sheet_view.showGridLines = False
wb.save(OUT)
print("saved", os.path.abspath(OUT))
