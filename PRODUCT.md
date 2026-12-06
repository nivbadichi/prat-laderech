# PRODUCT.md – פרט לדרך

> Taken from the owner's brief of 2026-12-06 (sections 1, 4, 17, 18). Nothing here was invented; where the brief left a choice open, the choice and its reason are marked "decided in build".

## What it is

"פרט לדרך" – the booking system for the single vehicle of מחלקת פרט. Staff check when the car is free and request it; one administrator approves, rejects, edits, books directly, blocks the car for maintenance and sees everything.

## Who uses it, where

- **Staff (USER):** mostly on an iPhone, between other tasks, often outdoors. They need: is the car free, ask for it in a few taps, know the answer. Many are not technical.
- **Administrator (ADMIN):** on a phone and on a desktop. Needs the queue of requests, the calendar, conflicts shown plainly, and control of users, maintenance and SMS.

## Mode

Operate (app UI). Usability, readability and speed come before aesthetics (brief §17, §25).

## Visual world (pinned by the brief)

- Light & Friendly Road: white and very light sky-blue surfaces, white cards with rounded corners and soft shadows, sky blue and soft blue as leading colours, dark navy text.
- A small world of cars and roads: crisp vector cars, a curved road with a dashed centre line, small road marks, light clouds. Minimal, only where it adds (login, home, loading, the approval moment).
- Not military, not operational, no radar, no dark dominant backgrounds, no racing game, no heavy 3D, no IDF symbols.
- Lucide icons (named in the brief).
- Hebrew only, RTL, Asia/Jerusalem.

## Signature moment (pinned)

After an approval is saved on the server: a small car drives along a short curved road, a clear check appears, and "הנסיעה אושרה! 🚗". Once per approval action, only after server success, never on failure, short and smooth, iPhone-friendly, reduced-motion aware.

## Decided in build

- Typeface: Rubik (variable, self-hosted). Rounded and friendly, full Hebrew coverage, avoids the generic default sans.
- Status colours: pending orange, approved green, rejected red, cancelled gray, maintenance red (brief §10, §12).
- Toasts at the top on phones so they never cover the bottom navigation or primary buttons (brief §18).
- Light theme only: the brief asks for a light interface and no dark dominant backgrounds.
