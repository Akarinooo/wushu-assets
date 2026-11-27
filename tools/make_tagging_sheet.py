#!/usr/bin/env python3
"""Build the 1 Dec 2026 tagging sheet (HTML) and the seed CSV from the club workbook.

Usage: python tools/make_tagging_sheet.py "<workbook.xlsx>" out/

Reads the workbook read-only. Writes out/tagging_sheet.html, out/seed.csv and out/safety.csv.
Never commit the workbook or anything in out/ (the repo is public).
"""
import csv
import datetime
import html
import json
import re
import sys
from pathlib import Path

import openpyxl

HERE = Path(__file__).resolve().parent
TAG_PREFIX = "SSU-WUSH-"
TAG_RE = re.compile(r"^SSU-WUSH-\d{2}-\d{3}(-SF)?$")
# Blocks after the COSTUMES row that are equipment, not costumes.
EQUIPMENT_NAMES = {"carpet", "velcro"}
# Typos in the workbook that would make names fail to match.
NAME_FIXES = {"Chreographed": "Choreographed"}
FOUND_ROWS = 15

CSV_COLUMNS = [
    "row_kind", "type_name", "section", "unit", "tag", "loanability", "price_text",
    "first_inventory", "storage", "purpose", "old_remark", "result", "condition",
    "parts_missing", "notes", "disposal_date", "disposal_reason", "count",
]
# Safety tab header as shown in the workbook (B1:J1), without the line breaks.
SAFETY_HEADER = [
    "Item", "Quantity", "Contents/Remarks", "Date of First Inventory", "Asset Identification No.",
    "Vendor/Brand/Product Model No.", "Approximate Price", "Storage Location", "Purpose",
]


def clean(v):
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    return re.sub(r"\s+", " ", str(v)).strip()


def fix_name(name):
    for bad, good in NAME_FIXES.items():
        name = name.replace(bad, good)
    return name


def merged_value(ws, row, col):
    """Cell value, resolving merged ranges to their top-left cell."""
    for rng in ws.merged_cells.ranges:
        if rng.min_row <= row <= rng.max_row and rng.min_col <= col <= rng.max_col:
            return ws.cell(rng.min_row, rng.min_col).value
    return ws.cell(row, col).value


def short_tag(tag):
    return tag[len(TAG_PREFIX):] if tag.startswith(TAG_PREFIX) else tag


# ---------------------------------------------------------------- reading

def read_assets(ws):
    """Return list of blocks: {name, section, unit, meta..., tags[]} in workbook order."""
    blocks = []
    cur = None
    in_costumes = False
    for r in range(2, ws.max_row + 1):
        a = ws.cell(r, 1).value
        if isinstance(a, str) and a.strip().upper() == "COSTUMES":
            in_costumes = True
            cur = None
            continue
        c = ws.cell(r, 3).value
        g = clean(ws.cell(r, 7).value)
        if c is not None and clean(c):
            name = fix_name(clean(c))
            qty_raw = ws.cell(r, 4).value
            qty_text = clean(qty_raw)
            if in_costumes and name.lower() not in EQUIPMENT_NAMES:
                section, unit = "costumes", "set"
            else:
                section = "equipment" if in_costumes else "weapons"
                unit = "piece"
            if "pair" in qty_text.lower():
                unit = "pair"
            m = re.match(r"\d+", qty_text)
            cur = {
                "name": name,
                "section": section,
                "unit": unit,
                "quantity": int(m.group()) if m else None,
                "quantity_text": qty_text,
                "loanability": clean(merged_value(ws, r, 2)),
                "remark": clean(merged_value(ws, r, 5)),
                "first_inventory": clean(merged_value(ws, r, 6)),
                "price": clean(merged_value(ws, r, 9)),
                "storage": clean(merged_value(ws, r, 10)),
                "purpose": clean(merged_value(ws, r, 11)),
                "tags": [],
            }
            blocks.append(cur)
        if g:
            if cur is None:
                raise SystemExit(f"Assets row {r}: tag {g} outside any block")
            if not TAG_RE.match(g):
                print(f"WARNING: Assets row {r}: odd tag format {g!r}", file=sys.stderr)
            cur["tags"].append(g)
    return blocks


def read_disposal(ws):
    rows = []
    for r in range(2, ws.max_row + 1):
        tag = clean(ws.cell(r, 6).value)
        if not tag:
            continue
        rows.append({
            "tag": tag,
            "type_name": fix_name(clean(merged_value(ws, r, 1))),
            "remark": clean(merged_value(ws, r, 3)),
            "first_inventory": clean(merged_value(ws, r, 4)),
            "disposal_date": clean(merged_value(ws, r, 5)),
            "price": clean(merged_value(ws, r, 8)),
            "storage": clean(merged_value(ws, r, 9)),
            "reason": clean(merged_value(ws, r, 10)),
        })
        # Rows of one disposal group often have only the tag filled (cells not merged):
        # inherit the group's values from the row above when this row has no item name.
        if len(rows) > 1 and not clean(ws.cell(r, 1).value):
            prev = rows[-2]
            for k in ("type_name", "remark", "first_inventory", "disposal_date", "price", "storage", "reason"):
                if not rows[-1][k]:
                    rows[-1][k] = prev[k]
    return rows


def read_aem(wb, sheet):
    out = []
    if sheet not in wb.sheetnames:
        print(f"WARNING: sheet {sheet!r} not found", file=sys.stderr)
        return out
    ws = wb[sheet]
    for r in range(2, ws.max_row + 1):
        item = clean(ws.cell(r, 2).value)
        if not item:
            continue
        cat = clean(ws.cell(r, 8).value)
        if cat.lower() == "safety":
            continue
        out.append({"item": item, "qty": clean(ws.cell(r, 3).value), "category": cat, "sheet": sheet})
    return out


# ---------------------------------------------------------------- seed CSV

def build_seed(blocks, pending, disposed, reserved):
    pending_tags = {t for p in pending for t in p["tags"]}
    by_name = {b["name"].lower(): b for b in blocks}
    rows = []

    def row(kind, **kw):
        d = {c: "" for c in CSV_COLUMNS}
        d["row_kind"] = kind
        d.update(kw)
        return d

    for b in blocks:
        for t in b["tags"]:
            if t in pending_tags:
                continue
            rows.append(row(
                "listed", type_name=b["name"], section=b["section"], unit=b["unit"], tag=t,
                loanability=b["loanability"], price_text=b["price"],
                first_inventory=b["first_inventory"], storage=b["storage"],
                purpose=b["purpose"], old_remark=b["remark"]))
    seen = set()
    for p in pending:
        b = by_name.get(p["type_hint"].lower())
        for t in p["tags"]:
            if t in seen:
                continue
            seen.add(t)
            d = row("pending_disposal", type_name=p["type_hint"], tag=t, notes=p.get("note", ""))
            if b:
                d.update(section=b["section"], unit=b["unit"], loanability=b["loanability"],
                         price_text=b["price"], first_inventory=b["first_inventory"],
                         storage=b["storage"], purpose=b["purpose"], old_remark=b["remark"])
            rows.append(d)
    for x in disposed:
        b = by_name.get(x["type_name"].lower())
        rows.append(row(
            "disposed", type_name=x["type_name"],
            section=b["section"] if b else "weapons", unit=b["unit"] if b else "piece",
            tag=x["tag"], price_text=x["price"], first_inventory=x["first_inventory"],
            storage=x["storage"], old_remark=x["remark"],
            disposal_date=x["disposal_date"], disposal_reason=x["reason"]))
    for t in reserved:
        rows.append(row("reserved", tag=t))
    for _ in range(FOUND_ROWS):
        rows.append(row("found_not_listed"))
    return rows


# ---------------------------------------------------------------- Safety CSV

def safety_text(cell):
    """A cell as the sheet shows it: dates dd/mm/yyyy, whole numbers without .0."""
    v = cell.value
    if v is None:
        return ""
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%d/%m/%Y")
    if isinstance(v, bool):
        return "TRUE" if v else "FALSE"
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return re.sub(r"\s+", " ", str(v)).strip()


def read_safety(ws):
    """Safety tab B1:J<last row with data>. Merged cells: value on the first row, later rows blank
    (openpyxl already returns None for the non-top-left cells of a merge)."""
    got = [clean(ws.cell(1, c).value) for c in range(2, 11)]
    if [g.replace(" ", "") for g in got] != [h.replace(" ", "") for h in SAFETY_HEADER]:
        print(f"WARNING: Safety header differs from the expected one: {got}", file=sys.stderr)
    last = 1
    for r in range(2, ws.max_row + 1):
        if any(ws.cell(r, c).value not in (None, "") for c in range(2, 11)):
            last = r
    rows = [SAFETY_HEADER[:]]
    for r in range(2, last + 1):
        rows.append([safety_text(ws.cell(r, c)) for c in range(2, 11)])
    return rows


# ---------------------------------------------------------------- HTML

CSS = """
@page { size: A4 portrait; margin: 12mm; }
* { box-sizing: border-box; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; line-height: 1.35;
  color: #000; background: #fff; margin: 0; padding: 0 4px; }
h1 { font-size: 20pt; margin: 0 0 6px; }
h2 { font-size: 14pt; margin: 18px 0 6px; border-bottom: 2px solid #000; padding-bottom: 2px; }
h3 { font-size: 13pt; margin: 0 0 2px; }
ol, ul { margin: 4px 0 8px 20px; padding: 0; }
li { margin: 2px 0; }
.box { border: 2px solid #000; padding: 8px 12px; margin: 12px 0; break-inside: avoid; }
.box h2 { border: 0; margin-top: 0; }
.type { margin: 14px 0; break-inside: avoid; page-break-inside: avoid; }
.meta { font-size: 11pt; margin: 0 0 4px; }
table { border-collapse: collapse; width: 100%; margin: 4px 0; }
th, td { border: 1px solid #000; padding: 4px 6px; text-align: left; vertical-align: middle; }
th { font-size: 10.5pt; background: #fff; }
tr { break-inside: avoid; page-break-inside: avoid; }
td.tag { font-family: "Courier New", Courier, monospace; font-size: 17pt; font-weight: bold; white-space: nowrap; width: 90px; }
td.tick, th.tick { width: 96px; white-space: nowrap; text-align: center; }
td.parts { width: 110px; }
td.notes { min-width: 150px; }
td.blank { height: 34px; }
.cb { display: inline-block; width: 16px; height: 16px; border: 2px solid #000; vertical-align: middle; }
.counted { margin: 6px 0; font-size: 12pt; }
.sub { margin: 8px 0 0; font-weight: bold; }
.sub small { font-weight: normal; }
.small { font-size: 10.5pt; }
.signoff { margin-top: 26px; font-size: 12pt; break-inside: avoid; }
.line { display: inline-block; border-bottom: 1px solid #000; min-width: 160px; height: 1em; }
.line.short { min-width: 60px; }
"""

BOX = '<span class="cb"></span>'


def e(s):
    return html.escape(str(s), quote=True)


def meta_line(b):
    parts = [f"Unit: {b['unit']}", f"On list: {len(b['tags_listed'])}"]
    if b["quantity"] is not None and b["quantity"] != len(b["tags_listed"]):
        parts.append(f"Asset list quantity: {e(b['quantity_text'])}")
    if b["remark"] and b["remark"] != "-":
        parts.append(f"Old remark: {e(b['remark'])}")
    return " &middot; ".join(parts)


def render_block(b, pending_for):
    costume = b["section"] == "costumes"
    h = ['<section class="type">']
    h.append(f"<h3>{e(b['name'])}</h3>")
    h.append(f'<p class="meta">{meta_line(b)}</p>')
    if b["tags_listed"]:
        h.append("<table><tr><th>Number</th><th class=\"tick\">Written on</th>"
                 "<th class=\"tick\">Damaged</th>"
                 + ("<th>Parts missing</th>" if costume else "")
                 + "<th>Notes</th></tr>")
        for t in b["tags_listed"]:
            h.append(f'<tr><td class="tag">{e(short_tag(t))}</td><td class="tick">{BOX}</td>'
                     f'<td class="tick">{BOX}</td>'
                     + ('<td class="parts"></td>' if costume else "")
                     + '<td class="notes"></td></tr>')
        h.append("</table>")
    else:
        h.append("<p class=\"meta\">No numbers listed on the asset list for this type.</p>")
    h.append('<p class="counted">Counted: <span class="line short"></span></p>')
    if pending_for:
        h.append('<p class="sub">Pending disposal <small>(only if still in the store; keep apart)</small></p>')
        h.append('<table><tr><th>Number</th><th class="tick">Still here</th><th class="tick">Gone</th><th>Notes</th></tr>')
        for t, note in pending_for:
            h.append(f'<tr><td class="tag">{e(short_tag(t))}</td><td class="tick">{BOX}</td>'
                     f'<td class="tick">{BOX}</td><td class="notes small">{e(note)}</td></tr>')
        h.append("</table>")
    h.append("</section>")
    return "\n".join(h)


def build_html(blocks, pending, known, aem, seed_counts):
    pending_tags = {t for p in pending for t in p["tags"]}
    by_name = {b["name"].lower(): b for b in blocks}
    for b in blocks:
        b["tags_listed"] = [t for t in b["tags"] if t not in pending_tags]

    pend_by_block = {}
    orphans = []
    for p in pending:
        b = by_name.get(p["type_hint"].lower())
        entries = [(t, p.get("note", "")) for t in p["tags"]]
        if b:
            pend_by_block.setdefault(b["name"], []).extend(entries)
        else:
            orphans.append((p["type_hint"], entries))

    out = ['<!doctype html>', '<html lang="en"><head><meta charset="utf-8">',
           '<meta name="viewport" content="width=device-width, initial-scale=1">',
           '<title>SMU Wushu tagging day, 1 Dec 2026</title>',
           f"<style>{CSS}</style></head><body>",
           "<h1>SMU Wushu tagging day, 1 Dec 2026</h1>",
           "<h2>How to do it</h2>", "<ol>",
           "<li>Gather each type together. Ask in the group chat first for anything that is on loan.</li>",
           "<li>Sort competition (gui ding) weapons from training weapons.</li>",
           "<li>Count the items of the type.</li>",
           "<li>Write the listed numbers on with the paint marker, in any order, where the number can be read "
           "without taking anything apart: pommel end, under the guard, near the butt cap. Costumes: on the inside label. "
           "Carpets: on an underside corner.</li>",
           "<li>Tick &ldquo;Written on&rdquo; for each number you write.</li>",
           "<li>More items than numbers: write the extra items in &ldquo;Found, not listed&rdquo; at the end.</li>",
           "<li>Fewer items than numbers: the leftover numbers are missing. Leave them unticked.</li>",
           "<li>Never write a number from a &ldquo;Pending disposal&rdquo; list on a working item. "
           "Do not invent numbers.</li>",
           "<li>Photograph each type laid out.</li>", "</ol>"]

    reserved = known.get("reserved_tags", [])
    if reserved:
        out.append('<p class="small">Numbers never to use again: '
                   + ", ".join(e(short_tag(t)) for t in reserved) + ".</p>")

    out.append('<div class="box"><h2>Check on the day</h2><ul>')
    for c in known.get("checks", []):
        out.append(f"<li>{e(c)}</li>")
    out.append("</ul></div>")

    for section, title in (("weapons", "Weapons"), ("costumes", "Costumes"), ("equipment", "Equipment")):
        bs = [b for b in blocks if b["section"] == section]
        if not bs:
            continue
        out.append(f"<h2>{title}</h2>")
        for b in bs:
            out.append(render_block(b, pend_by_block.get(b["name"])))
    for name, entries in orphans:
        out.append('<section class="type">')
        out.append(f"<h3>{e(name)}</h3>")
        out.append('<p class="sub">Pending disposal <small>(only if still in the store; keep apart)</small></p>')
        out.append('<table><tr><th>Number</th><th class="tick">Still here</th><th class="tick">Gone</th><th>Notes</th></tr>')
        for t, note in entries:
            out.append(f'<tr><td class="tag">{e(short_tag(t))}</td><td class="tick">{BOX}</td>'
                       f'<td class="tick">{BOX}</td><td class="notes small">{e(note)}</td></tr>')
        out.append("</table></section>")

    out.append("<h2>Possibly new or unlisted</h2>")
    out.append('<p class="small">Look for these. They may exist but have no number yet.</p>')
    out.append('<table><tr><th>Item</th><th class="tick">Found</th><th>Count</th></tr>')
    for a in aem:
        label = f"{a['item']} x{a['qty']} ({a['sheet']})" if a["qty"] else f"{a['item']} ({a['sheet']})"
        out.append(f'<tr><td>{e(label)}</td><td class="tick">{BOX}</td><td class="notes">Count: <span class="line short"></span></td></tr>')
    for u in known.get("possibly_unlisted", []):
        out.append(f'<tr><td><b>{e(u["type_hint"])}</b><br><span class="small">{e(u.get("note", ""))}</span></td>'
                   f'<td class="tick">{BOX}</td><td class="notes">Count: <span class="line short"></span></td></tr>')
    out.append("</table>")

    out.append("<h2>Found, not listed</h2>")
    out.append('<p class="small">Items with no number on the list. Do not write a number on them.</p>')
    out.append("<table><tr><th>Type</th><th>Count</th><th>Condition</th><th>Notes</th></tr>")
    for _ in range(FOUND_ROWS):
        out.append('<tr><td class="blank"></td><td class="blank" style="width:60px"></td>'
                   '<td class="blank" style="width:110px"></td><td class="blank"></td></tr>')
    out.append("</table>")

    out.append('<div class="signoff">Checked by: <span class="line"></span> &nbsp; '
               'Date: <span class="line"></span></div>')
    out.append("</body></html>")
    return "\n".join(out)


# ---------------------------------------------------------------- main

def main(argv):
    if len(argv) != 3:
        print(__doc__)
        return 2
    wb_path, out_dir = Path(argv[1]), Path(argv[2])
    known = json.loads((HERE / "known_state.json").read_text(encoding="utf-8"))
    wb = openpyxl.load_workbook(wb_path, data_only=False)

    blocks = read_assets(wb["Assets"])
    disposed = read_disposal(wb["Disposal"])
    aem = read_aem(wb, "2026 AEM1") + read_aem(wb, "2026 AEM2")
    pending = known.get("pending_disposal_2026", [])

    all_listed = [t for b in blocks for t in b["tags"]]
    for p in pending:
        for t in p["tags"]:
            if not TAG_RE.match(t):
                raise SystemExit(f"known_state: bad tag {t}")
    clash = set(known.get("reserved_tags", [])) & set(all_listed)
    if clash:
        print(f"WARNING: reserved tags appear on Assets: {sorted(clash)}", file=sys.stderr)
    dup = {t for t in all_listed if all_listed.count(t) > 1}
    if dup:
        print(f"WARNING: duplicate tags on Assets: {sorted(dup)}", file=sys.stderr)

    reserved = known.get("reserved_tags", [])
    for t in reserved:
        if not TAG_RE.match(t):
            raise SystemExit(f"known_state: bad reserved tag {t}")
    disposed_tags = [x["tag"] for x in disposed]
    clash = set(reserved) & set(disposed_tags)
    if clash:
        print(f"WARNING: reserved tags appear on Disposal: {sorted(clash)}", file=sys.stderr)
    seed = build_seed(blocks, pending, disposed, reserved)
    safety = read_safety(wb["Safety"])
    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / "seed.csv", "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_COLUMNS)
        w.writeheader()
        w.writerows(seed)
    with open(out_dir / "safety.csv", "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows(safety)

    counts = {}
    for r in seed:
        counts[r["row_kind"]] = counts.get(r["row_kind"], 0) + 1
    page = build_html(blocks, pending, known, aem, counts)
    (out_dir / "tagging_sheet.html").write_text(page, encoding="utf-8")

    print(f"Blocks: {len(blocks)}; tags on Assets: {len(all_listed)}")
    print("seed.csv rows: " + ", ".join(f"{k}={v}" for k, v in counts.items()) + f", total={len(seed)}")
    print(f"AEM lines (non-safety): {len(aem)}")
    print(f"safety.csv rows: {len(safety) - 1} (plus header)")
    print(f"Wrote {out_dir / 'tagging_sheet.html'}, {out_dir / 'seed.csv'} and {out_dir / 'safety.csv'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
