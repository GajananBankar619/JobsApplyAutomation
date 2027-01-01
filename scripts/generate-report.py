import json, os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from datetime import datetime

script_dir = os.path.dirname(os.path.abspath(__file__))
project_root = os.path.dirname(script_dir)
data_path = os.path.join(project_root, 'data', 'applications.json')

with open(data_path, 'r', encoding='utf-8') as f:
    apps = json.load(f)

wb = Workbook()

# -- Sheet 1: All Applications --
ws = wb.active
ws.title = 'All Applications'

headers = ['Job ID', 'Source', 'Title', 'Company', 'Location', 'Salary', 'Experience',
           'Match Score', 'Matched Skills', 'Missing Skills', 'Status',
           'Apply Type', 'Failure Reason', 'Applied At', 'Scraped At', 'URL']

header_font = Font(bold=True, color='FFFFFF', size=11)
header_fill = PatternFill(start_color='4472C4', end_color='4472C4', fill_type='solid')
thin_border = Border(
    left=Side(style='thin'), right=Side(style='thin'),
    top=Side(style='thin'), bottom=Side(style='thin')
)

for col, h in enumerate(headers, 1):
    cell = ws.cell(row=1, column=col, value=h)
    cell.font = header_font
    cell.fill = header_fill
    cell.alignment = Alignment(horizontal='center')
    cell.border = thin_border

status_colors = {
    'applied': PatternFill(start_color='C6EFCE', end_color='C6EFCE', fill_type='solid'),
    'matched': PatternFill(start_color='BDD7EE', end_color='BDD7EE', fill_type='solid'),
    'scraped': PatternFill(start_color='F2F2F2', end_color='F2F2F2', fill_type='solid'),
    'failed': PatternFill(start_color='FFC7CE', end_color='FFC7CE', fill_type='solid'),
    'skipped': PatternFill(start_color='FFE699', end_color='FFE699', fill_type='solid'),
}

for i, app in enumerate(apps, 2):
    error_raw = app.get('error', '') or ''
    error_short = error_raw.split('\n')[0][:120] if error_raw else ''
    row = [
        app.get('jobId', ''),
        app.get('source', ''),
        app.get('title', ''),
        app.get('company', ''),
        app.get('location', ''),
        app.get('salary', ''),
        app.get('experience', ''),
        app.get('matchScore', 0),
        ', '.join(app.get('matchedSkills', [])),
        ', '.join(app.get('missingSkills', [])),
        app.get('status', ''),
        app.get('applyFlowType', '') or '',
        error_short,
        app.get('appliedAt', ''),
        app.get('scrapedAt', ''),
        app.get('url', ''),
    ]
    for col, val in enumerate(row, 1):
        cell = ws.cell(row=i, column=col, value=val)
        cell.border = thin_border
        if col == 16 and val:
            cell.hyperlink = val
            cell.font = Font(color='0563C1', underline='single')
    status = app.get('status', '')
    if status in status_colors:
        ws.cell(row=i, column=11).fill = status_colors[status]
    if error_short:
        ws.cell(row=i, column=13).fill = PatternFill(start_color='FFC7CE', end_color='FFC7CE', fill_type='solid')

for col in range(1, len(headers) + 1):
    max_len = len(str(headers[col-1]))
    for row in range(2, min(len(apps) + 2, 50)):
        val = ws.cell(row=row, column=col).value
        if val:
            max_len = max(max_len, min(len(str(val)), 40))
    ws.column_dimensions[get_column_letter(col)].width = max_len + 2

ws.auto_filter.ref = f'A1:{get_column_letter(len(headers))}{len(apps)+1}'
ws.freeze_panes = 'A2'

# -- Sheet 2: Summary --
ws2 = wb.create_sheet('Summary')
ws2.cell(row=1, column=1, value='Job Application Report').font = Font(bold=True, size=14)
ws2.cell(row=2, column=1, value=f'Generated: {datetime.now().strftime("%Y-%m-%d %H:%M")}')

ws2.cell(row=4, column=1, value='By Source').font = Font(bold=True, size=12)
source_headers = ['Source', 'Total', 'Scraped', 'Matched', 'Applied', 'Skipped', 'Failed']
for col, h in enumerate(source_headers, 1):
    cell = ws2.cell(row=5, column=col, value=h)
    cell.font = header_font
    cell.fill = header_fill
    cell.border = thin_border

for row_idx, source in enumerate(['naukri', 'linkedin'], 6):
    source_apps = [a for a in apps if a.get('source') == source]
    vals = [
        source.capitalize(),
        len(source_apps),
        len([a for a in source_apps if a.get('status') == 'scraped']),
        len([a for a in source_apps if a.get('status') == 'matched']),
        len([a for a in source_apps if a.get('status') == 'applied']),
        len([a for a in source_apps if a.get('status') == 'skipped']),
        len([a for a in source_apps if a.get('status') == 'failed']),
    ]
    for col, val in enumerate(vals, 1):
        cell = ws2.cell(row=row_idx, column=col, value=val)
        cell.border = thin_border

total_row = 8
ws2.cell(row=total_row, column=1, value='Total').font = Font(bold=True)
ws2.cell(row=total_row, column=1).border = thin_border
for col in range(2, 8):
    cell = ws2.cell(row=total_row, column=col)
    cell.value = sum(ws2.cell(row=r, column=col).value or 0 for r in [6, 7])
    cell.font = Font(bold=True)
    cell.border = thin_border

today = datetime.now().strftime('%Y-%m-%d')
today_apps = [a for a in apps if a.get('appliedAt', '') and a['appliedAt'].startswith(today)]
ws2.cell(row=10, column=1, value="Today's Applications").font = Font(bold=True, size=12)
ws2.cell(row=11, column=1, value=f'Applied Today: {len(today_apps)}')

if today_apps:
    for col, h in enumerate(['Title', 'Company', 'Source', 'Score'], 1):
        cell = ws2.cell(row=12, column=col, value=h)
        cell.font = header_font
        cell.fill = header_fill
        cell.border = thin_border
    for i, a in enumerate(today_apps, 13):
        ws2.cell(row=i, column=1, value=a.get('title', '')).border = thin_border
        ws2.cell(row=i, column=2, value=a.get('company', '')).border = thin_border
        ws2.cell(row=i, column=3, value=a.get('source', '')).border = thin_border
        ws2.cell(row=i, column=4, value=a.get('matchScore', 0)).border = thin_border

for col in range(1, 8):
    ws2.column_dimensions[get_column_letter(col)].width = 18

# -- Daily Sheets: one per day that had activity --
from collections import defaultdict

daily_apps = defaultdict(list)
for a in apps:
    date_str = a.get('appliedAt') or a.get('scrapedAt') or ''
    if date_str:
        day = date_str[:10]
        daily_apps[day].append(a)

day_headers = ['Source', 'Title', 'Company', 'Location', 'Score', 'Status', 'Apply Type', 'Failure Reason', 'URL']

for day in sorted(daily_apps.keys(), reverse=True):
    day_items = daily_apps[day]
    sheet_name = day  # e.g. "2026-12-22"
    ws_day = wb.create_sheet(sheet_name)

    applied = [a for a in day_items if a.get('status') == 'applied']
    scraped = [a for a in day_items if a.get('status') == 'scraped']
    matched = [a for a in day_items if a.get('status') == 'matched']
    failed = [a for a in day_items if a.get('status') == 'failed']
    skipped = [a for a in day_items if a.get('status') == 'skipped']

    ws_day.cell(row=1, column=1, value=f'Run: {day}').font = Font(bold=True, size=14)
    ws_day.cell(row=2, column=1, value=f'Applied: {len(applied)}  |  Scraped: {len(scraped)}  |  Matched: {len(matched)}  |  Failed: {len(failed)}  |  Skipped: {len(skipped)}  |  Total: {len(day_items)}')

    for col, h in enumerate(day_headers, 1):
        cell = ws_day.cell(row=4, column=col, value=h)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal='center')
        cell.border = thin_border

    for i, a in enumerate(day_items, 5):
        error_raw = a.get('error', '') or ''
        error_short = error_raw.split('\n')[0][:120] if error_raw else ''
        vals = [
            a.get('source', ''),
            a.get('title', ''),
            a.get('company', ''),
            a.get('location', ''),
            a.get('matchScore', 0),
            a.get('status', ''),
            a.get('applyFlowType', '') or '',
            error_short,
            a.get('url', ''),
        ]
        for col, val in enumerate(vals, 1):
            cell = ws_day.cell(row=i, column=col, value=val)
            cell.border = thin_border
            if col == 9 and val:
                cell.hyperlink = val
                cell.font = Font(color='0563C1', underline='single')
        status = a.get('status', '')
        if status in status_colors:
            ws_day.cell(row=i, column=6).fill = status_colors[status]
        if error_short:
            ws_day.cell(row=i, column=8).fill = PatternFill(start_color='FFC7CE', end_color='FFC7CE', fill_type='solid')

    for col in range(1, len(day_headers) + 1):
        max_len = len(day_headers[col-1])
        for row in range(5, min(len(day_items) + 5, 50)):
            val = ws_day.cell(row=row, column=col).value
            if val:
                max_len = max(max_len, min(len(str(val)), 40))
        ws_day.column_dimensions[get_column_letter(col)].width = max_len + 2

    ws_day.auto_filter.ref = f'A4:{get_column_letter(len(day_headers))}{len(day_items)+4}'
    ws_day.freeze_panes = 'A5'

out_path = os.path.join(project_root, 'data', 'applications-report.xlsx')
wb.save(out_path)
print(f'Saved: {out_path}')
print(f'Total records: {len(apps)}')
print(f'Applied today: {len(today_apps)}')
print(f'Daily sheets: {len(daily_apps)}')
