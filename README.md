# Secure Notes Web

The frontend for the Secure Notes API: a plain HTML / CSS / JavaScript single page app with no framework,
no dependencies and no build tooling. It can be hosted on any static host (Vercel, Netlify, GitHub Pages, ...).

## Features

- Register, log in and log out (access token refreshed automatically)
- **My notes:** create, edit, delete and page through your own notes
- **Posts:** publish posts, read everyone's posts, view an author's profile and posts side by side
- **Interest groups:** users grouped by interest, with an optional interest filter
- **My profile:** edit name and interests, change password
- **Admin: users:** list, search by email, create, edit and delete users, view a user's notes
- **Admin: all notes:** read-only view of every user's notes

Admin tabs are only shown to admin accounts; the API enforces the same rules.

## Project structure

```
secure-notes-web/
├── index.html        page layout: login/register forms and one section per tab
├── app.js            API client (with token refresh), tab loading, tables and forms
├── style.css         styles
├── config.js         backend URL (API_BASE_URL)
├── build-config.sh   build step: rewrites config.js from the API_BASE_URL environment variable
├── vercel.json       Vercel settings (build command, output directory, security headers)
├── .gitignore        keeps local tool folders (.vercel, .idea) out of git
└── README.md         this file
```

## Configuration

| Setting        | Where                                  | Purpose                                                        |
|----------------|----------------------------------------|----------------------------------------------------------------|
| `API_BASE_URL` | `config.js` (local) / env var (hosted) | Backend origin, without a trailing slash and without `/api/v1` |

`config.js`:

```js
window.APP_CONFIG = { API_BASE_URL: 'http://localhost:3000' };
```

All requests go to `${API_BASE_URL}/api/v1/...`. If `API_BASE_URL` is empty, the page calls the API on its own origin.

When the `API_BASE_URL` environment variable is set during a deploy, `build-config.sh` overwrites `config.js`
with it. When it is not set, the committed `config.js` is used as is.

The backend must allow this site's origin in its `CORS_ORIGINS` setting, otherwise the browser blocks the API calls.

## Run locally

1. Start the backend (see the API's README). It listens on `http://localhost:3000` by default.
2. Make sure `config.js` points at it (see above), or generate it:
   ```bash
   API_BASE_URL=http://localhost:3000 sh build-config.sh
   ```
3. Serve this folder with any static server, for example:
   ```bash
   python3 -m http.server 5173
   # or: npx serve -l 5173 .
   ```
4. Open http://localhost:5173 and log in. The first admin is created by the backend from its
   `ADMIN_EMAIL` / `ADMIN_PASSWORD` settings.
5. Make sure `http://localhost:5173` is in the backend's `CORS_ORIGINS`.

Opening `index.html` directly from the file system won't work, because browsers block API calls from `file://` pages.

## Deployment

### Vercel

1. Push this folder to its own GitHub repository.
2. On Vercel choose **Add New → Project** and import the repository. Framework preset: **Other**.
   Build command and output directory are read from `vercel.json`.
3. Add the environment variable `API_BASE_URL` with the backend URL, e.g. `https://your-api.onrender.com`.
4. Deploy. `build-config.sh` writes `config.js` from `API_BASE_URL` during the build.
5. Add the Vercel URL (e.g. `https://secure-notes-web.vercel.app`) to the backend's `CORS_ORIGINS`.

Or with the CLI:

```bash
npm i -g vercel
vercel                      # first deploy, links the project
vercel env add API_BASE_URL # paste the backend URL
vercel --prod
```

### Netlify (alternative)

1. **Add new site → Import an existing project** and pick the repository.
2. Build command: `sh build-config.sh`, publish directory: `.`
3. Under **Site configuration → Environment variables** add `API_BASE_URL`, then deploy.
4. Add the Netlify URL to the backend's `CORS_ORIGINS`.

## Security notes

- The access token is kept only in memory; the refresh token is in `sessionStorage` and is cleared when the tab closes.
- On a `401` the client tries one silent refresh, then logs out.
- Server data is rendered with DOM nodes and `textContent`, never `innerHTML`, so user content cannot inject HTML or scripts.
- `vercel.json` sends `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.
