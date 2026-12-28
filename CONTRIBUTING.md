# Contributing to Motion

Thank you for helping. Bug reports, ideas, better texts and code are all welcome.

## Before you start

- **A bug:** check that nobody [reported it already](https://github.com/iamalok123/motion/issues), then open a bug report.
- **A small fix:** just send a pull request.
- **Something bigger:** open an issue first, so that nobody works for nothing.
- **A security problem:** do not open an issue. Follow [SECURITY.md](SECURITY.md).

## Set it up

You need Node 24 or newer and pnpm 10. No account and no key are needed.

1. Press **Fork** on GitHub, then download your copy:

   ```sh
   git clone https://github.com/YOUR-NAME/motion.git
   cd motion
   pnpm install
   pnpm dev
   ```

2. Make a branch for your change:

   ```sh
   git switch -c short-name-of-the-change
   ```

## Check it

```sh
pnpm format
pnpm check
```

If you changed something people see or click, also run the browser tests:

```sh
pnpm --filter web exec playwright install chromium
pnpm e2e
```

`pnpm e2e` uses the ports 4173 and 8787, so stop `pnpm phone` and `pnpm dev` first.

## Send it

Push your branch and open a pull request. Say what changes for the person using Motion, and why. The same checks run on GitHub, and they must pass.

## What we care about

- **Notes are never lost.** A change to saving or syncing needs a test.
- **It works on a phone.** Buttons are big enough for a finger, and nothing needs a mouse.
- **It stays fast.** Parts that are rarely used load only when they are needed.
- **It stays free.** Nothing may need a payment card.
- **Simple words** in the app and in comments.
- **Only code you may share.** Do not copy code, icons or texts from other products.

Never commit keys or passwords. Keep them in `apps/server/.dev.vars`, which Git leaves out.

What you send is shared under the [MIT licence](LICENSE).
