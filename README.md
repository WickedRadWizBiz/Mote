# Mote

A minimalist, mobile-first writing and publishing app. This repository holds the web prototype, built with React, TypeScript and Vite. Documents are saved in the browser's local storage. A plain note becomes magazine pages with one of five layouts (Pages → Layout), or arranges itself as you add to it (Pages → Auto arrange), and Pages → Save as PDF exports them as they look on the screen. See [MOTE_SPECIFICATION.md](MOTE_SPECIFICATION.md) for the full design.

## Setup

You need Node.js 22.12 or later.

```sh
git clone https://github.com/WickedRadWizBiz/Mote.git
cd Mote
npm ci
npm run dev
```

Then open http://localhost:3000. The dev server listens on all network interfaces, so other devices on your network can reach it too.

No API key or `.env` file is needed. The variables in `.env.example` come from the original AI Studio template and the code does not read them yet.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on port 3000 |
| `npm test` | Run the unit tests (`*.test.ts` and `*.test.tsx` files under `src`) |
| `npm run lint` | Type-check without writing files |
| `npm run build` | Build for production into `dist/` |
| `npm run preview` | Serve the production build locally |

Use `npm install <package>` to change dependencies, and commit the updated `package-lock.json`.
