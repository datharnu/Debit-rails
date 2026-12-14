# InvoiceFlow business pitch

[Submission PDF](InvoiceFlow-Pitch.pdf) · [Website deck](index.html) · [Presenter notes](PRESENTER_NOTES.md) · [Illustrative economics](economics.json)

The PDF is the primary pitch deliverable. The 10-slide website has arrow-key and Space navigation, Home/End, Esc for overview, and P for notes. Open `index.html` locally, or run `just frontend` from the repository and visit `/pitch/`. Vite copies the static site from `off-chain/web/public/pitch/` without changing protocol code. The hosted route will exist after deployment; it is not claimed as published yet.

The editorial paper-and-ledger treatment and interaction pattern take inspiration from the builder's Brake website deck. InvoiceFlow's content, diagrams and deck implementation are newly authored. The product image is an actual screenshot of InvoiceFlow. No Brake fonts, code or third-party imagery are copied.

## Commercial assumptions

The $8,000 / 45-day example illustrates proposed pricing, not a customer quote. A 3% financing charge plus a 1% origination fee is a 4% total charge on gross principal. Proposed protocol revenue is $104. A 10% recourse holdback would reduce immediately usable cash to $7,200, making that charge 4.44% of immediately usable cash. The 10% income-share assumption differs from the primary test fixture's 20% and is not a claim about that historical deployment.

The funding ask is $20,000 for validation in months 1–3 and $20,000 for a pilot in months 4–9, conditional on successful validation. Stage 1 targets ten customer interviews, written commitments from one distributor and one financing partner, and a checked legal route. Stage 2 targets a completed security review, remediation before real funds, and one distributor with five suppliers using real invoices. These are future milestones, not achieved results.

The $3,000 monthly fixed cost and $20 variable cost are unmeasured assumptions. At $84 contribution per paid invoice, 36 invoices cover $3,000 before tax or additional protocol-borne losses. $432,000 of fully utilized capital follows from 36 × $8,000 × 45/30, with steady arrivals and on-time repayment. An 80% utilization assumption increases the facility to $540,000 before other buffers. That capital comes from a prospective financing partner, separately from the $40,000 pilot-development ask.

Naira funding and repayment are the proposed Lagos pilot design, subject to partner and legal feasibility. They are not implemented bank settlement or currency integrations. Lagos is a target-market hypothesis. The record contains no customer interviews, signed pilots or revenue. Legal and security budgets are unquoted estimates.

## Rebuild

Run `python3 scripts/build-pitch.py` from the repository root. This checks the economics and produces editable HTML, notes and the deployment copy. Print `pitch/index.html` in Chrome with backgrounds enabled, no browser headers or footers, and the CSS page size. Save to `pitch/InvoiceFlow-Pitch.pdf`, then rerun the builder to refresh the website's downloadable PDF. Do not run the protocol build to regenerate the pitch.

The deck cites test evidence from submitted code commit `c6a532a664bb0e2a5e292447b714571426a8b9f1`; it does not claim that the current worktree or any later commit is the submitted implementation. Evidence remains in the original journals and reports.

The public hackathon schedule lists PDF upload by **15 December 2026, 18:00 UTC** (16 December, 02:00 Shanghai). Follow any earlier deadline communicated directly by organizers. Source: https://alwaystrue.io/hackathon
