# Video: "Printed live"

Under 3 minutes (rule: < 3 min). Target 2:30. Judged from the submission, often muted, so every claim is on screen as
text, and every figure comes from a real transaction captured in the take (`internal/film/film/take.json`).

**Film language (not the earlier films' template):** the stage is security paper; the app is shown as a printed
plate with crop and registration marks and the live URL as a printer's imprint in the margin; chapters are plates
numbered in numbering-machine red and stamped in; captions are printed word by word as they are spoken, never shown
ahead; the score is a clock ticking once a second (the price falls on every tick) with a numbering-machine strike on
every stamp; the core shot is a split screen of two chains at once; the end card is the sold-out sheet itself.

## Shots and narration

Each line is one caption and one voice take. `{…}` figures are filled from the take.

### 00 · Hook (0:00–0:12)
Two blank notes side by side, one with Base's mark, one with Unichain's. "Lot 002 of 2" on both. A clock ticks.
> One lot is left.
> Two buyers, on two different chains, bid for it in the same second.
> Who gets it?

On screen: **1 lot · 2 chains · the same second**

### Plate 01 · The live sale (0:12–0:32)
The live page at dwindle-weld.vercel.app, framed as a plate. Camera: the sheet, then the price ticking down.
> This is Dwindle: one supply, sold on Base and Unichain at once.
> It's a Dutch auction, and the price falls every second.
> Every lot on this sheet was numbered by one count.

### Plate 02 · One count (0:32–0:52)
The homepage's race diagram, playing (the real mechanism, real transactions).
> Neither chain decides its own bids.
> Each bid's log goes to one reactive contract on Reactive Lasna, which keeps the only count.
> The next serial, or once the count is full, a refund.
> The answer goes back to the chain the bid came from.

### Plate 03 · The race, live (0:52–1:30)
Split screen: a Base bidder (left) and a Unichain bidder (right) on a fresh sale of 2 lots, the sheet between them.
Four bids are clicked in the same second, two per chain. Label: REAL TRANSACTIONS · OUR TEST WALLETS.
> Here it is, live: a sale of two lots.
> Four bids at once, two on Base and two on Unichain.
> Lasna counts them in the order it sees them.
> Two get serials: {won}.
> Two find the count full.
Stamp moment: the refund lands, zoomed: "The sheet sold out first. Your ETH came back on {chain}." REFUNDED stamp.
> This bid came back on {refundChain}, the whole of it, {refundSecs} seconds after it was placed.

### Plate 04 · Never one too many (1:30–1:50)
The sold-out page (2/2, SOLD OUT stamp), then the audit page for the same sale: PASS rows.
> Two lots, two serials, each on exactly one chain.
> The audit rebuilds every serial from both chains, not from this site.

### Plate 05 · Check it yourself (1:50–2:08)
Real terminal output, re-set on paper: `cast call` reading the count on Lasna; `ownerOf` on both chains; `audit.mjs` PASS.
> You don't have to trust the page.
> One call reads the count on Lasna; one script checks every lot on both chains.
> No wallet, and no keys.

### Plate 06 · If Reactive stops (2:08–2:20)
The terms ledger row and the live reclaim transaction.
> And if delivery ever stalls, nobody's ETH is stuck.
> After the window, the bidder takes it back, and a late fill is voided.
> It can sell fewer, never more.

### End card (2:20–2:30)
The sold-out sheet, every lot stamped. "Never one unit too many." in engraved type. Imprint line in the margin:
dwindle-weld.vercel.app · github.com/carlton-source/dwindle · node contracts/script/audit.mjs <saleId>
> Dwindle. Never one unit too many.

## Honest labels on screen
- "Real transactions · Base Sepolia, Unichain Sepolia, Reactive Lasna" on every plate that shows the app.
- "Our test wallets" on the race (the bids are the project's own, as on the site).
- Any speed-up is labelled with its factor.
