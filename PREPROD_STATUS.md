# Cardano Preprod provider setup

The hackathon requires deployment to Cardano Preprod. The frontend, replay driver and receipt verifier require genesis network magic 1. An earlier Demeter configuration returned Preview magic 2. The configured Demeter port now returns magic 1 and genesis start time 1654041600. [Hackathon requirements](https://alwaystrue.io/hackathon)

## Runner configuration

Choose one provider and place its credential in the ignored root `.env.local`. The frontend reads credentials on the server. The browser uses the loopback `/chain` proxy.

| Provider | Resource | Environment variables |
| --- | --- | --- |
| Demeter | Cardano Blockfrost API port on **Preprod** | `DEMETER_PREPROD_URL=https://cardano-preprod.blockfrost-m1.dmtr.host/api/v0` and `DEMETER_API_KEY` set to the port key |
| Blockfrost.io | Existing Cardano project on **Preprod** | `BLOCKFROST_PREPROD_PROJECT_ID` set to its project ID beginning with `preprod`. This selects the official endpoint and takes precedence over Demeter. |

For new access, create a Blockfrost port in the [Demeter console](https://console.demeter.run) and select **Cardano Preprod**. The existing verified port also works. Blockfrost.io closed new account registration and schedules Preprod shutdown for December 30, 2026. [Service notice](https://blog.blockfrost.io/blockfrost-is-shutting-down/)

Run `just preprod-check` to print the actual network magic. Restart `just frontend` after changing credentials. Verification only needs a provider credential. A new replay also needs the three test-only wallet variables in [.env.example](.env.example). [Blockfrost API](https://docs.blockfrost.io/) · [Demeter Blockfrost](https://demeter.run/docs/blockfrost)

## Native MeshJS provider checks

With MeshJS 2.0.1, both `KoiosProvider("preprod")` and `BlockfrostProvider` through the Demeter proxy returned the same block hash, protocol parameters (linear fee coefficient 44), all three cost-model entries, matching wallet UTxO balances and the five initial setup transactions. The shared observed tip was `3500b93f88d59b7edf02352d10d71462526cd0c1571894974bbb6232ec12b4a7`. The replay uses Blockfrost-compatible transaction submission and receipt input-lineage queries. Koios was exercised as an independent reader. No Koios transaction submission or official Blockfrost.io credential was tested. [MeshJS Koios](https://meshjs.dev/providers/koios) · [Replay record](JUDGES.md)
