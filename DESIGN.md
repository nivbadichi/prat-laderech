# DESIGN.md – פרט לדרך

Light & Friendly Road (from the brief, §17). Operate mode: clarity first, character in small details.

## Colour (all checked for text contrast on white, WCAG AA)
- canvas `#F3F8FD` (page), surface `#FFFFFF` (cards), cloud `#E8F3FC` (soft fills)
- ink `#10304F` (text, navy), ink-soft `#4A6178` (secondary text, 6.4:1), line `#D9E6F2`
- brand `#1C6FC4` (sky blue, buttons; white text 5.0:1), brand-strong `#15589C`, brand-soft `#E3F0FB`, sky `#7CC0EE` (illustration only)
- status: pending `#A34A00` on `#FFF1DE`, approved `#16703F` on `#E2F4E9`, rejected/maintenance `#B3261E` on `#FDE7E5`, cancelled `#56677A` on `#EEF2F6`

## Type
Rubik Variable (self-hosted). Body 16px (no iOS input zoom). Page title 24/28 semibold, section 18 semibold, meta 14.

## Shape and depth
Cards radius 16px, inputs and buttons 12px, pills only for status badges and small chips. One soft shadow `0 1px 2px rgb(16 48 79 / .05), 0 4px 16px rgb(16 48 79 / .06)`.

## World
Small vector car (sky body, white windows, navy wheels), curved road with dashed centre line, light clouds. Used on login, home hero, empty states, loading, and the approval moment only.

## Motion
One authored moment: the approval car drives a curved road (≈1.4s, ease-in-out on the path, ease-out on the check), then "הנסיעה אושרה! 🚗". Reduced motion: no driving, the check and text fade in. Everything else: 150–200ms ease-out state changes only.

## Layout
Mobile first. Bottom navigation with safe-area padding on phones; a right-side navigation rail (RTL) from 1024px. Tables become cards below 768px.
