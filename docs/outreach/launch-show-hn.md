# Show HN: the post and the answers

Post on **Tuesday 15 December, around 15:00 Paris time** (09:00 New York).
Then stay at the keyboard for three hours and answer every comment yourself.

Every link carries `?c=hn`, so the visits show on their own line on
/founder-admin (Visits by campaign).

---

## Where

https://news.ycombinator.com/submit (log in first; create the account a few
days before if you don't have one, and leave a couple of ordinary comments
on other posts so it isn't brand new).

## Title (80 characters max)

Show HN: Find forgotten SaaS subscriptions in a bank export, offline in the browser

## URL

https://stacklens.fr/audit-saas?c=hn

## Text (paste as the first comment right after posting)

Hi HN, I'm Roland, a solo founder in France. I spent years in IT
infrastructure and security, and the same thing kept coming up: nobody
could say which software the company was paying for, who still had access,
and what renewed next month.

This is the free part of what I'm building. You drop a bank statement
export (CSV or Excel, from most European, UK, US and Canadian banks) and it
lists every recurring software charge: subscriptions billed twice, price
rises, small ones nobody remembers, and renewals coming up.

It runs entirely in your browser. The file is never uploaded: you can load
the page, switch off your internet, and drop the file. If you'd rather not
use your own statement, the first button shows the result on a fictional
company: https://stacklens.fr/audit-saas?sample=1&c=hn

How it works: it finds outgoing payments that repeat at a steady interval
(monthly, quarterly, yearly), groups them by vendor, and checks the vendor
against a list of software companies. It's rules, not AI, so it will miss
some and get some wrong. Each line has a "correct / not software / rename"
button, and corrections only stay in your browser.

The paid product (a workspace for tools, people and access, from €39 a
month) exists, but I'd mostly like to know two things: does it find what's
really in your statement, and what did it get wrong?

---

## Answers to the questions HN usually asks

**"How do I know the file isn't uploaded?"**
Open the network tab of your browser's developer tools, then drop the file:
no request goes out. Or load the page, switch off Wi-Fi, and drop it: it
still works. The page has no server-side step for the audit.

**"Why should I trust a solo founder with my bank data?"**
You don't have to: the free audit never sends it anywhere, which you can
check as above. The paid workspace stores data in the EU; the server-side
processing runs in the USA (Google Cloud, us-central1) under standard
contractual clauses, and the site says so. The sub-processors are listed at
https://stacklens.fr/sub-processors.

**"Isn't this just Rocket Money / Truebill?"**
Those connect to your bank account and are for personal spending in the US.
This needs no bank login, reads a file you export yourself, and is aimed at
a company's software spend: duplicates across team members, renewals,
price rises.

**"Is it AI?"**
The detection isn't. It's interval and vendor-matching rules, so the same
file always gives the same answer. There's an optional AI assistant in the
paid app, and it says when it's used.

**"Which banks?"**
Tested against the documented export layouts of about twenty banks (Chase,
Barclays, Monzo, ING, Rabobank, Sparkasse, UBS, RBC, TD and others) plus the
French FEC ledger file. If yours doesn't read correctly, I'd love the column
names (not the data).

**"What's the business model?"**
The audit stays free. The workspace (tools, people, who has access, savings
tracking, renewal deadlines) is paid: Starter €39 a month, Pro €79.

**"Why not open source?"**
Fair question. I haven't decided. For now, the offline test is the proof
that nothing leaves the browser.

---

## Rules for the day

- Answer every comment, even harsh ones. "You're right, I'll fix that" is
  the best possible answer.
- Never ask for upvotes, anywhere. HN detects it and buries the post.
- Don't argue. Thank people for the bug, fix it if it's quick, say so in
  the thread.
- If it sinks without comments, that's normal; you can post Show HN for the
  same thing once more later with a different angle.
