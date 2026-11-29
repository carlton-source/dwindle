# Video: "Printed live"

Under 3 minutes (rule: < 3 min). Target 2:30. Judged from the submission, often muted, so every claim is on screen as
text, and every figure comes from a real transaction captured in the take (`internal/film/film/take.json`).

**Film language (not the earlier films' template):** the stage is security paper; the app is shown as a printed
plate with crop and registration marks and the live URL as a printer's imprint in the margin; chapters are plates
numbered in numbering-machine red and stamped in; captions are printed word by word as they are spoken, never shown
ahead; the score is a clock ticking once a second (the price falls on every tick) with a numbering-machine strike on
every stamp; the core shot is a split screen of two chains at once; the end card is the sold-out sheet itself.

## Shots and narration (as cut, 2:17)

Each line is one caption and one voice take. Figures come from the take and the chains (docs/evidence/film/).

### Hook (0:00–0:12)
Two blank notes, 001 and 002; four bid tags, two from Base and two from Unichain; "4 bids · 1 second"; then the claim.
> Two lots are left.
> Four buyers, on two different chains, bid within one second.
> Who gets them, and what happens to the others?

### Plate 01 · The live sale (0:12–0:27)
> This is Dwindle: one supply, sold on Base and Unichain at once.
> It's a Dutch auction, and the price falls every second.
> Every lot on this sheet was numbered by one count.

### Plate 02 · One count (0:27–0:54)
First an illustration, labelled "without one count · what Dwindle prevents": each chain's own count prints both lots, "4 of 2 sold" struck out. Then the homepage diagram (real transactions from Sale No. 3), played a step at a time with the lines.
> With a count on each chain, all four of these bids would win, and four of two are sold.
> Here, neither chain decides its own bids.
> Each bid's log goes to one reactive contract on Reactive Lasna, which keeps the only count.
> The next serial, or, once the count is full, a refund.
> The answer goes back to the chain the bid came from.

### Plate 03 · The race, live (0:54–1:25)
Split screen of Sale No. 15 on the production site; between the plates, the chains' record replayed beside the page: the four bids with their blocks, Lasna blocks 9,559,545 and 9,559,546, each settlement.
> Here it is, live: a fresh sale of two lots.
> Four bids within one second, two on Base and two on Unichain.
> Lasna decides them in order: two in one block, two in the next.
> Base gets No. 001, and Unichain gets No. 002.
> The other two find the count full.
> This Unichain bid came back on Unichain, all of it, three seconds after the block it landed in.

### Plate 04 · The audit (1:25–1:36)
> Two lots, two serials, each on exactly one chain.
> The audit rebuilds every serial from both chains, not from this site.

### Plate 05 · Check it (1:36–1:49)
Real output of the read-only checks, recorded after the race (the one error line decoded beside it).
> You don't have to trust the page.
> One call reads the count on Lasna, and one script checks every lot on both chains.
> Anyone can run this, with no wallet.

### Plate 06 · A stall (1:49–2:10)
The recorded stall on a separate test deployment (300 s window): bid never decided, early reclaim refused, reclaim after the window, never delivered late.
> And if delivery ever stalls, nobody's ETH is stuck.
> Here, a reactive contract ran out of funds mid-sale, and one bid was never decided.
> After the window, its bidder took the ETH back, on Base.
> It can sell fewer, never more.

### End card (2:10–2:17)
The sold-out sheet of Sale No. 15 (B 001, U 002), the thesis, the URL and repo, the full audit command, "Built on the Reactive Network".
> Dwindle. Never one unit too many.

## Honest labels on screen
- "Real transactions · Base Sepolia, Unichain Sepolia, Reactive Lasna" on every plate that shows the app.
- "Our test wallets" on the race (the bids are the project's own, as on the site).
- Any speed-up is labelled with its factor.
