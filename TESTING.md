# Testing

## Automated tests
Run with `npm test`. There are 8 tests covering:
- upload rejected without consent
- a non-image renamed to .png is rejected (real file bytes are checked)
- a file over the size limit is rejected (413)
- a valid image is accepted and a returning visitor is recognised by cookie
- "Delete all my photos" removes the visitor's data
- 8 simultaneous uploads all succeed
- the admin history endpoint requires the key (401 without it)
- visit history is recorded and erased when the visitor deletes their data

Result: pass 8, fail 0.

## Manual test plan
| Test | Expected | Result |
|---|---|---|
| Submit without ticking consent | Browser blocks the submit | |
| Rename a .txt file to .png and upload | Rejected | |
| Upload a file over 5 MB | Rejected with a size message | |
| Upload a photo, view /display.html | Photo appears with caption | |
| Upload again from the same browser | New photo, then earlier photo ("Welcome back") | |
| Click "Delete all my photos" | Photos and history removed | |
| Open /admin.html with a wrong key | "Wrong key." | |
| Open /admin.html with the correct key | Visitors and History tabs show data | |
| Scan the QR from a phone on the same Wi-Fi | Upload form opens | |