import json, os

script_dir = os.path.dirname(os.path.abspath(__file__))
project_root = os.path.dirname(script_dir)

with open(os.path.join(project_root, "data", "applications.json"), "r", encoding="utf-8") as f:
    apps = json.load(f)

failed = [a for a in apps if a.get("status") == "failed"]
print(f"Total failed: {len(failed)}\n")
for a in failed:
    src = a.get("source", "")
    title = (a.get("title", "") or "")[:50]
    err = (a.get("error", "") or "")[:100]
    notes = (a.get("notes", "") or "")[:60]
    aflow = a.get("applyFlowType", "") or ""
    print(f"{src:8s} | {title:50s} | flow: {aflow:15s} | error: {err} | notes: {notes}")
