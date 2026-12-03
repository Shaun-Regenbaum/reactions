# Reactions

Follow a shiur with a transcript and linked Jewish source texts. This is an early, local-first prototype, not a finished transcription service.

## Run it

Install [Bun](https://bun.sh), then:

```sh
bun run dev
```

Open http://localhost:3210. No package install or API key is needed. The server listens only on this computer. Do not expose it publicly without adding authentication, rate limits, and request-size enforcement at the network edge.

## What works

- Paste a transcript or import TXT, SRT, VTT, or JSON.
- Find explicit references with Sefaria’s linker. Click a highlighted citation to open Hebrew and available English text.
- See edition and license information beside each retrieved text.
- Choose between ambiguous references. Unresolved references stay unresolved.
- Attach local audio and use imported timestamps to jump to the recording. The current transcript segment is highlighted during playback.
- Export the analyzed transcript and reference anchors as JSON.
- Try microphone transcription in browsers with speech recognition. Final phrases trigger source matching after a short pause. Browser and Sefaria delays mean this is not guaranteed real-time.

Imported JSON accepts either a segment array or an object with `segments`. Each segment has `text`, optional `start` and `end` in seconds, and optional `speaker`. The Modal command below produces this format. Editing imported text in the text box drops timestamps on the next analysis, because the old timings no longer reliably match the words.

## Transcribe recorded audio on Modal

```sh
python3 -m pip install -r requirements-modal.txt
modal profile list
modal run modal_jobs/transcribe.py \
  --audio /absolute/path/to/shiur.mp3 \
  --output data/transcript.json
```

Select your intended Modal workspace before running. This starts paid L4 GPU work and uploads the recording to Modal. It uses faster-whisper large-v3 and stores model weights in a cache volume. No public endpoint is deployed. Add `--language he` to select Hebrew; otherwise the language is detected. Mixed English, Hebrew, and Aramaic may need correction.

Import the resulting JSON into the website, then attach the original recording for playback. Audio must be no larger than 256 MiB. Speaker separation is not implemented: generated speaker values are null. Existing speaker labels in imported transcripts are preserved.

## What this does not do yet

The hardest part is still ahead: finding a pasuk or Gemara passage when the speaker quotes or paraphrases it without naming it. This version detects explicit written references. A reference that resolves on Sefaria is not proof that it matches the speaker’s intended source. It does not track individual words within the source passage.

There is no automatic YUTorah downloader, hosted website, account system, or saved-session database. The transcript limit is 20,000 characters per analysis. Split longer shiurim into sections. A later version should match overlapping chunks and retain source context across them.

## Real shiur candidates

These public pages list transcript materials, but their attachments could not be retrieved during development. Neither recording nor transcript is bundled here.

- [Who Pays for the Get (Even HaEzer 120:1)](https://www.yutorah.org/lectures/1164575/), Rabbi Mordechai I. Willig. Its title was used to test the live linker. It resolves to [Shulchan Arukh, Even HaEzer 120:1](https://www.sefaria.org/Shulchan_Arukh,_Even_HaEzer.120.1). This checks citation linking, not transcription or whole-shiur accuracy.
- [The Rav’s description of experiencing the Mesorah](https://www.yutorah.org/lectures/753994/), Rabbi Joseph B. Soloveitchik. The page describes an uploaded word-for-word transcription.

Use recordings you have permission to process. Public access is not permission to republish a recording or transcript.

## Privacy and text licenses

Pasted/imported transcripts are sent to Sefaria only when source matching runs. Microphone mode automatically submits the accumulated transcript after final speech results. Browser speech recognition may send audio to the browser vendor’s speech service. Attached audio is played locally and is not uploaded by the website. The separate Modal command uploads audio to Modal.

The app keeps session data in browser memory only. Reloading loses it unless you export. The local server does not save transcripts. Sefaria, browser speech providers, and Modal have their own retention policies.

Sefaria licenses differ by edition. Some translations restrict commercial use. The UI displays the returned license and edition; check them before redistributing retrieved text. The UI uses Prophex-style typography, spacing, and color roles without a private package dependency.

## Tests and implementation

```sh
bun test
```

- `server.ts`: local server and fixed-destination Sefaria proxy.
- `public/core.js`: transcript parsing and citation offsets.
- `public/app.js`: transcript, source reader, playback, and microphone controls.
- `modal_jobs/transcribe.py`: optional GPU transcription.

Sefaria’s linker can return an asynchronous task. The app polls for up to 90 seconds, then shows an error rather than pretending no sources were found. Source text comes from the v3 text API in plain-text format and is rendered as text, not executable markup.

API references: [linker](https://developers.sefaria.org/docs/linker-api), [text retrieval](https://developers.sefaria.org/reference/get-v3-texts).
