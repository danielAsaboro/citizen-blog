# Citizen Blog: design direction

- **Product.** Citizens report how politicians spend public money, under a pseudonym or with no name at all, and other citizens confirm or dispute each report. Nobody can take a post down, because every reader keeps a copy.
- **Character.** Steady, exact, quietly defiant.
- **World.** A newsroom's paper trail: ledger paper, receipts, carbon copies, the rubber stamp a clerk brings down on a document.
- **Moments.**
  1. The report is a receipt. The amount is set large in a serif, the claims are line items, the bottom edge is torn.
  2. A politician's ledger: one bar comparing what citizens reported against what has been confirmed.
- **Signature.** The stamp. A report's status (Open, Confirmed, Disputed) is an ink stamp set slightly askew, in the one accent colour. It appears on reports and nowhere else.

## System

- Type: SF Pro (system) for the interface; Newsreader for headlines and money.
- Neutrals: warm paper ramp in light, warm ink ramp in dark. Surfaces never read as a colour.
- Accent: stamp vermilion, `#B8361E` light / `#E2674B` dark. Primary action, selection, the stamp, nothing else.
- Semantic: confirmed `#2F7A4F`, disputed is the accent itself.
- Glass: iOS 26 Liquid Glass only for chrome that floats over content (tab bar, toolbars, the compose action). Content is never glass.
- Radii: controls 10, cards 16, sheets 24. Nested radii subtract padding.
- Icons: SF Symbols, one weight (regular), sized with the text beside them.
- Motion: one curve; feedback 150 ms, entering 250 ms. The stamp lands with a short press, not a bounce.

References collected from Dribbble are in `references/`. Taken from them: editorial serif on calm paper ("Where does my tax go?"), dossier and case-file framing. Avoided: neon dark maps and glowing dashboards.
