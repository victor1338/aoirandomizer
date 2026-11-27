# Check every FILE path referenced in asset_manifest.json exists on disk.
# Manifest shape: {base_board, base_board_natural, categories: {key: [{id, card, thumb}]}}
# 'id' values are logical ids, not paths — only base_board/card/thumb are files.
import json, os, sys

root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
m = json.load(open(os.path.join(root, "asset_manifest.json"), encoding="utf-8"))

files = [m["base_board"]]
count = 0
for key, entries in m["categories"].items():
    for e in entries:
        count += 1
        files.append(e["card"])
        files.append(e["thumb"])

missing = [p for p in files if not os.path.exists(os.path.join(root, p.replace("/", os.sep)))]
print("entries:", count)
print("file refs:", len(files))
print("missing:", len(missing))
for p in missing[:20]:
    print("  MISS", p)
sys.exit(1 if missing else 0)
