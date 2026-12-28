# Motion

A free, open source notes app, like Notion. It works on computers and phones.

**Still early.** It is not online yet, images do not sync to other devices, and there is no automatic backup. Export your notes often.

## What you need

- [Node.js](https://nodejs.org) 24 or newer
- pnpm 10 (install it with `npm install -g pnpm@10`)

## Run it

Open a terminal in the project folder. Install once:

```sh
pnpm install
```

Start the app:

```sh
pnpm dev
```

Open the address shown in the terminal, usually http://localhost:5173. Press `Ctrl+C` to stop.

You can use it without an account.

## Run it on your phone

Connect the phone and computer to the same Wi-Fi, then run:

```sh
pnpm phone
```

Open the `Network` address from the terminal on your phone. Anyone on the same Wi-Fi can open it while it runs. [More help](docs/guides/phone-testing.md).

## Sign in and sync

In the app, open the menu at the bottom of the sidebar and choose **Sign in to sync**. On your own computer no email is sent: the link is printed in the terminal. Open it from there.

## Back up your notes

In the same menu, use **Export everything** to save one file, and **Import an export** to load it. Import never changes pages you already have.

## Use AI (optional)

In the same menu, open **AI settings** and add your own key.

| Service | Cost          | Get a key                                              |
| ------- | ------------- | ------------------------------------------------------ |
| Gemini  | Free, no card | [Google AI Studio](https://aistudio.google.com/apikey) |
| Groq    | Free, no card | [Groq console](https://console.groq.com/keys)          |

- The key stays in your browser.
- Text is sent only when you ask. On Gemini's free plan, Google may read it and use it.
- To keep a page away from AI, turn on **Hide from AI** in its ••• menu.

## Put it online

Follow [this guide](docs/guides/going-online.md). It uses free plans with no payment card, and you can import your copy straight from GitHub.

| Host             | What works                                     |
| ---------------- | ---------------------------------------------- |
| Cloudflare       | Everything, with accounts and sync             |
| Vercel or Render | Notes on one device, without accounts and sync |

## Check the code

```sh
pnpm check
```

This checks style, types and tests. For browser tests:

```sh
pnpm --filter web exec playwright install chromium
```

```sh
pnpm e2e
```

## What is where

| Folder            | What is in it                  |
| ----------------- | ------------------------------ |
| `apps/web`        | The app you see                |
| `apps/server`     | Accounts and sync (Cloudflare) |
| `packages/core`   | Data and sync logic            |
| `packages/editor` | The text editor                |
| `docs`            | Guides                         |

## Help out

Bug reports, ideas and changes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Report security problems [privately](SECURITY.md).

Motion is an independent project and is not connected to Notion Labs. MIT licence.
