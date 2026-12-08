# Product – פרט לדרך

## What it is

"פרט לדרך" is the booking system for the single vehicle of a department. Staff check when the car is free and request it; an administrator approves, rejects, edits, books directly, blocks the car for maintenance and sees the full history.

## Who uses it, and where

- **Staff (USER):** mostly on an iPhone, between other tasks, often outdoors. They need to see whether the car is free, ask for it in a few taps, and get a clear answer. Many are not technical.
- **Administrator (ADMIN):** on a phone and on a desktop. Needs the queue of requests, the calendar, conflicts shown plainly, and control of users, maintenance and outgoing email.

## Principles

- Usability, readability and speed come before decoration.
- Hebrew only, right to left, Asia/Jerusalem time everywhere.
- Light theme only: white and very light sky-blue surfaces, white cards with rounded corners and soft shadows, dark navy text.
- A small world of cars and roads (vector cars, a curved road with a dashed centre line, light clouds), used only where it adds something: sign-in, home, loading and the approval moment.
- Lucide icons; Rubik as the typeface (variable, self-hosted, full Hebrew coverage).

## Signature moment

After an approval is saved on the server, a small car drives along a short curved road, a check mark appears, and "הנסיעה אושרה! 🚗" is shown. It plays once per approval, only after the server confirms, never on failure, and respects reduced-motion settings.

## Details

- Status colours: pending orange, approved green, rejected red, cancelled gray, maintenance red.
- Toasts sit at the top on phones so they never cover the bottom navigation or primary buttons.
