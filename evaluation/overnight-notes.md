# Overnight improvements (1–2 December 2026)

All changes are on the `overnight` branch only; the live site and `main` were not
touched. Test link: https://overnight.graduation-6j1.pages.dev. Nothing called the
live cloud, so the daily free allowance was not used. Say "push" to put them live.

| # | Change | Why | How it was checked |
|---|---|---|---|
| 1 | Switching between the object screen and Read a page stops reading aloud | The voice kept reading after a screen change, and its Stop button was on the screen left behind | Browser test with a recorded voice: reading a page, then switching, stops; reading a result, then switching, stops; tapping the logo on the same screen keeps reading |
| 2 | The page says it has no tab icon | Every visit asked for a missing `/favicon.ico` (a failed request and a console error) | Browser test: no request for it any more; nothing visible changes |
| 3 | Search description says "English and Chinese text" | It said "Traditional Chinese" only, but the page reader also reads Simplified | Read the page source |
| 4 | Desktop: result headings keep apostrophes right ("Darlie's Toothpaste", not "Darlie'S Toothpaste") | Python's `.title()` capitalises the letter after an apostrophe | New test; ordinary names (Water Bottle, Cell Phone) come out exactly as before; 44 desktop tests pass |
| 5 | Desktop: a damaged settings file can no longer stop the app starting | A save cut off in the middle of a non-English character (a voice name, say) raised an error nobody caught, so the app crashed instead of using defaults | Reproduced the crash first; new test fails on the old code and passes now; 45 desktop tests pass |
| 6 | A test now checks that the phone and desktop use the same rules for picking the closest object | Both files say they share these rules (worn items, furniture, YOLO26 names, the 10% small-box limit, the "might be" threshold), but nothing checked it; a change to one copy could silently make the two apps disagree | Checked by hand that they match today; 5 new tests, 49 desktop tests pass |

**Final check:** the whole overnight build in a phone-sized browser (object scan with a
recorded cloud answer, Try again, page reading of `story-en.png`, ruler view, switching
screens): no errors and no failed requests. 33 phone tests and 49 desktop tests pass.

**Looked at and left alone:** the detector loading (retries after a failed load), the
desktop speech, analysis and close code, the desktop settings saving, and the phone's
reading-aloud and ruler code all behave correctly.
