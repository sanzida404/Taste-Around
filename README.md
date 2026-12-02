# Taste Around

Taste Around brings the world of street food closer to home. Explore local favourites and dishes from different countries, try recipes in your own kitchen, and learn about the cultures behind the food.

It is also a place for food lovers to share thoughts and reviews, exchange experiences, connect with one another, and enjoy conversations around food.

> Good food is even better when it is shared.

**Taste Around — Discover new flavors, explore different cultures, and share your love for street food with the world.**

## What you can do

- Explore street foods, recipes, countries, and food cultures.
- Search the map by country and area.
- Save foods, plan recipes, and keep a food journey passport.
- Share food posts and reviews with the community.
- Follow members and message each other when the follow is mutual.
- Use the site on desktop and mobile, with light and dark themes.

## Collaboration and contributions

This is a collaboration with distinct roles:

- **Project owner and developer:** built the website, implements changes, maintains the codebase, and manages Git pushes and releases.
- **Project idea and reviewer:** contributed the original project idea and reviews the website and proposed changes.

The README records these roles so the collaboration is clear. Git commits should reflect who actually made each code change. The project owner manages pushes; a contributor who makes code changes should author their own commit, and review feedback can be acknowledged in the related pull request or commit notes.

## Technology

- HTML, CSS, and JavaScript for the web app.
- Node.js for the local web server and authentication endpoints.
- JSON files for the current food and country catalogue.
- Local account storage for this development version.

## Run locally in VS Code

1. Install Node.js 18 or later.
2. Open this project folder in VS Code.
3. Open **Terminal → New Terminal**. The terminal should start in the project folder; if it does not, use **Terminal → New Terminal** after opening the folder itself.
4. Copy `.env.example` to `.env` and configure email credentials if you want to try email verification.
5. Run:

   ```powershell
   node server.js
   ```

6. Open [http://localhost:3000](http://localhost:3000).

Use `node server.js` for account and API features. A static-only server such as Live Server cannot run the Node authentication endpoints.

## Deploy to Vercel

The repository is configured to deploy the existing HTML, CSS, JavaScript, data, and assets as static files. Vercel rewrites `/api/*` and email confirmation/sign-in paths under `/auth/*` to one Node.js Function at `/api/handler`; that function dispatches requests to the existing backend routes. The website UI is shared with the local version.

Before the first production deployment:

1. Import this Git repository into Vercel and use the repository root as the project root. Select **Other** as the framework preset; there is no build command and the output directory is `.`.
2. In the Vercel project's **Storage** page, create/connect an Upstash Redis database. The function accepts `UPSTASH_REDIS_REST_KV_REST_API_URL` and `UPSTASH_REDIS_REST_KV_REST_API_TOKEN` from the Upstash integration, as well as the standard `KV_REST_API_URL` and `KV_REST_API_TOKEN` aliases.
3. Add `APP_BASE_URL` with the production HTTPS domain, for example `https://your-project.vercel.app`, scoped to **Production**. Previews use their own Vercel deployment URL unless you set a Preview value too.
4. Add `UNOSEND_API_KEY` and `UNOSEND_FROM` as Vercel environment variables if email verification should work. Do not commit real values or put them in browser files.
5. Redeploy after adding the variables. Preview and production records are kept separately.

Vercel stores account, session, post, and messaging data in Redis. The ignored local `.auth-store.json` is not uploaded or migrated, so local accounts and activity will not appear in the new deployment. A connected Redis database is required before using API/account features; the static pages can still be served without it.

For future development, continue editing the same HTML/CSS/JS files. Keep API secrets in local `.env` for development and in Vercel's Environment Variables for deployment. Add database migrations or a more structured production database if the app grows beyond this single-document store.

## Email and phone verification

The server reads credentials from `.env`. Never put API keys in browser JavaScript or commit `.env` to Git.

### Email

Email verification uses [Unosend](https://unosend.co/). Configure `UNOSEND_API_KEY` and `UNOSEND_FROM` in `.env`; the sender address must be verified with the email provider.

### Phone numbers

`ABSTRACT_PHONE_VALIDATION_API_KEY` is for Abstract Phone Validation. It can validate a phone number and carrier, but it does **not** send SMS or OTP codes. Phone verification cannot deliver a code until a separate SMS delivery provider is configured. Do not expect the Abstract key by itself to send messages.

For confirmation links to open on a phone, deploy the app or expose it through a secure public HTTPS URL and set `APP_BASE_URL` to that URL. A localhost link only works on the same computer.

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html` | Home page |
| `welcome.html`, `login.html` | Onboarding and sign-in/sign-up screens |
| `explore.html`, `foods.html`, `food.html` | Map, food catalogue, and food details |
| `community.html`, `account.html`, `messages.html` | Community, member profiles, and messaging |
| `kitchen.html`, `passport.html` | Saved foods, cooking tools, and food journey |
| `js/app.js` | Shared page rendering and browser-side interactions |
| `css/style.css` | Shared layout, responsive styles, and themes |
| `server.js` | Local Node server and authentication/API routes |
| `data/` | Country and street-food catalogue data |
| `assets/` | Logo, illustrations, and media used by the site |

## Data and development notes

- Some catalogue entries are food and place guides, not verified vendors or claims about a particular stall's menu.
- Some foods use an illustrated fallback when a suitable image is unavailable.
- Local account storage uses `.auth-store.json`; Vercel uses the connected Redis store.
- `.env` and `.auth-store.json` contain local credentials or account data and must stay out of public commits; `.gitignore` excludes them.
