# InvoiceFlow presenter notes

## 1. InvoiceFlow

Short speaking cue: We help suppliers receive money sooner after their buyers approve an invoice. Partners supply the lending money.

Supporting detail: InvoiceFlow helps suppliers get paid early on invoices their buyer has approved. Lenders fund against a shared principal limit, and repayment follows terms fixed in advance. The company supplies the platform rather than lending its own balance sheet.

## 2. The goods are sold. Payment is 45 days away

Short speaking cue: Imagine delivering ten million naira of goods and waiting forty-five days for payment. You need to restock now. The sale is complete, but the cash is not available.

Supporting detail: Keep the problem specific. Existing factoring and bank receivables discounting are alternatives. We need to show the pilot improves the selected customer workflow, not claim a new market category. The invoice signature alone does not establish delivery or legal enforceability. The naira story is illustrative, not a real customer case.

## 3. Start with one distributor and its suppliers

Short speaking cue: Start with one distributor and the suppliers already selling to it. Bring in a financing partner. Lagos is a target to test, not an existing relationship.

Supporting detail: The early customer is a partner-led supplier network. Ask an accelerator for introductions to a distributor AP lead and an established financing partner. Financing partners are prospective customers and capital providers, not existing relationships.

## 4. Get part of the invoice paid early

Short speaking cue: The buyer confirms, a lender advances, and the buyer later repays. The supplier pays a disclosed fee for getting cash earlier. Participating lenders share one limit.

Supporting detail: The second pool is an expansion capability, not a condition for the first sale. The shared limit applies to participating on-chain pools, not external invoice assignments. Each pool has one active loan, so the prototype still needs institutional workflow hardening.

## 5. We have tested the full payment cycle

Short speaking cue: We built and checked the full cycle on Cardano testnet, including part payment and default. This is working technical evidence, not customer traction.

Supporting detail: Evidence: https://github.com/datharnu/Debit-rails/blob/c6a532a664bb0e2a5e292447b714571426a8b9f1/evidence/milestone-2/preprod-verification.json and evidence/library-extension/settings-preprod-verification.json at that commit. All six settlements belong to the market-pool replay. Test evidence is not customer adoption, legal validation or a security audit.

## 6. Each party has a reason to use it

Short speaking cue: Suppliers can restock sooner, buyers keep their payment dates, and lenders can see participating advances. We still need to validate that people will pay for this.

Supporting detail: The buyer has to see a reason to sign acceptance. Supplier liquidity and retaining agreed payment dates are the proposed incentives. Lenders still need off-chain credit judgment and collection rights. Do not describe on-chain transparency as protection against all fraud.

## 7. Our fee: $104 on an $8,000 advance

Short speaking cue: On this example we earn 104 dollars. Twenty-nine paid advances make about three thousand dollars in gross revenue. That is not profit: operating costs and losses matter.

Supporting detail: The platform earns origination plus a share of financing income. No separate subscription revenue is assumed. 29×104=$3,016 gross revenue, not profit. ceil(3000/(104-20))=36. At 29 invoices/month, 29×8000×45/30=$348,000 deployed capital. At 36, deployed capital is $432,000, or $540,000 committed at 80% utilization. Costs and rates are unmeasured assumptions. One unrecovered $8,000 principal loss consumes 8000/216=37.04 good invoices of gross lender income. Origination is additional to the 3% interest. No promise of commercial profitability.

## 8. Grow one supplier network at a time

Short speaking cue: First prove repeat use in one network. Then use partner and accelerator introductions to reach more distributors.

Supporting detail: A partner already serving buyers can distribute the workflow more efficiently than recruiting unrelated suppliers individually, but this remains a hypothesis. Track acquisition cost, time to first usable cash, repeat usage and delinquency. Do not spend for broader distribution before the first customer economics work.

## 9. Built by me. Next, bring in the right partners

Short speaking cue: I built the prototype. Now we need financing expertise, legal checks and an independent security review. We also need a clear currency and collections plan.

Supporting detail: Current prototype uses TEST_USD. Naira funding/reconciliation is proposed work, not a production settlement feature. For any stablecoin flow a named party must manage FX, conversion and repayment currency. No conversion provider is contracted. Do not invent founder credentials or imply underwriting expertise. Real-money release depends on legal feasibility, security remediation and committed partner capital. Loss sensitivity: one unrecovered $8,000 principal loss consumes about 37 invoices of $216 gross lender income. Naira bank settlement is not yet integrated.

## 10. $40,000, with a decision after the first $20,000

Short speaking cue: Invest twenty thousand dollars first to validate demand and secure written partner commitments. Release the next twenty thousand only if that succeeds. Lending money comes separately.

Supporting detail: Stage 1 deliverables: ten documented interviews, signed written pilot commitments from a distributor and financing partner, and legal review of the route. Stage 2 requires successful Stage 1 and a separately funded lending facility. A security review must precede real-money activity and findings must be addressed. The six-month Stage 2 budget assumes lean founder-led delivery, not a fully staffed operation. $3,000 monthly fixed costs in the economics example are illustrative steady-state costs, not a quoted delivery budget. The investor can lose the full initial $20,000 if validation fails. The gate limits initial funding exposure, not investment risk. Commercial launch can need more funding.

