import argparse
import json
import os
import re
from datetime import datetime
from pathlib import Path
import requests

SCHOLAR_ID = "O0S0uiAAAAAJ"

PROJECT_REPOS = [
    {"name": "Auto-research-red-teaming (AHA)", "repo": "henrymao2004/Auto-research-red-teaming"},
    {"name": "agent-over-correction (CAVE-Bench)", "repo": "henrymao2004/agent-over-correction"},
    {"name": "agent-orchestration-safety (TrustFork)", "repo": "henrymao2004/agent-orchestration-safety"},
    {"name": "agent-sycophancy (PASB)", "repo": "henrymao2004/agent-sycophancy"},
    {"name": "MemMark", "repo": "zhb0119/MemMark"},
    {"name": "TAME", "repo": "henrymao2004/tame"},
]


def write_json_atomic(path, data):
    output_path = Path(path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = output_path.with_suffix(output_path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
    tmp_path.replace(output_path)


def update_scholar():
    serpapi_key = os.environ.get("SERPAPI_KEY")
    if serpapi_key:
        resp = requests.get(
            "https://serpapi.com/search.json",
            params={"engine": "google_scholar_author", "author_id": SCHOLAR_ID, "api_key": serpapi_key},
            timeout=30,
        )
        resp.raise_for_status()
        table = resp.json().get("cited_by", {}).get("table", [])
        citations = int(table[0]["citations"]["all"])
    else:
        resp = requests.get(
            f"https://scholar.google.com/citations?user={SCHOLAR_ID}&hl=en",
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=20,
        )
        resp.raise_for_status()
        matches = re.findall(r'gsc_rsb_std">(\d+)<', resp.text)
        if not matches:
            raise RuntimeError("Could not parse Google Scholar citations from page")
        citations = int(matches[0])

    write_json_atomic(
        "./assets/gs_data_shieldsio.json",
        {"schemaVersion": 1, "label": "citations", "message": str(citations)},
    )
    print(f"Updated Google Scholar citations: {citations}")


def get_repo_stars(repo_full_name):
    headers = {}
    token = os.environ.get("GITHUB_TOKEN")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    resp = requests.get(f"https://api.github.com/repos/{repo_full_name}", headers=headers, timeout=15)
    resp.raise_for_status()
    return int(resp.json().get("stargazers_count", 0))


def update_github():
    projects = []
    total = 0
    for item in PROJECT_REPOS:
        stars = get_repo_stars(item["repo"])
        total += stars
        projects.append({
            "name": item["name"],
            "repo": item["repo"],
            "html_url": f"https://github.com/{item['repo']}",
            "stargazers_count": stars,
        })

    write_json_atomic(
        "./assets/stars_data_shieldsio.json",
        {"schemaVersion": 1, "label": "stars", "message": str(total)},
    )
    write_json_atomic(
        "./assets/project_stars.json",
        {"updated": datetime.now().isoformat(timespec="seconds"), "projects": projects},
    )
    print(f"Updated GitHub stars across {len(projects)} repos (total={total})")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Update Google Scholar citations and GitHub repo stars")
    parser.add_argument("target", nargs="?", choices=("all", "scholar", "github"), default="all")
    args = parser.parse_args()
    if args.target in ("all", "scholar"):
        try:
            update_scholar()
        except Exception as exc:
            print(f"Warning: Google Scholar update failed: {exc}")
            if args.target == "scholar":
                raise
    if args.target in ("all", "github"):
        update_github()
