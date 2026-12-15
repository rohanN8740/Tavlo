# TaskForge
MEAN work management starter application. Angular 19, Express 5, MongoDB, JWT.

## Docker
Copy `.env.example` to `.env` in the root and replace JWT_SECRET with a random secret (at least 32 characters). Run `docker compose up --build`. Open http://localhost:4200. Register an account, create a workspace and board, then add tasks. Register another account before adding it as an editor or viewer.

## Local development
Install Node 22 and run MongoDB locally. In backend, copy `.env.example` to `.env`, replace JWT_SECRET, run `npm install` then `npm start`. In frontend, run `npm install` then `npm start`. Open http://localhost:4200. The Angular proxy forwards API calls.

## Features
Workspace membership and owner/editor/viewer access, boards, task CRUD, drag-and-drop status changes, priority, due dates, descriptions, comments, search, completion counts. API checks workspace membership on board and task requests. Password hashing, input validation, rate limiting, JWT expiration. Tokens are held in memory, so refresh requires signing in again.

## Verification checklist
Register two users. Create a workspace, board and task. Move task across columns, edit and comment. Add second user as viewer; confirm reading works and mutations return 403. Confirm unrelated user cannot access board/task IDs. Restart Docker and verify persistence.

## Limitations
This is an MVP, not production-certified. No email invitations, password recovery, persistent sessions, real-time collaboration, attachments, custom columns, audit logs, or automated integration tests. Before public deployment add HTTPS, authenticated MongoDB, backups, security review, monitoring and tests. Dependencies and live application have not been installed or executed in the generation environment.
