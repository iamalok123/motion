# Testing Motion on a phone

Automated tests cannot use a real phone keyboard, swipe typing or voice. You can. Do this after a change to the editor.

Your text stays in the phone's browser. Do not test with anything important.

## 1. Open Motion on the phone

You need an Android phone with Chrome, and the computer that has Motion.

1. Connect both to the same Wi-Fi. Use a network you trust, such as your home.
2. On the computer, open a terminal in the Motion folder and run `pnpm phone`.
3. The terminal shows an address next to **Network**, like `http://192.168.1.5:4173`.
4. If Windows asks about network access, allow **private networks only**.
5. Type that address in Chrome on the phone, with `/?debug` at the end: `http://192.168.1.5:4173/?debug`

A small label at the top right shows how fast typing appears.

**If the terminal shows several addresses,** try the one starting with `192.168.` first.

### If the page does not open: use a USB cable

1. On the phone, open **Settings → About phone** and tap **Build number** seven times. Then turn on **USB debugging** in Developer options.
2. Connect the phone with a cable and accept the message on it.
3. In Chrome on the computer, open `chrome://inspect/#devices` and choose **Port forwarding**.
4. Add port `4173` with address `localhost:4173`, and turn forwarding on.
5. On the phone, open `http://localhost:4173/?debug`.

Turn USB debugging off when you have finished.

### When you stop

Press `Ctrl+C` in the terminal. While Motion runs this way, anyone on the same network can open it. They cannot see your notes, because every device keeps its own, and an account needs its password.

To see the same notes on the phone and the computer, create an account on one and sign in on the other. The confirmation link is printed in the terminal; open it on the computer.

The two addresses above keep separate text. Use the same one each time.

## 2. Test these first

These are the most likely places for lost or doubled letters.

| Test | Expected | Result |
|---|---|---|
| Type `hel`, tap **Bold**, type `lo` | `hello`, once | |
| Type `hel`, tap **+**, close it with Back, type `lo` | `hello`, once | |
| Type a Hindi sentence with joined letters, such as `क्षमा` and `स्त्री` | Exactly what you typed | |
| Type a sentence, then switch to another app straight away and come back | All words are there | |
| Accept an autocorrect suggestion, then press Backspace | Only the expected letters change | |

## 3. Test every block

Write `ok`, or say what went wrong.

| Block | Autocorrect | Swipe typing | Voice | Emoji | Hindi | Select and format | Enter and Backspace |
|---|---|---|---|---|---|---|---|
| Text | | | | | | | |
| Heading | | | | | | | |
| Bulleted list | | | | | | | |
| Numbered list | | | | | | | |
| To-do list | | | | | | | |
| Toggle | | | | | | | |
| Quote | | | | | | | |
| Callout | | | | | | | |
| Code | | | | | | Not needed | |
| Table cell | | | | | | | |

## 4. Other checks

| Test | Expected | Result |
|---|---|---|
| Rotate the phone while typing | The cursor stays visible | |
| Paste text from another app | It appears once, readable | |
| Tap **Turn into**, **Color** and **More** in the row above the keyboard | Each opens a sheet, and the choice applies to the right block | |
| Turn on dark mode | Everything stays readable | |
| Drag a block by its handle | It lands where the line showed | |
| Open a sheet and press the phone's Back button | Only the sheet closes | |
| Type in the middle of a page of about 200 blocks | Typing still feels immediate | |

To make a long page quickly, copy everything and paste it below several times.

## 5. Write down

| | |
|---|---|
| Phone model | |
| Android version | |
| Chrome version | |
| Gboard version | |
| Typing figure, short page | |
| Typing figure, page of about 200 blocks | |

Reload the page before each typing figure, then type at least 100 letters. The target is **95% within 50 ms**. The browser rounds the figure to about 8 ms and never shows less than 16.

If text is lost, doubled or out of order, open a bug report with this table.
