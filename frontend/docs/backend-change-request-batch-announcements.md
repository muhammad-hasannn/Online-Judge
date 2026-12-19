# Backend Change Request: one announcement for a batch of problems

| | |
|---|---|
| **Requested by** | Frontend developer |
| **For** | Backend owner (Muhammad Hasan) |
| **Contract change** | 1.0.0 to **1.1.0** (additive only, nothing breaks) |
| **Size** | Small: about 4 files, roughly 40 to 60 lines in total (estimate from `backend-flow.md`; I have not seen the code) |
| **Does not touch** | the worker, the judge, Docker, test files, submissions, admin auth, database indexes |

---

## 1. Why

The admin dashboard can now add several problems in one go. Today, every `POST /api/problems` automatically creates its own "1 Problem Added" announcement, so adding 5 problems makes 5 posts on the home page. Also, the admin cannot write their own announcement message.

What we want:

1. When the admin publishes several problems at once, the home page shows **one** announcement ("5 Problems Added").
2. That announcement can carry **one custom message** written by the admin (a single message box under all the problem boxes).

## 2. The idea in one picture

```
BEFORE (per problem)                       AFTER (per batch)

POST /api/problems  -> problem + announcement      POST /api/problems (createAnnouncement=false)  x N
POST /api/problems  -> problem + announcement      then ONE call:
POST /api/problems  -> problem + announcement      POST /api/announcements { text, problemCodes: [N codes] }
= 3 announcements                                  = 1 announcement
```

The two steps are independent on purpose. Each problem upload stays exactly as it is today (all-or-nothing, same rollback). If the final announcement call fails, the problems are already live and only the announcement call needs a retry. No new multi-file upload logic, no transactions.

## 3. The changes (3 small ones)

### Change A: `Announcement` model gets an optional `text`

File: `src/models/announcement.model.js`

Add one field:

| Field | Type | Rules |
|---|---|---|
| `text` | String | optional, default `""`, trimmed, max **1000** characters, plain text |

Existing announcements in the database have no `text`. They must still work (see Change C).

### Change B: `POST /api/problems` can skip creating the announcement

File: `src/controllers/problem.controller.js` (`handleCreateProblem`, step 8)

Add one **optional** text form field:

| Field | Kind | Required | Rules |
|---|---|---|---|
| `createAnnouncement` | text | no | If the value is exactly `"false"` (case-insensitive, trimmed), do **not** create an announcement. Anything else, or missing, keeps today's behaviour (create it). |

Details:

- Default behaviour is unchanged, so every existing client keeps working.
- This field is **not** a Problem field. It must not be part of the Problem validation or saved on the Problem. Read it from `req.body` separately.
- When skipped, the success response (201) returns `"announcement": null` instead of `{ id, title }`.
- The rollback logic stays as it is (if saving fails, remove the problem and the test folder). With the flag off there is simply no announcement step that can fail.
- Multer already ignores unknown text fields, so no upload middleware change is needed (please confirm).

### Change C: new endpoint `POST /api/announcements` (admin) and `text` in the list response

Files: `src/routes/announcement.routes.js`, `src/controllers/announcement.controller.js`

**Route:** `POST /api/announcements`, protected with the existing `requireAdmin` (same as `POST /api/problems`). The body is JSON, which `express.json` already parses. The existing `GET /api/announcements` is not affected.

**Request body (JSON)**

| Field | Type | Required | Rules |
|---|---|---|---|
| `problemCodes` | string[] | yes | 1 to 10 items. Each is trimmed and uppercased by the server and must match `^[A-Z]{2}[0-9]{3}$`. Duplicates are removed (keep the first occurrence, keep the order). |
| `text` | string | no | Plain text, trimmed, max 1000 characters. Missing or empty means `""`. |

```json
{
  "problemCodes": ["AB107", "AB108", "AB109"],
  "text": "Three new problems on graphs are up. Good luck!"
}
```

**What the server does**

1. Validate the body (rules above).
2. Look up the problems by code (`Problem.find({ code: { $in: codes } })`). If any code does not exist, return **404** `Problem XY123 not found` (name the first missing code). Create nothing.
3. Create the Announcement:
   - `type`: `"problems_added"` (unchanged)
   - `title`: `"1 Problem Added"` or `"N Problems Added"` (same wording style as today, N = number of problems after de-duplication)
   - `text`: the text
   - `problems`: the Problem references, **in the order of `problemCodes`**
4. Return **201** with the same announcement shape the list endpoint uses (problems populated as `{ code, title, topic }`).

**Success: 201**

```json
{
  "announcement": {
    "id": "675f0a9e2b7a4d3f9a1c8e10",
    "type": "problems_added",
    "title": "3 Problems Added",
    "text": "Three new problems on graphs are up. Good luck!",
    "createdAt": "2026-12-20T09:00:00.000Z",
    "problems": [
      { "code": "AB107", "title": "...", "topic": "..." },
      { "code": "AB108", "title": "...", "topic": "..." },
      { "code": "AB109", "title": "...", "topic": "..." }
    ]
  }
}
```

**Errors (same error shape as the rest of the API)**

| Status | Message | Cause |
|---|---|---|
| 401 | `Admin login required.` / `Invalid or expired token.` (`code: UNAUTHORIZED`) | Missing or bad token, from `requireAdmin` |
| 400 | `Validation failed` with `details` (`field`: `problemCodes` or `text`) | Not an array, empty, more than 10, bad code format, text over 1000 characters or not a string |
| 404 | `Problem AB107 not found` | A code does not exist |
| 400 | `Request body is not valid JSON` | Existing handler |

**Also in this change: `GET /api/announcements` returns `text`**

Every announcement in the list response must include `"text"`. For old announcements that have no `text` in the database, return `"text": ""`. Note: if the list query uses `.lean()`, Mongoose does not apply schema defaults, so map it explicitly (for example `text: a.text ?? ""`).

## 4. What we are deliberately NOT asking for

| Idea | Why not |
|---|---|
| A new multi-file batch upload endpoint | Large change, new failure modes, new multer config |
| Appending problems to an existing announcement | Needs updating title and list on every call, harder to keep consistent |
| Editing or deleting announcements | Not needed now |
| Custom title | The generated title is enough |
| Changes to worker, judge, Docker, test folders, other endpoints | Not related |

## 5. Backward compatibility

- Old clients that call `POST /api/problems` without the new field behave exactly as before.
- The new `text` field in responses is an added field, which the contract already says clients must ignore if unknown (change policy, section 13).
- No data migration is needed.

## 6. Documentation to update (so the contract stays the single source of truth)

`api-contract.md` (bump to **1.1.0**, date it, add a changelog row):

- Section 3 (endpoint summary): add row `POST /api/announcements`, admin, "Create a batch announcement".
- Section 4.5 (Announcement type): add `text: string` ("" when the admin wrote none). Replace the sentence "no endpoint to write one by hand" with a pointer to the new endpoint, and note that `POST /api/problems` can skip the automatic one.
- Section 5.5 (error catalogue): add the new endpoint's errors.
- Section 6: add `6.2 POST /api/announcements` (copy from section 3, Change C above).
- Section 7.3 (`POST /api/problems`): add the optional `createAnnouncement` field and note that `announcement` is `null` when skipped.
- Section 13 (changelog): `1.1.0 | date | Added optional createAnnouncement on POST /api/problems; added POST /api/announcements; added text to announcements`.

`backend-flow.md`: sections 4.3 (new `text` field), 5.3 (endpoint table), 7.3 step 8 (announcement is optional).

## 7. How to test (curl)

```bash
TOKEN=<admin token from /api/admin/login>

# 1) Create two problems without announcements (response has "announcement": null)
curl -X POST http://localhost:5000/api/problems -H "Authorization: Bearer $TOKEN" \
  -F code=AB201 -F title="T1" -F topic="Graphs" -F statement=s -F inputFormat=i -F outputFormat=o \
  -F createAnnouncement=false -F inputs=@inputs.txt -F outputs=@outputs.txt
curl -X POST http://localhost:5000/api/problems -H "Authorization: Bearer $TOKEN" \
  -F code=AB202 -F title="T2" -F topic="Graphs" -F statement=s -F inputFormat=i -F outputFormat=o \
  -F createAnnouncement=false -F inputs=@inputs.txt -F outputs=@outputs.txt

# 2) One announcement for both
curl -X POST http://localhost:5000/api/announcements -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"problemCodes":["ab201","AB202","AB201"],"text":"Two graph problems added."}'
```

Checklist:

- [ ] Step 1 returns 201 with `"announcement": null`, and no announcement appears on `GET /api/announcements`
- [ ] A problem created **without** the new field still creates its "1 Problem Added" announcement (old behaviour)
- [ ] Step 2 returns 201, title `2 Problems Added`, problems in order AB201, AB202 (duplicate removed, lowercase accepted)
- [ ] `GET /api/announcements` shows the new post with `text`, and old posts have `"text": ""`
- [ ] Unknown code gives 404 `Problem ZZ999 not found` and creates nothing
- [ ] Empty `problemCodes`, 11 codes, a bad code format, and `text` of 1001 characters each give 400 `Validation failed` with `details`
- [ ] No token gives 401
- [ ] `createAnnouncement=false` does not break the upload when the Problem is validated (the field is ignored by the Problem schema)

## 8. What the frontend will do once this is deployed

1. Publish each problem with `createAnnouncement=false`, one after another (already built).
2. Show one "Announcement message" box under all problem boxes.
3. Call `POST /api/announcements` with the codes that were published successfully and the message.
4. If step 3 fails, show a "Retry announcement" button (the problems are already live).
5. On the home page, show `text` when it is not empty; otherwise keep the generated wording.

Please confirm the names before you start so the frontend uses the same ones: `createAnnouncement` (form field), `POST /api/announcements` with `{ problemCodes, text }`, and `text` on the announcement object.
