# Working on this app

## Every new or changed feature also updates the 「问我」 how-to list

Bryan's rule (2027-01-01): 「只要有新功能或者功能有 update，你都要 update 这个清单。」
Do it in the same release as the feature, for both apps, also when only a button, a step, a name or a permission changes.

「问我」 answers "how do I…" from a list that we write. The AI only picks the topic; the steps, the button and who may are ours.
A feature that is not in the list can't be taught (「问我」 then says that it found no such function: `ask_cNoHow`), and a changed one is
taught wrongly.

1. `public/shared/pages/askhow.js`: the topic in `HOW` (the sentences, the page or sheet it opens, `sel` = what gets the yellow ring,
   who may). Also `PAGES` for a new page and `FEAT` for a new person-by-person switch. It opens things and never presses a switch or saves.
2. `functions/ask.js`: the same topic in `HOW` with a few words on when it is meant. A new page or permission also goes in `HOW_ARGS`
   and in the words of the `how_to` tool (new person-by-person switch: `FEATURES` too).
3. New words: `tools/i18n/master*.tsv` and, if workers see them, `tools/i18n/worker-<language>*.tsv`. Then
   `python3 tools/gen-i18n.py && python3 tools/build-html.py`.
4. Questions for it in `tools/check/ask-howai.mjs`; who must or must not get a button in `tools/check/ask-how.mjs`.

### Check

- `node tools/check/howto-check.js`: a page, permission, switch or settings tab that is missing in the list. deploy.yml runs it, so a
  release with a gap does not go live. It can't see a new button on an old page or a renamed step: that part is up to you.
- `node tools/check/ask-test.js`: the server part, no internet needed.
- The workflow "问我 teaches the app" (`.github/workflows/ask-how.yml`, run it by hand on your branch): opens every topic for every role
  and lets the real AI pick topics in 11 languages. Demo gardens only.
