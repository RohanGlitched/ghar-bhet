<p align="center"><img src="docs/cover.png" alt="Ghar Bhet: an ASHA speaks the visit, and the record fills itself" width="100%"></p>

<p align="center">
<img alt="tests" src="https://img.shields.io/badge/unit%20tests-passing-1d7347">
<img alt="voice scenarios" src="https://img.shields.io/badge/browser%20voice%20scenarios-125%20passing-1d7347">
<img alt="danger decided by" src="https://img.shields.io/badge/danger%20decided%20by-cited%20rules%2C%20no%20AI-16191d">
<img alt="dependencies" src="https://img.shields.io/badge/npm%20dependencies-0-16191d">
<img alt="languages" src="https://img.shields.io/badge/speaks-Hindi%20%C2%B7%20Marathi%20%C2%B7%20English-f2b705">
<img alt="license" src="https://img.shields.io/badge/license-MIT-6f6a5d">
</p>

# Ghar Bhet

**An ASHA (village health worker) speaks a home visit in Hindi, Marathi or English. The danger-sign and vital fields of the official visit form fill themselves, and fixed government rules flag the danger signs that need a same-day referral, out loud, before she leaves the house.** *Ghar bhet* means "home visit" in Hindi and Marathi.

- **What it does:** turns a spoken visit (newborn, pregnancy, or mother after birth) into a checked record, with the words behind every value, and raises a referral the nurse sees at once when a danger sign is present.
- **After the record (built at the finale, from mentor feedback):** when a danger sign sends the family to hospital, **"Raste mein kya karein"** opens a full-screen, spoken, one-step-at-a-time first-aid guide for the minutes until help arrives: the cited "on the way" steps (keep the baby skin to skin and warm, breastfeed if the baby can; for fits, lay her on her left side and put nothing in her mouth), illustrated, with Call 108 pinned and a timer since the referral. Saying "aage" moves to the next step. At the end of every visit, **[Ghar ke liye salah](https://gharbhet.in/care)** plays short illustrated voice stories for the family (15 topics, 52 scenes: breastfeeding, warmth, cord care, food in pregnancy, tablets, check-ups, getting ready for the birth, danger signs), picked for that visit's stage (the baby's day, the month of pregnancy) and spoken in Hindi, Marathi or English. Every topic cites its MoHFW source (MCP card, HBNC, SSBSK 2026); no doses, only "as on the MCP card".
- **Who it's for:** India's **10.29 lakh ASHAs** (PIB, Jan 2025) and the nurses (ANMs, auxiliary nurse-midwives) they report to.
- **Measured accuracy, first run on 60 visit transcripts it had never seen** (written the way ASHAs speak, not recorded): **96.6%** of record fields read correctly (281 of 291), **98.6%** of the values it filled were right, **37 of 38** danger visits flagged (against our own rule table), **1 of 22** normal visits wrongly flagged. On a harder independent set of 100 tricky visits, written by a separate writer that never saw the code, the first run read 88.3% of fields and caught 50 of 59 danger visits (7 of 41 false alarms); on a second independent set of 60 in mostly English clinical shorthand it read 80.3% of fields and caught 36 of 39 danger visits, but raised 9 false alarms in 21 normal visits. [Every result and every miss](https://gharbhet.in/evidence).
- **Final sealed test, run once:** 60 visits written on 27 Nov 2026 after that round of fixes, kept unopened, and run once before the Round 2 submission: 91.1% of fields, 36 of 37 danger visits flagged, 1 of 23 normal visits wrongly flagged.
- **Real speech (12 visits read aloud through Wispr Flow):** 8 of 8 danger visits flagged, 70.2% of fields read right.
- **Compared with an AI model:** on the final sealed set, Gemini 3.5 Flash (one run, 12 Dec 2026) read more fields than our reader as it was that day (97.5% vs 93.6%; 93.9% today) and tied on danger visits (37 of 37, 1 of 23 false alarms), but across runs at temperature 0 it changed the refer decision on 2 of 60 visits. The cited rules give the same answer every time, instantly, with no model fee, so they decide; a model could be a second reader on the nurse's board. Prompt, raw runs and cost: [eval/llm.js](eval/llm.js), [eval/llm-results.json](eval/llm-results.json).
- **Live reliability:** 30 danger visits saved on https://gharbhet.in on 13 Dec 2026 all reached a nurse's live board: median 0.28 s from save to board, 90% within 0.37 s, slowest 0.61 s ([scripts/latency.mjs](scripts/latency.mjs)). 125 browser voice scenarios and 229 unit tests pass on every change.
- **Run it in one command:** `docker compose up`, then open http://localhost:8080. No API keys needed to run it, no accounts, and no AI model reads the visit or decides danger. Every setting is optional; see [.env.example](.env.example). The natural cloud voice is optional too: set `GB_TTS=google` (Google Cloud Text-to-Speech, Chirp 3 HD, signed in with `gcloud auth login` locally or the service's own identity on Cloud Run, no key file). Without it, the phone's own voice speaks.
- **Demo video (2:49):** https://youtu.be/vGSeAeO3o6s
- **Live demo:** https://gharbhet.in (no login). Without a microphone: https://gharbhet.in/visit?example=1

**Theme:** Healthcare access · **State:** Maharashtra · **Built for:** Scaler × Wispr Flow "India Runs on Voice" finale, 13 Dec 2026 · **Builder:** Rohan Borade (solo)

## For the jury: the four criteria

| Criterion | The short answer | Where to check |
|---|---|---|
| **Problem and market** | The user is the **ASHA**, the village health worker who does the home visits for newborns and pregnant women (10.29 lakh of them, PIB 2025), and the **ANM** nurse she reports to. Every visit is written by hand, often on paper and in an app, while danger signs are easy to miss: in one study only 33% of 45 watched newborn visits checked for lethargy (Das et al., Indian Pediatrics 2014). In India, 19 in every 1,000 newborns die in their first month (SRS 2021). States already pay for these visits: about Rs 375 crore a year in newborn-visit incentives (1.5 crore babies at Rs 250). | [Home page](https://gharbhet.in), [nurse's board](https://gharbhet.in/anm) |
| **Competitive edge and adoption** | Today: paper registers, typed apps (ANMOL/RCH, the planned Shaishav app, Khushi Baby), and chat helpers like ASHABot that fill no record. Ghar Bhet is the voice front end that fills *their* record, so it plugs in rather than replaces. Voice fits because her hands are on the baby, many ASHAs read and type Hindi with difficulty, and an ASHABot pilot found they sent voice notes instead of typing (arXiv 2409.10913). Hard to copy: 100 cited rules, a reader tuned on Hindi, Marathi and English visit speech, and sealed test sets. Adoption plan: a one-block pilot in Pune, then the district. | [For judges](https://gharbhet.in/judges), [comparison](https://gharbhet.in/judges#compare) |
| **Technical depth** | **Built by us:** the reader that turns spoken Hindi, Marathi, English and Hinglish (number words, corrections, "nahi nahi", someone else's symptom) into the official fields; 100 rules, each citing its government source; the voice loop that asks for what's missing and reads back before saving; the nurse's live board; the offline outbox; room mode. 229 unit tests and 125 browser voice scenarios. **Used:** the browser's speech-to-text (or Wispr Flow) and Google Cloud Text-to-Speech. **End to end by voice:** speak the visit, answer its questions, say "save karo", then "haan", and the referral is on the nurse's board (30 of 30 live saves arrived, median 0.28 s). No AI model decides danger. | [Test results](https://gharbhet.in/evidence), [rules](https://gharbhet.in/how) |
| **Risks and challenges** | **API cost:** about Rs 0.5 a visit for the spoken lines, cached, with the phone's own voice as fallback. **Accuracy:** 96.6% of fields and 37 of 38 danger visits on the first sealed run, lower through real speech (70.2% of fields through Wispr Flow, 8 of 8 danger visits); a read-back before every save; a PHC doctor reviews every rule first. **Speech service down or no signal:** typing or the keyboard's mic, and an outbox that sends later. **Consent and privacy:** no audio stored, consent and DPDP Act steps before any pilot. **What we don't know yet:** how real ASHAs speak in noisy homes, real-speech accuracy at scale, the regulator's classification, and whether the state adds speech to Shaishav itself. | [Limits](#honest-limits), [fallbacks](#what-it-depends-on-and-what-happens-if-that-gets-costly-or-stops) |

## Try it in one minute

1. Open the [visit page](https://gharbhet.in/visit) in Chrome or Edge. Pick **Newborn** and **Hindi**.
2. Tap the mic once and say: *"Sunita ka baby, saat din ka hai. Wajan ek kilo saat sau gram. Doodh kam pee raha hai, aur pasli chal rahi hai."* (Sunita's baby is 7 days old, weighs 1.7 kg, is feeding less, and her chest pulls in.) No microphone? Tap the first example.
3. The tiles fill: 7 days, 1700 g, feeding less, chest indrawing. The phone says the danger aloud in Hindi and shows **Go now · 108**.
4. It asks what's missing ("What is the baby's temperature?") and listens for your answer. Say a number, "nahi" to a yes/no question, or "chhodo" to skip.
5. Say **"save karo"**. It reads the visit back in Hindi; say **"haan"**.
6. Open the [nurse's board](https://gharbhet.in/anm): the referral is there with a printable slip. Tap its mic and ask *"Aaj kaun kaun refer hua?"* (Who was referred today?); it answers out loud.

## How it meets the Round 2 brief

The brief asks for "something people in India do today by typing, tapping or filling forms", made to work by voice. An ASHA fills a visit form by hand for every home visit, and often types it again into an app. Ghar Bhet makes that form work by voice. The organisers' "How to approach it" has four parts; here is each one, in their words.

### 1. Judge the idea: "Is the problem real and frequent, and does voice make it better?"

- **Real.** Watched on 45 home newborn visits, ASHAs checked for lethargy in 33% and jaundice in 24%, and "had difficulty sequentially asking questions and examining newborns while simultaneously recording information" (Das et al., *Indian Pediatrics* 2014;51:142). In Pune district, two-thirds of ASHAs felt tired and rushed, and low literacy affected record keeping (Kawade et al., *Human Resources for Health* 2021). ASHAs in Maharashtra describe writing every visit twice, on paper and in apps, late into the night (New Lines Magazine).
- **Frequent.** About 1.5 crore newborns a year get ASHA home visits (SSBSK 2026), at least 4 visits each: over 6 crore newborn visit records a year, not counting pregnancy and after-birth visits. India registered 2.54 crore births in 2022 (CRS).
- **Voice makes it better.** Her hands are on a baby, a thermometer or a weighing sling; speaking keeps them there while the record fills, which is exactly the difficulty the 2014 study saw. In a 2024 pilot ASHAs found typing Hindi hard and used voice dictation instead (ASHABot, arXiv 2409.10913). And a danger sign said out loud is heard in the home, not found later at her desk.

### 2. Design it voice-first: "People finish the main flow by speaking."

The whole visit is done by voice, with one tap to start:
- she speaks the visit; the app asks out loud for anything missing (the name first) and **opens the mic for the answer by itself**; the breath count is a timed minute with a tick every 15 seconds;
- she answers with a number, "haan" or "nahi", corrects herself, even in the next sentence ("nahi nahi, 37.8" goes to the value she just gave, and the phone says the new value back), or says "chhodo" (skip), "pata nahi" (not checked), "ruko" (wait, I'm measuring: the mic stays open 2 minutes) or "bas" (stop); odd values are asked back ("Did you say 400 grams?");
- danger signs are spoken in her language, with the action to take; each is marked with one of three levels, **Go now** (with 108), **Refer today** or **Watch**, and "watch" advice is spoken too;
- "save karo" reads back the name, the danger values and the result in her language and saves on "haan"; it then says the referral has gone to the nurse and listens for "naya" (next visit);
- voice commands also change the visit type, the language, start a new visit ("naya") or undo ("wapas");
- the nurse asks the board out loud: who was referred (urgent first), whose visits are due, how one person is, "Sunita dekh liya" (mark as seen), or "Sunita PHC pahunchi" / "gaye nahi" (the referral's outcome; refused or unknown cases come back as a follow-up the next day).

The mic pauses while the phone speaks, so it never hears itself, and tones mark when the mic opens and closes; an answer that repeats the question's words ("doodh kam pee raha hai") is never mistaken for the phone's own voice. The mic panel always shows the current question in Roman Hindi or Marathi with English underneath, and when Hindi or Marathi is chosen the alert's main line is shown in Roman script, matching what the phone says. Typing is only a fallback, for browsers without speech recognition or a blocked mic. With no internet, the app tells her to use the keyboard's own mic (which can work offline) and reads what it types without a tap; a saved visit waits on the phone and is sent when signal returns.

### 3. Build a working prototype: "Use a coding tool and Wispr Flow for one narrow use case."

- **One narrow use case, end to end:** a home visit becomes a checked record and, if needed, a referral the nurse sees at once. It works on the live link and with `docker compose up`.
- **Coding tool:** built during the hackathon (first commit 27 Nov 2026) with a coding tool. About 16,000 lines of our own code and tests (JavaScript, HTML and CSS in `git ls-files`, counted on 12 Dec 2026): the reader (`understand.js`), the rules (`rules.js`), the server, the pages, the unit tests (`npm test`) and a 125-scenario browser voice test. What was built when: [BUILD-LOG.md](BUILD-LOG.md).
- **Wispr Flow:** the visit page's text box works with any dictation tool that types, and Wispr Flow was used for our real-speech test: on the [real speech test page](https://gharbhet.in/dictation.html) the builder read 12 test visits aloud through Wispr Flow (and, separately, through Chrome's mic), and the reader was scored on exactly what the engine wrote. Wispr Flow: 70.2% of fields, 8 of 8 danger visits, 0 of 4 false alarms. Chrome's mic: 54.4% of fields, 7 of 8 danger visits (re-scored on 12 Dec with the current reader, the same transcripts give 61.4% and 8 of 8; they were looked at while fixing, so that is not an unseen test). Raw transcripts and scores: [eval/realspeech/](eval/realspeech/) and the [evidence page](https://gharbhet.in/evidence).

### 4. Test it: "A few real users should finish the task unaided."

- **Accuracy, first run:** 60 held-out visit transcripts in Hindi and Marathi (Devanagari and Roman script), Indian English and mixed language. They and their right answers were written from the spec alone by a separate AI writing pass that never saw the code. 96.6% of fields, 37 of 38 danger visits, 1 of 22 false alarms. With today's larger rule table the same 60 give 99.3% of fields, 45 of 45 danger visits and 0 of 15 false alarms (the new rules turn 7 visits that were normal under the old rules into referrals, per SSBSK 2026 Forms 3 and 4, so the split moved from 38/22 to 45/15). That is after tuning, so the first run is the honest number. Final sealed test, run once: 60 visits written on 27 Nov 2026 after that round of fixes, kept unopened, and run once before the Round 2 submission: 91.1% of fields, 36 of 37 danger visits flagged, 1 of 23 normal visits wrongly flagged.
- **A harder, independent test:** 100 deliberately tricky visits (colloquial danger phrases, other people's symptoms, denials, mild vs severe, exact thresholds), written by a separate writer that never saw the code, given only the spec. Run once before any change: 88.3% of fields, 50 of 59 danger visits caught, 7 of 41 false alarms. A second independent set of 60 in mostly English clinical shorthand ("no h/o fits", "temp 101.4F", "wt 2.1kg"), run once against the reader as it was: 80.3% of fields, 36 of 39 danger visits, but 9 of 21 false alarms. These are the more realistic numbers; the misses were fixed afterwards and are listed in [eval/README.md](eval/README.md).
- **Against the guidelines, not our own rules:** short cases labelled "should refer" straight from the guideline text, before the rules were run. The first run, with the first 37-rule table, caught only 11 of 24 that should refer; that gap is why the table grew. The cases are tuned on since (52 now), so the first run is the number to trust. Recorded in [eval/README.md](eval/README.md). A fresh sealed set of 40 cases labelled from the guideline text (each label quotes its page), written by a separate writer that never saw the code and run once on the rules as shipped then (rule set 2026.5; tuned on since): 25 of 27 that should refer were caught, 10 of 13 that should not were left alone, and 19 of 23 urgent cases got an urgent flag.
- **Real speech:** The builder read 12 test visits aloud. Through Wispr Flow: 70.2% of fields read right (98.2% for the same visits as written text), 8 of 8 danger visits flagged, 0 of 4 false alarms. Through Chrome's built-in mic: 54.4% of fields, 7 of 8 danger visits (it wrote "bata" as "baat" and lost a BP of 160/110), 0 of 4 false alarms. Mishearings cost fields far more than danger flags.
- **Real users unaided:** the next step (weeks 3–4 of the 90-day plan): 5 ASHAs try it unaided with the protocol in [docs/USER-TEST.md](docs/USER-TEST.md). Rows are added only after a real person has tried it.

## What it depends on, and what happens if that gets costly or stops

| Part | Uses today | If it gets costly or stops |
|---|---|---|
| Hearing her voice | The browser's speech recognition: Google's online service in Chrome, Microsoft's in Edge (hi-IN, mr-IN, en-IN). Free, needs a connection; we store no audio. | Typing always works. Any dictation tool that types text works, such as Wispr Flow. India's own speech services (Bhashini; IIT Madras's ASR lists Hindi and Marathi) or open models such as AI4Bharat IndicConformer can be swapped in. Chrome is adding on-device recognition. |
| Reading the visit | Our rule-based reader, `public/js/understand.js` | Nothing to stop: no AI API, no key, no fee per visit |
| Danger rules | A fixed table where each rule names its source, `public/js/rules.js` (100 rules, rule set mohfw-2026.8) | Versioned in code; an update is a reviewed change, not a model retrain |
| Speaking alerts | Google Cloud Text-to-Speech, Chirp 3 HD voices (Hindi, Marathi, English), via our server with no key on the phone (`GB_TTS=google`); cached, with a daily character cap inside the free tier | The phone's own voice takes over offline or if the cloud is slow; every alert is also on screen as text |
| No signal | Once opened, the visit page works without signal; typing and saving keep working | Saves wait in the outbox on the phone and are sent when signal returns |
| The register | A small Node server; on the live demo it is backed up to the app's own Cloud Storage bucket (free tier) | Runs on any server or a PHC laptop with `docker compose up` (a local JSON file) |

## How it works

```mermaid
flowchart LR
  A[ASHA speaks the visit] --> B[Speech to text<br/>browser, or any dictation tool]
  B --> C[Reader: numbers in 3 languages,<br/>anchors, negation, corrections,<br/>past vs present values]
  C --> D[Visit record<br/>with the words behind each value]
  D --> E[Fixed rules<br/>MoHFW manuals + SSBSK 2026]
  E -->|danger| F[Spoken alert:<br/>Go now, Refer today or Watch]
  E -->|missing or odd value| G[Asks out loud, mic opens]
  G --> A
  D --> H[Save by voice, read back]
  H --> I[Server re-checks with the same rules]
  I --> J[Nurse's board, live + referral slip,<br/>answers spoken questions]
```

- `public/js/understand.js`: the reader. Number words in Hindi, Marathi and English (dedh sau = 150, saadhe aath = 8.5, deedshe = 150, "one forty" = 140, "ek kilo saat sau gram" = 1700 g, "2,400 grams"), Fahrenheit to Celsius, BP said as "by", "bata" or "upar/neeche", negation ("sujan nahin hai", "taap naahi", "no fits", "jhatke? nahi"), self-corrections, past values ("pichli baar") losing to today's, other people's symptoms (the mother-in-law's) left out, and odd values ("400 grams") asked back. Roman letters for display.
- `public/js/rules.js`: 100 rules (rule set mohfw-2026.8), each with its threshold, source document and page or table, and spoken lines in Hindi, Marathi and English. `noted()` lists any sign she said that no rule covers, so nothing she says is silent.
- `public/js/visit.js`, `voice.js`, `ask.js`: the voice loop on the phone and the nurse's spoken questions.
- `server/`: a zero-dependency Node server. It keeps the village register, re-checks every saved visit with the same rules (a client can't send its own flags), rate-limits writes, and streams referrals to the nurse's board with server-sent events.
- `eval/`: the record spec, the test sets, the checker that re-computes every right answer from the spec, and `run.js`. [eval/README.md](eval/README.md) says which command gives which published number.

```bash
npm test                          # reader, every rule threshold, server, known failure cases
node eval/run.js heldout          # the held-out set with today's rules
node eval/run.js vignettes        # the guideline cases
# 125 browser voice scenarios with a fake recogniser:
#   npm i --no-save playwright && npx playwright install chromium
#   PORT=8091 ALLOW_RESET=1 node server/index.js   (in another terminal)
npm run e2e -- http://localhost:8091
```

## Honest limits

- **"Not a medical device" is our design intent, not a classification.** We would confirm with the regulator (CDSCO) before a pilot. The rules support the nurse's and doctor's judgement and never replace it. Each rule names its source; 20 say where the threshold or urgency is our choice (marked on the rules page). No clinician has reviewed the table yet; a PHC medical officer's review and sign-off is the first step of the pilot.
- **The main test sentences are written, not recorded.** They are in the style ASHAs speak. Real speech is measured on a small set (Wispr Flow and the browser mic); a pilot must measure it at scale.
- **Speech recognition depends on the browser** and needs a connection. Chrome and Edge listen in Hindi, Marathi and English; other browsers can type.
- **The village on the nurse's board is a made-up sample.** Each browser sees the sample village plus its own saves. A pilot adds a nurse login.
- **Privacy.** Chrome and Edge send her audio to Google's or Microsoft's speech service to turn it into text; we store no audio. Spoken lines, including the first name and danger signs, go to Google Cloud Text-to-Speech to make the voice. Read-backs with a name stay in memory only; the fixed lines (no names) are stored once in our bucket. The live demo's register is kept in our own Cloud Storage bucket and cleared after 6 hours. For a pilot: an Indian speech engine (Bhashini or a self-hosted IndicConformer) so audio stays in India, consent, and a nurse login under the DPDP Act 2023.
- **Not integrated with government systems** (RCH, ANMOL, the planned Shaishav app). The record follows the MCP card and SSBSK fields so it could feed them.

## Sources

Every threshold, with its source, is in [docs/RESEARCH.md](docs/RESEARCH.md) and on the [rules page](https://gharbhet.in/how). Key documents: SSBSK Operational Guidelines 2026; MoHFW/NHSRC CHO training manuals on pregnancy and on newborn health (2021); HBNC Operational Guidelines 2014; the Mother and Child Protection card; SBA guidelines 2010; Maternal Near Miss guidelines 2014.

## License

MIT
