import json, os
from datetime import datetime

script_dir = os.path.dirname(os.path.abspath(__file__))
project_root = os.path.dirname(script_dir)

with open(os.path.join(project_root, "data", "applications.json"), "r", encoding="utf-8") as f:
    apps = json.load(f)

today = datetime.now().strftime("%Y-%m-%d")
applied = [a for a in apps if (a.get("appliedAt") or "").startswith(today)]
naukri = [a for a in applied if a.get("source") == "naukri"]
linkedin = [a for a in applied if a.get("source") == "linkedin"]

print(f"Applied today ({today}): {len(applied)} (Naukri: {len(naukri)}, LinkedIn: {len(linkedin)})")
for a in applied:
    title = (a.get("title") or "")[:50]
    company = (a.get("company") or "")[:25]
    print(f"  {a.get('source',''):8s} | {title:50s} | {company}")
