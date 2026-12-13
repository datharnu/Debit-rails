# Judge frontend on Vercel

Set the Root Directory to the repository root (`.`). The committed Vercel configuration builds the Aiken blueprint and the browser bundle, serves the app, and routes chain requests through server-side functions.

## Production environment

| Variable | Value |
| --- | --- |
| `DEMETER_API_KEY` | Key for the existing Demeter Cardano **Preprod Blockfrost** port |
| `FAUCET_MNEMONIC` | Dedicated Preprod-only faucet wallet recovery phrase, space separated. Fund its payment address with faucet tADA. |
| `UPSTASH_REDIS_REST_URL` | HTTPS REST URL from your Upstash Redis database |
| `UPSTASH_REDIS_REST_TOKEN` | Write-capable REST token from that database |
| `FAUCET_ENABLED` | `false` initially. Set to `true` and redeploy when faucet funding and Redis are ready. Set to `false` and redeploy to disable funding. |

Add the credentials in the host dashboard. The faucet allocates 150 tADA per accepted request, up to one per address, three per IP and 25 globally per UTC day. Atomic Redis counters persist across deployments using the same database. A failed or uncertain delivery counts toward the limits. A two-minute lease spaces requests to protect the faucet wallet from overlapping spends.

Vercel Marketplace Upstash Redis can supply `KV_REST_API_URL` and `KV_REST_API_TOKEN` directly. The server uses the Marketplace pair when both values are present. With a standalone Upstash database, the explicit pair above is used.

## Judge flow

The homepage leads with **Explore two-pool financing**, the recorded v2 evidence walkthrough. To create a fresh original v1 session, select **Run the original v1 demo**. The progress panel offers one action at a time, beginning with creating a test wallet, requesting test ADA and preparing the three demo roles after funding confirms. The buyer wallet funds the session and creates a buyer-specific registry and pool. The supplier and lender keys live in the open tab. Follow the sequence shown after setup and wait for each Preprod confirmation.

`/status` checks the network and lists the published policy IDs. `/verify-receipts` fetches the confirmed full-repayment history and recomputes the lender credit, supplier payout, protocol fee and remaining reserve. Its published evidence ends at settlement.

The browser smoke test reads the public receipt. It does not request faucet funds or submit a judge session.

## Browser test

Run `just frontend` locally with your Preprod read credential or set `JUDGE_URL` to the hosted app. With Playwright installed, run `node off-chain/e2e/judge-browser.mjs`. Set `PLAYWRIGHT_MODULE` to its absolute module path if installed externally. Set `CHROME_PATH` to an installed Chrome executable or install Chromium through Playwright. The test covers extension-free wallet creation, persistence on reload, role navigation, network status and verification of real Preprod outputs.

With the hosted faucet enabled and funded, set `JUDGE_FUNDED_E2E=1` to run the funded browser lifecycle. It consumes one faucet allowance and submits Preprod-only transactions.

## Two-pool evidence and controls

`/shared-financing` opens the recorded two-pool Preprod walkthrough, live receipt verification and separate connected-wallet controls. The Vercel rewrite serves the app on direct navigation. This view uses public deployment data; it never includes the replay wallet keys. The recorded pools are empty. Phases 3/4, DAO disputes and vesting remain roadmap. See [the judge guide](JUDGE_WALKTHROUGH.md) for the rehearsal, pending-attempt recovery and known limits.

## Existing production Git deployment

The existing `odunayo/invoice-flow` project is linked to `datharnu/Debit-rails`, production branch `main`, with root directory `.`. The Settings release confirmed that a push triggers Vercel deployment. Check the Vercel status on the exact commit, wait for Ready, then verify the public route; a push alone is not a completed deployment check. The published Settings proof section links to the separate before/after draw receipts, while the primary walkthrough keeps its original pool ABI.
