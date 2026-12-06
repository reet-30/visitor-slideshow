# AI Log

I used Claude (Anthropic) as my main AI tool while designing, building and setting up this project. Below are key interactions, including cases where the AI was wrong and how I caught and fixed them.

## 1. Designing the app from the assignment brief
- **Prompt:** I uploaded the assignment PDF and asked how to build the project, how it works, and for the code.
- **AI result:** A full design: Node/Express backend, SQLite, Multer, Sharp, file-type, Server-Sent Events, a cookie-based visitor ID, a consent checkbox, and a delete button. It also gave upload and display pages and automated tests.
- **Problem?** No. I reviewed the design decisions before using them. A cookie ID was chosen over matching by name because two visitors can share a name. Checking the real file bytes (not the file extension) was chosen for validation. Re-encoding images with Sharp was chosen to remove GPS data. Server-Sent Events were chosen over WebSockets because the server only pushes updates to the display.

## 2. Node, npm and Git "not recognized"
- **Prompt:** I pasted the PowerShell errors saying `node`, `npm` and `git` were not recognized.
- **AI result:** It told me to check whether the tools were installed and restart VS Code.
- **Problem?** Partly. The first answer only suggested restarting. The real cause was that I had downloaded the Node installer but never run it. I noticed this from a screenshot showing only `node-v26.14.0-x64.msi` in my Downloads folder. After that the AI told me to run the installer, and `node -v` worked. I then installed Git the same way.

## 3. AI was wrong (1): PowerShell blocked npm, and the "type Y" instruction
- **Prompt:** I pasted the error "running scripts is disabled on this system" after `npm -v`.
- **AI result:** It told me to run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` and type `Y` when asked.
- **Problem?** Yes. The initial setup guide never warned about this PowerShell restriction. The instruction to type `Y` was also wrong for my machine: no confirmation prompt appeared, so my `y` was run as a command and gave "term 'y' is not recognized". I noticed from that error. I then ran `npm -v` to check whether the policy change had worked (it had), and the AI gave the `-Force` version of the command as a backup.

## 4. AI was wrong (2): contradictory package.json instructions
- **Prompt:** I asked what to write in `package.json`.
- **AI result:** It first said to replace the whole file with a short version, then said to keep the `dependencies` section.
- **Problem?** Yes. The two instructions contradicted each other. I pasted the short version, which had no `dependencies` section, and asked whether that was all I needed. The AI admitted the confusion. The fix was to edit only `"type": "module"` and the `"scripts"` block, and let `npm i` write the `dependencies` list. I then opened the file to confirm it was valid.

## 5. AI was wrong (3): assumed VS Code "Git: Clone" would open the project
- **Prompt:** I said the clone had not shown any folder in VS Code and that my Documents folder was empty.
- **AI result:** It first suggested several possible causes and re-explained the Clone command.
- **Problem?** Yes. The AI assumed the clone command had worked and that VS Code would open the new folder. In fact VS Code was still showing an unrelated folder (`C:\reet`). I noticed the real state from a screenshot: the terminal had cloned `visitor-slideshow` into `C:\Users\ritus\Documents`, while the Explorer showed a different folder. The fix was File > Close Folder, then File > Open Folder and choosing `visitor-slideshow`. I confirmed it with `pwd` and `git status` ("working tree clean").

## 6. Warning about Node v26 that did not happen
- **Prompt:** I asked what to do after installing Node v26.14.0.
- **AI result:** It warned that `sharp` and `better-sqlite3` might fail to install on a very new Node version, and suggested switching to the LTS version if they did.
- **Problem?** The warning was cautious but not needed. I ran `npm i` and it succeeded, then `npm start` ran the server and `/api/config` returned `{"displaySeconds":8}`. I learned to test first instead of changing tools because of a possible problem.

## 7. Building in stages for a real commit history
- **Prompt:** I asked what to do after the first working server.
- **AI result:** It gave a first small `app.js` (database and config only), then a full replacement `app.js` with uploads, validation, cookie identity, live updates and delete. After that it gave the two pages, then the tests and docs.
- **Problem?** Partly. The full `app.js` came as one large block, so it did not split naturally into small commits. I handled this by committing at each stage: project setup, env example and `.gitignore`, the basic server, the upload endpoint, the pages, the tests, and the docs. I checked `git status` before each commit to be sure `.env` and `node_modules` were never staged.