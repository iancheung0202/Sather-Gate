# Design rules

Adapted from proctor-suite's design system and review checklist. Read this before changing anything in `web/src`.

## What every screen must do

1. **One job per screen.** The page name says what it is for, and its one main action sits at the right of the page header.
2. **Familiar before novel.** Use the controls in `web/src/ui.tsx` (Button, Sheet, Card, SaveSection, Labeled, the `.seg` switch). Do not build a new control when one of these fits.
3. **State, feedback, recovery.** Every action shows that it is running, that it worked, or what went wrong and what to do next, in words.
4. **Staff should never have to guess.** A disabled button says why. An empty list says what to do next. Anything that cannot be undone asks first.

## Tokens

- Every raw colour is defined once at the top of `web/src/index.css`. Components use the names (`bg-surface`, `text-muted`, `border-line`), never a hex value. The Discord preview (`.dc`) is the one exception: it uses Discord's own colours on purpose.
- **Blue is action. Green, amber and red are state. Gold is the brand mark only.** One primary (filled blue) button per screen or dialog.
- Colour is never the only signal: a state always has a word or an icon as well.
- Type: 14px body, 13px for hints and table headers, 20px section and page titles. Sentence case everywhere. Numbers that line up use `tabular-nums`.
- Radius: 6px controls, 10px cards, 999px chips. Spacing comes in steps of 4px; cards are 20px inside and 18px apart.
- Light and dark themes both have to work. Check both.

## Layout

- Sidebar 240px with the pages, then who is logged in, theme and Log out at the bottom. It becomes an icon rail on tablets and a menu on phones.
- Page header: page name, count chips, then the page's action on the right.
- Settings-like pages are a single 600px column of titled sections. Each section that saves to the server has its own Save button and says "Saved".
- Personal settings (this device only) and site-wide settings (all staff) are under separate headings.
- Tables scroll inside their own box. The page itself never scrolls sideways.

## Sizes to check

360, 390, 820 and 1440 pixels wide. On phones every control is at least 36px tall and nothing is hidden: a control that does not fit moves to its own line.

## Words

- Say what the button does: "Post in #rules", "Remove staff", not "OK" or "Submit".
- Staff, not verifiers. Students, not users.
- Errors say what happened and what to do, without codes.

## Before sending a change

- [ ] Hover, pressed, keyboard focus, disabled, loading and error state for each new control
- [ ] All four widths, light and dark
- [ ] Dialogs: focus goes in, Escape closes, focus returns
- [ ] No raw colours outside the token block, no new font sizes
- [ ] `npx tsc --noEmit` and `npm run build` pass in `web/`
