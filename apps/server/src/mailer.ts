import type { Mail } from "./options";

const RETRY = [1, 5, 15, 60, 240, 720].map((minutes) => minutes * 60_000);

/** Emails wait in storage until they are sent, so a restart or a full daily limit loses none. */
export class Mailer {
  constructor(
    private storage: DurableObjectStorage,
    private deliver: (mail: Mail) => Promise<void>,
  ) {
    storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS mails (id INTEGER PRIMARY KEY, mail TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, due INTEGER NOT NULL)",
    );
  }

  async add(mail: Mail): Promise<void> {
    this.storage.sql.exec(
      "INSERT INTO mails (mail, due) VALUES (?, ?)",
      JSON.stringify(mail),
      Date.now(),
    );
    await this.storage.setAlarm(Date.now());
  }

  async sendDue(): Promise<void> {
    const due = this.storage.sql
      .exec<{ id: number; mail: string; tries: number }>(
        "SELECT id, mail, tries FROM mails WHERE due <= ? ORDER BY id LIMIT 20",
        Date.now(),
      )
      .toArray();
    for (const { id, mail, tries } of due) {
      const wait = RETRY[tries];
      try {
        await this.deliver(JSON.parse(mail) as Mail);
        this.storage.sql.exec("DELETE FROM mails WHERE id = ?", id);
      } catch (error) {
        console.error("An email could not be sent", error);
        // The links inside are of no use by then.
        if (wait === undefined) this.storage.sql.exec("DELETE FROM mails WHERE id = ?", id);
        else {
          this.storage.sql.exec(
            "UPDATE mails SET tries = tries + 1, due = ? WHERE id = ?",
            Date.now() + wait,
            id,
          );
        }
      }
    }
    const [next] = this.storage.sql
      .exec<{ due: number | null }>("SELECT min(due) AS due FROM mails")
      .toArray();
    if (next?.due) await this.storage.setAlarm(Math.max(next.due, Date.now() + 1000));
  }
}

export function printMail({ to, subject, text }: Mail): Promise<void> {
  console.log(`\n--- Email to ${to} ---\n${subject}\n\n${text}\n--- End of email ---\n`);
  return Promise.resolve();
}

export const brevo =
  (key: string, from: string) =>
  async ({ to, subject, text }: Mail): Promise<void> => {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        sender: { name: "Motion", email: from },
        to: [{ email: to }],
        subject,
        textContent: text,
      }),
    });
    if (!response.ok) throw new Error(`Brevo answered ${response.status}`);
  };
