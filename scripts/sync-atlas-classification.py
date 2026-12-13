"""Refresh the OpenAlex primary field/subfield assignments used by the public atlas."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import unicodedata
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"

def normalize(value):
    return "".join(ch for ch in unicodedata.normalize("NFKD", value.casefold()) if ch.isalnum())

def lookup(params):
    query = urlencode({**params, "select": "id,doi,display_name,publication_year,primary_topic"})
    result = subprocess.run(["curl", "-fsSL", "--max-time", "25", "--retry", "2",
                             "https://api.openalex.org/works?" + query], check=True, capture_output=True)
    return json.loads(result.stdout)["results"]

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, default=DATA / "research_index.json")
    parser.add_argument("--reuse-matches", action="store_true", help="Only look up unmatched records")
    args = parser.parse_args()
    papers = json.loads(args.index.read_text())["papers"]
    by_doi = {}
    for paper in papers:
        for alias in paper["aliases"]:
            if alias.lower().startswith("doi:"):
                by_doi.setdefault(alias[4:].lower(), []).append(paper["id"])
    for paper in json.loads((DATA / "studies-in-development.json").read_text())["papers"]:
        doi = paper["doi"].lower()
        if doi not in by_doi:
            record_id = "paper_" + hashlib.sha256(("doi:" + doi).encode()).hexdigest()[:24]
            by_doi[doi] = [record_id]
    fields, subfields, records = {}, {}, {}
    destination = DATA / "atlas-classification.json"
    if args.reuse_matches and destination.exists():
        previous = json.loads(destination.read_text())
        fields, subfields, records = previous["fields"], previous["subfields"], previous["records"]
    def assign(ids, work, via):
        topic = work.get("primary_topic")
        if not topic:
            return
        field, sub = topic["field"], topic["subfield"]
        f, s = (item["id"].rsplit("/", 1)[1] for item in (field, sub))
        fields[f] = field["display_name"]
        subfields[s] = {"field": f, "label": sub["display_name"]}
        for record_id in ids:
            records[record_id] = {"subfield": s, "work": work["id"].rsplit("/", 1)[1], "match": via}
    dois = sorted(doi for doi, ids in by_doi.items() if any(i not in records for i in ids))
    for start in range(0, len(dois), 30):
        batch = dois[start:start + 30]
        for work in lookup({"filter": "doi:" + "|".join(batch), "per_page": 100}):
            doi = (work["doi"] or "").lower().removeprefix("https://doi.org/")
            if doi in by_doi:
                assign(by_doi[doi], work, "doi")
    for paper in papers:
        if paper["id"] in records or any(s.startswith("doi:") for s in paper["aliases"]):
            continue
        title = paper["title"]
        if title.startswith("Psych-201 dataset:") or not paper["year"]:
            continue
        matches = [w for w in lookup({"filter": "title.search:" + re.sub(r"[^\w\s]", " ", title)[:190], "per_page": 8})
                   if normalize(w["display_name"] or "") == normalize(title)
                   and w["publication_year"] == paper["year"]]
        if len(matches) == 1:
            assign([paper["id"]], matches[0], "exact-title-year")
    output = {"source": "https://help.openalex.org/data/subfields/", "fields": fields,
              "subfields": subfields, "records": records}
    temporary = destination.with_suffix(".tmp")
    temporary.write_text(json.dumps(output, indent=2, sort_keys=True, ensure_ascii=False) + "\n")
    temporary.replace(destination)
    print(f"{len(records)} assignments, {len(fields)} fields, {len(subfields)} subfields")

if __name__ == "__main__":
    main()
