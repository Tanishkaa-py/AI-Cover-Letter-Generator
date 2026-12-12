# Handover: resume upload failure and input validation

**Branch:** `fix/resume-upload-and-validation`
**Status:** fixed, 14/14 tests passing

This note lets another engineer rerun the investigation and the fix without needing to ask me anything.

## 1. The reported problem

Uploading a resume PDF on the "Generate from resume" path always showed "Error processing resume". The plain form path worked.

## 2. How to reproduce it

Requires Node 18+ (tested on Node 22).

```bash
git checkout 32128bd        # the commit with the tests but none of the fixes
cd backend
npm ci
npm test
```

Expected result: `tests 8, pass 2, fail 6`. The full output is saved in [`test-results-before.txt`](test-results-before.txt). The key line is:

```
AssertionError: expected 200, got 500: {"error":"pdfParse is not a function"}
```

No Gemini API key is needed. The tests replace the model with a fake that records the prompt it receives (see `fakeModel()` in `backend/test/app.test.js`).

To reproduce by hand against the running server:

```bash
cd backend && GEMINI_API_KEY=dummy node server.js
curl -F name=Jane -F role=Engineer -F company=Acme \
     -F resume=@test/fixtures/resume.pdf localhost:5000/generate-with-resume
# before the fix: {"error":"pdfParse is not a function"}
```

## 3. Tracing the cause

1. The route `/generate-with-resume` caught a `TypeError: pdfParse is not a function` at `const pdfData = await pdfParse(req.file.buffer)`.
2. `package.json` asks for `"pdf-parse": "^2.4.5"`. Checking what the package exports:
   ```bash
   node -e "console.log(typeof require('pdf-parse'), Object.keys(require('pdf-parse')))"
   # object [ ..., 'PDFParse', ... ]
   ```
3. **Cause:** pdf-parse v1 exported a function. v2 exports an object containing a `PDFParse` class. The code was written for v1 but installs v2, so every upload failed before the resume was read.

There was also a leftover `extractTextFromPDF()` function using `pdfjsLib`, which is never defined or imported. Nothing called it, so it was dead code, and it has been removed.

## 4. What changed

| File | Change |
|---|---|
| `backend/app.js` | Routes moved here from `server.js` with an injectable `generateText()` so they can be tested. Uses `new PDFParse({ data }).getText()`. |
| `backend/app.js` | Validates `name`, `role`, `company` (and `skills` on `/generate`). Missing or blank fields return 400 instead of being sent to Gemini as `"undefined"`. |
| `backend/app.js` | Checks the `%PDF-` signature. Non-PDF, corrupt, image-only and over-5 MB files return 400 with a clear message instead of 500. |
| `backend/app.js` | Model failures return a generic 502. Previously the raw error, possibly including API-key details, was sent to the browser. |
| `backend/server.js` | Now only loads `.env` and starts the app. |
| `frontend/script.js` | The spinner no longer keeps spinning when no file is chosen; the server's error message is shown. |
| `backend/.env` | No longer tracked; `.env.example` added. |

### A second bug found by the neighbouring-case tests

The "blank PDF should return 400" test failed after the main fix. pdf-parse v2 adds page markers such as `-- 1 of 1 --` to its text, so an image-only PDF never looked empty and an empty resume would have been sent to Gemini. The markers are now stripped before the empty check.

## 5. Results

```bash
cd backend && npm test
```

`tests 14, pass 14, fail 0`. The full output is in [`test-results-after.txt`](test-results-after.txt).

| Case | Before | After |
|---|---|---|
| Valid PDF upload | 500 | 200, resume text in the prompt |
| Not a PDF | 500 | 400 "must be a PDF" |
| Corrupt PDF | (not tested) | 400 "Could not read that PDF" |
| Blank / scanned PDF | (not tested) | 400 "No text found" |
| Over 5 MB | (not tested) | 400 "5 MB or smaller" |
| Missing / blank field | 200, `undefined` sent to the model | 400 naming the field |
| Model error | 500 with raw error text | 502 with a generic message |

## 6. Follow-ups (not done in this change)

- **Revoke the old Gemini key.** It is still visible in earlier commits even though the file is no longer tracked.
- The frontend calls `http://localhost:5000` directly, so the deployed Vercel frontend can't reach the Render backend. It should read the API URL from config.
- Pin `pdf-parse` to `~2.4.5` or add a CI job running `npm test`, so a future major version can't break uploads silently again.
