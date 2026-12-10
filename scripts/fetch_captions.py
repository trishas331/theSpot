"""Step 1 of the link importer: collect the text of each saved post.

Input: a text file (default import/links.txt). Put one post per block, with a
blank line between posts. A block can be:
  - a TikTok link            -> the caption is looked up automatically
  - any link + pasted text   -> the pasted text is used (good for Instagram)
  - just text                -> e.g. a Reddit comment or a friend's text

Output: import/captions.json, which Claude reads to work out the places.

Usage:  python3 scripts/fetch_captions.py [import/links.txt] [import/captions.json]
"""
import json
import re
import subprocess
import sys
import urllib.parse

src = sys.argv[1] if len(sys.argv) > 1 else "import/links.txt"
out = sys.argv[2] if len(sys.argv) > 2 else "import/captions.json"

URL = re.compile(r"https?://\S+")


def curl(args):
    return subprocess.run(["curl", "-sL", "--max-time", "20", *args],
                          capture_output=True, text=True).stdout


def tiktok_caption(url):
    # Short links (vm.tiktok.com/...) need to be expanded first.
    if "vm.tiktok.com" in url or "/t/" in url:
        url = curl(["-o", "/dev/null", "-w", "%{url_effective}", url]).strip() or url
    raw = curl(["https://www.tiktok.com/oembed?url=" + urllib.parse.quote(url, safe="")])
    try:
        d = json.loads(raw)
    except ValueError:
        return url, None, None
    return url, d.get("title") or None, d.get("author_name")


blocks = [b.strip() for b in re.split(r"\n\s*\n", open(src).read()) if b.strip()]
items = []
for b in blocks:
    links = URL.findall(b)
    text = URL.sub("", b).strip()
    link = links[0] if links else None
    author = None
    if link and "tiktok.com" in link and not text:
        link, text, author = tiktok_caption(link)
    items.append({"link": link, "author": author, "text": text or None})
    status = "ok        " if text else "NO TEXT   "
    print(status, (link or "")[:60], "|", (text or "")[:70].replace("\n", " "))

json.dump(items, open(out, "w"), indent=1, ensure_ascii=False)
missing = sum(1 for i in items if not i["text"])
print(f"\n{len(items)} posts, {missing} without text.")
if missing:
    print("For those, paste the caption under the link in the input file and run again.")
