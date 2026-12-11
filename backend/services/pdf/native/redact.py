import json
import sys
import fitz

source, target, payload = sys.argv[1:]
settings = json.loads(payload)
with fitz.open(source) as document:
    page = document[settings["page"]]
    page.add_redact_annot(fitz.Rect(settings["rectangle"]), fill=(1, 1, 1))
    page.apply_redactions(images=0)
    document.save(target, garbage=4, deflate=True)
