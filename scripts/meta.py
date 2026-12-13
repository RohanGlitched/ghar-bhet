# Sets per-page canonical and Open Graph tags from each page's <title> and meta description.
import re, sys
PAGES = {"index": "/", "judges": "/judges", "evidence": "/evidence", "how": "/how", "anm": "/anm", "visit": "/visit", "demo": "/demo", "care": "/care"}
DESC = {
  "index": "India's 10.29 lakh ASHAs (village health workers) speak a home visit in Hindi, Marathi or English; the record fills itself and 100 cited government rules flag danger signs, sent live to the nurse. First run on 60 unseen visit transcripts: 96.6% of fields read right, 37 of 38 danger visits flagged.",
  "evidence": "Every Ghar Bhet test result and every miss. First run on 60 unseen visit transcripts: 96.6% of record fields read right, 37 of 38 danger visits flagged, 1 of 22 false alarms; independent sets, real speech through Wispr Flow, and a comparison with Gemini 3.5 Flash.",
  "judges": "Test Ghar Bhet yourself: speak, type or dictate a home visit, watch the real reader and 100 cited rules run in your browser, and try 18 break-it cases with a live self-check.",
  "how": "All 100 Ghar Bhet danger rules with their thresholds and government sources (SSBSK 2026, MoHFW and NHSRC manuals), how a spoken visit becomes a checked record, and what happens to her data.",
}
pages = sys.argv[1:] or list(PAGES)
for f in pages:
    p = f"public/{f}.html"; s = open(p, encoding="utf-8").read()
    if f in DESC: s = re.sub(r'<meta name="description" content="[^"]*">', f'<meta name="description" content="{DESC[f]}">', s, count=1)
    title = re.search(r"<title>([^<]*)</title>", s).group(1)
    desc = re.search(r'<meta name="description" content="([^"]*)"', s).group(1)
    url = "https://gharbhet.in" + PAGES[f]
    # drop old og/canonical/twitter tags, then add one clean block after the description
    s = re.sub(r'<meta property="og:[a-z_]+" content="[^"]*">', "", s)
    s = re.sub(r'<meta name="twitter:card" content="[^"]*">', "", s)
    s = re.sub(r'<link rel="canonical" href="[^"]*">', "", s)
    block = (f'\n<link rel="canonical" href="{url}"><meta property="og:type" content="website"><meta property="og:site_name" content="Ghar Bhet">'
             f'<meta property="og:title" content="{title}"><meta property="og:description" content="{desc}">'
             f'<meta property="og:url" content="{url}"><meta property="og:image" content="https://gharbhet.in/og.png"><meta name="twitter:card" content="summary_large_image">')
    s = re.sub(r'(<meta name="description" content="[^"]*">)', lambda m: m.group(1) + block, s, count=1)
    s = re.sub(r"\n{3,}", "\n\n", s)
    open(p, "w", encoding="utf-8", newline="\n").write(s)
    print(f, "ok")
