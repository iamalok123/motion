# Putting Motion online

After this, Motion has its own address, and your notes sync wherever you sign in, without your computer running.

| Service | What it does for Motion | Needed? |
|---|---|---|
| Cloudflare | Runs Motion and stores accounts and notes | Yes |
| Google sign-in | The **Continue with Google** button | One of these two |
| Brevo | Sends emails, which signing in with email and password needs | One of these two |

**Start with Cloudflare and Google.** Add Brevo later if you want email and password: without a domain of your own, its emails can land in spam (see [part 4](#4-brevo-optional)).

The services change their pages now and then, so a button may have a slightly different name. Checked in December 2026.

## Before you start

- **No payment card.** Motion is made for the free plans. If a page asks for a card, or offers a trial or an upgrade, stop and go back.
- **Keys are like passwords.** Paste them only where this guide says. Never put them in a chat, an email, a screenshot or a file of this project.
- **Turn on two-step sign-in** for each of these accounts. Whoever gets into them gets into Motion.
- **Notes you already have do not move by themselves.** A browser keeps notes separately for each address, so the online address starts empty. [Part 6](#6-bring-your-notes) brings them over.

Run the commands in a terminal in the Motion folder.

## 1. Cloudflare

1. Create an account at [dash.cloudflare.com/sign-up](https://dash.cloudflare.com/sign-up), and open the link in the email it sends. You do not need to add a website or buy a domain.
2. Open **Workers & Pages**. Next to **Your subdomain**, choose **Change** and pick a name. If you do not see it yet, the terminal asks for the name in part 2.

   Everyone who opens Motion sees this name, so do not use anything private. Choose it well: changing it later changes Motion's address.
3. Connect your computer. A browser page opens, where you choose **Allow**:

   ```powershell
   pnpm --filter server exec wrangler login
   ```

Motion's address will be `https://motion.YOUR-NAME.workers.dev`, with your name from step 2. The rest of this guide calls it **your address**.

## 2. Put Motion online

There are two ways. Use one of them.

### From your computer

Upload Motion. Answer **yes** when it asks about the database, which the first upload creates:

```powershell
pnpm online
```

The output shows the address. It should be your address from part 1. If this adds a `database_id` to `apps/server/wrangler.jsonc`, do not commit that line: other people's copies would then look for your database.

### From GitHub

Cloudflare then uploads every change of your `main` branch by itself.

1. In Cloudflare, open **Workers & Pages**, choose **Create application**, then **Import a repository**, and pick your copy of Motion.
2. Fill in:

   | Field | Value |
   |---|---|
   | Project name | `motion`. It must match the name in `apps/server/wrangler.jsonc` |
   | Production branch | `main` |
   | Root directory | `apps/server` |
   | Build command | `pnpm -w build` |
   | Deploy command | `pnpm run online` |

3. Turn off builds for other branches, so that unfinished work does not go online.
4. Choose **Save and Deploy**. This first try fails, because the key Cloudflare makes for it may not use databases yet.
5. Open **My Profile → API Tokens**, edit the token whose name mentions builds, and add the permission **Account · D1 · Edit**. Save it.
6. Go back to the failed build and choose **Retry build**. It creates the database and shows the address.

### Then, for both ways

Tell Motion its address. Paste it when asked, starting with `https://` and without a `/` at the end:

```powershell
pnpm --filter server exec wrangler secret put APP_URL
```

Open your address. Motion works there now, but nobody can sign in until part 3 or 4 is done.

## 3. Google sign-in

1. Open the [Google Auth Platform](https://console.cloud.google.com/auth/overview) and sign in. If Google offers a free trial with billing, skip it: signing in with Google does not need it.
2. Create a project when asked, and name it `Motion`.
3. Choose **Get started** and fill in:

   | Field | Value |
   |---|---|
   | App name | `Motion` |
   | User support email | Your address. People who sign in may see it |
   | Audience | **External** |
   | Contact information | Your address |

   Do not choose **Personal mode**. It allows only your own Google account and cannot be changed later. Do not add a logo either: Google then has to review the app before it shows it.
4. Open **Clients**, choose **Create client**, and fill in:

   | Field | Value |
   |---|---|
   | Application type | **Web application** |
   | Name | `Motion` |
   | Authorized JavaScript origins | Leave empty |
   | Authorized redirect URIs | Your address, followed by `/api/v1/auth/callback/google` |

   The last one must match exactly, for example `https://motion.YOUR-NAME.workers.dev/api/v1/auth/callback/google`.
5. Google shows a **client ID** and a **client secret**. The secret is shown only this once, so keep the page open for the next step.
6. Give both to Motion. Each command waits for you to paste the value:

   ```powershell
   pnpm --filter server exec wrangler secret put GOOGLE_CLIENT_ID
   ```

   ```powershell
   pnpm --filter server exec wrangler secret put GOOGLE_CLIENT_SECRET
   ```

7. Open **Audience** and choose **Publish app**, so that it says **In production**. Motion only asks for name, email address and profile picture, for which Google shows no warning. Its sign-in page may show your address instead of the name Motion.

## 4. Brevo (optional)

Do this only if you want to sign in with email and password.

1. Create a free account at [brevo.com](https://www.brevo.com). It asks about you and may ask for a phone number. The free plan sends 300 emails a day.
2. Add the address that Motion's emails come from under **Senders**, and confirm it with the code or link Brevo sends there.

   **With a Gmail or other free address,** Brevo replaces the sender with one of its own, and emails can land in spam. A domain of your own avoids this, but domains cost money.
3. Under **SMTP & API**, create an API key named `Motion`. Copy it now, because Brevo does not show it again.
4. Give both to Motion:

   ```powershell
   pnpm --filter server exec wrangler secret put BREVO_API_KEY
   ```

   ```powershell
   pnpm --filter server exec wrangler secret put EMAIL_FROM
   ```

5. In your account menu, open **Security → Authorized IPs** and look at **Block unknown IP addresses**. Brevo can turn this on by itself after some weeks. Cloudflare sends from changing addresses, so Motion's emails would then stop.

   Leaving it off means that a stolen key works from anywhere. If you think someone has the key, delete it in Brevo, create a new one, and repeat step 4 for it.

## 5. Check it

1. Open your address and choose **Sign in to sync** in the menu at the bottom of the sidebar.
2. Sign in, and write a line in a new page.
3. On your phone, turn Wi-Fi off, open the same address and sign in with the same account. The page should be there.

| Problem | What to do |
|---|---|
| "APP_URL is not set" | Repeat the last step of part 2 |
| Google says `redirect_uri_mismatch` | Compare the address in part 3, step 4, letter by letter. A change can take from 5 minutes to a few hours |
| No **Continue with Google** button | Repeat part 3, step 6, and reload |
| No email arrives | Look in spam, then in Brevo's list of sent emails, then check part 4, step 5 |

## 6. Bring your notes

Do this once for each address and browser that has notes.

1. Open Motion where your notes are now, for example at the address you used on your phone. It has to be running.
2. Open the menu at the bottom of the sidebar and choose **Export everything**. This saves one file with all pages, comments and images.
3. Open your new address, sign in, and choose **Import an export** in the same menu. Pick the file.

Pages that are already there are left as they are, so importing a file twice does no harm. Your old notes also stay where they were. Images stay on the device where you import them, because they do not sync yet.

The file is not locked with a password. Delete it when you no longer need it, or keep it somewhere safe as a backup.

## Vercel or Render

These can show Motion, but not run its accounts and sync, which are made for Cloudflare. Notes then stay in the browser where you wrote them, and signing in does not work.

- **Vercel:** choose **Add New → Project**, import your copy, and leave every setting as it is. They come from `vercel.json`.
- **Render:** choose **New → Blueprint** and pick your copy. The settings come from `render.yaml`.

## Good to know

- **Anyone who knows your address can create an account.** They cannot see your notes, but everyone shares the same free daily allowance. Share the address only with people you trust.
- **When the free allowance of a day is used up,** requests fail until the next day. Motion keeps changes on the device and sends them later. There is no bill.
- **To update Motion,** run `pnpm online` again, or push to `main` if you imported it from GitHub. Notes and accounts stay.
- **There is no automatic backup yet.** Export now and then. An export can be imported again.

## Sources

- Cloudflare: [create an account](https://developers.cloudflare.com/fundamentals/account/create-account/), [workers.dev addresses](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/), [free plan](https://developers.cloudflare.com/workers/platform/pricing/), [builds from GitHub](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/), [databases made by the first upload](https://developers.cloudflare.com/workers/wrangler/configuration/#automatic-provisioning)
- Google: [clients](https://support.google.com/cloud/answer/15549257), [audience and publishing](https://support.google.com/cloud/answer/15549945), [branding](https://support.google.com/cloud/answer/15549049)
- Brevo: [sender addresses](https://help.brevo.com/hc/en-us/articles/14925263522578), [blocking unknown addresses](https://developers.brevo.com/docs/ip-security)
