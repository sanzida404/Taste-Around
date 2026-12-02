# Taste Around

**Live website:** [https://taste-around.vercel.app](https://taste-around.vercel.app)

## About

Have you ever craved street food from another part of the world and wished you could enjoy it right from your home? We know that feeling! Sometimes, finding those unique flavors isn't easy, but that's exactly why we created **Taste Around**.

Taste Around brings the world of street food closer to you. From popular local favorites to exciting dishes from different countries, you can explore a variety of street food recipes and try making them in your own kitchen. Discover new flavors, learn about different food cultures, and bring a little taste of the world to your home.

And there's more! Taste Around isn't just about food and recipes. It's also a place for food lovers to come together. Share your thoughts, write reviews, exchange experiences, connect with others, and enjoy conversations with people who share the same love for food.

Because good food is even better when it's shared!

**Taste Around — Discover new flavors, explore different cultures, and share your love for street food with the world.**

## Project team

| Role | Name | ID | Contribution |
| --- | --- | --- | --- |
| Project developer | Sanzida Islam | 2023100000447 | Builds the website, implements changes, maintains the codebase, and manages Git pushes and releases. |
| Project idea and reviewer | Nurshat Jahan | 2023100000471 | Contributed the original project idea and reviews the website and proposed changes. |

## Features

- Explore foods, recipes, countries, and food cultures.
- Search and explore street-food locations on an interactive world map.
- View food details, ingredients, cooking instructions, and related foods.
- Save foods, build a shopping list, find recipes from available ingredients, and track cooking activity in My Kitchen.
- Keep a local food journey passport and recently viewed items.
- Post in the community, follow members, receive notifications, and message mutual connections.
- Submit food ratings and reviews. Reviews are stored on the current device and are user-submitted, not verified.
- Use a responsive desktop and Android layout with a mobile sections drawer.
- Sign up and sign in using email verification links.

## Project contributors and current limits

- Food catalogue entries include curated/demo data and food-place guides; they do not guarantee a vendor or a particular stall's menu.
- Saved items, preferences, cooking activity, and submitted reviews use browser storage on the current device. Account and community data use the backend database.
- Email verification uses Unosend. Phone number validation does not send SMS or OTP codes; a separate SMS delivery provider is needed for phone verification.
- The sign-in and sign-up page is intentionally displayed in light theme.

## Technology

- HTML, CSS, and browser JavaScript
- Node.js backend and Vercel Functions
- Upstash Redis for deployed account and community data
- JSON files for the food and country catalogue
- Leaflet for interactive maps

## Run locally

1. Install Node.js 20 or later.
2. Open this repository folder in VS Code.
3. Copy `.env.example` to `.env` and fill in the settings needed for local development. Keep real keys in `.env`; never paste them into browser JavaScript or commit them.
4. In the VS Code terminal, run:

   ```bash
   node server.js
   ```

5. Open [http://localhost:3000](http://localhost:3000).

Run `node server.js` to use the account and API features. A static-only server such as VS Code Live Server cannot run the Node.js API routes.

## Deploy on Vercel

This repository is connected to Vercel. Pushes to the `main` branch trigger a production deployment. Vercel serves the website files from the repository root and runs `api/handler.js` as the Node.js Function for `/api/*` and `/auth/*` routes. No build command is required; the output directory is `.`.

### Required production environment variables

Add these under the Taste Around project in **Vercel → Environment Variables**. Set them for **Production**; add Preview values too if preview deployments need the same services.

| Variable | Purpose | Type |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_KV_REST_API_URL` | Upstash Redis REST endpoint | Secret/config from the Upstash integration |
| `UPSTASH_REDIS_REST_KV_REST_API_TOKEN` | Upstash Redis access token | Secret |
| `APP_BASE_URL` | Public production URL used in account links; set to `https://taste-around.vercel.app` | Config |
| `UNOSEND_API_KEY` | Sends email verification and sign-in messages | Secret |
| `UNOSEND_FROM` | Sender on a domain verified with Unosend, e.g. `Taste Around <hello@yourdomain.com>` | Config |

Do not commit API keys or tokens. The Upstash integration may expose its standard aliases (`KV_REST_API_URL`, `KV_REST_API_TOKEN`, and other supported Upstash names); keep these values in Vercel, not in frontend files.

### Publish an update

1. Save your changes in VS Code.
2. In the terminal, stage the files you intend to publish, create a commit, and push it to `main`:

   ```bash
   git add README.md
   git commit -m "Update project README"
   git push origin main
   ```

3. Open **Vercel → Taste Around → Deployments** and wait for the new deployment to show **Ready**.
4. Visit [https://taste-around.vercel.app](https://taste-around.vercel.app) to view the production site.

To deploy code changes as well as documentation, stage those files too—for example, `git add README.md server.js`. A README-only push updates the project documentation and triggers a deployment, but it does not publish other uncommitted code changes.

After changing environment variables, redeploy so the new deployment can use them. A confirmation email that was already sent keeps its original link; request a new one after updating `APP_BASE_URL`.

## Project structure

| Path | Purpose |
| --- | --- |
| `index.html`, `welcome.html`, `login.html` | Home, onboarding, and account access |
| `explore.html`, `foods.html`, `food.html` | Map, food catalogue, and food details |
| `community.html`, `account.html`, `messages.html` | Community, profiles, and messaging |
| `kitchen.html`, `passport.html` | Cooking tools and food journey |
| `js/app.js` | Shared page rendering and browser interactions |
| `css/style.css` | Layout, responsive styles, and themes |
| `server.js` | Local server, auth, email, and API handling |
| `api/handler.js` | Vercel Function entry point for backend routes |
| `data/` | Food and country catalogue data |
| `assets/` | Logos, illustrations, and other media |
| `vercel.json` | Vercel function, route, and cache configuration |
