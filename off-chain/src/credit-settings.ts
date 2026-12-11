import {
  applyParts,
  proposeParts,
  proposalTiming,
} from "@contracts-library/meshjs";
import { deserializeDatum, TxBuilder } from "@meshsdk/core";
import type { ConStr, NetworkInput, TxWallet } from "@meshsdk/core";
import type { GiftCardProvider } from "./contract.js";
import { findSettingsUtxo } from "./contract.js";
import {
  settingsRefFor,
  settingsScriptFor,
  chainTime,
  type SettingsDeployment,
} from "./settings.js";
import { decodePricingRecord, pricingData } from "./liquidity.js";
import type { Pricing } from "./economics.js";

export async function creditSettings(
  provider: GiftCardProvider,
  network: NetworkInput,
  wallet: TxWallet,
  d: SettingsDeployment,
) {
  if (d.applyDelay <= 0)
    throw new Error("Credit parameters require a positive apply delay.");
  const utxo = await findSettingsUtxo(provider, settingsRefFor(d, 0));
  if (!utxo?.output.plutusData) throw new Error("Missing credit Settings.");
  const [current, pending, when] = deserializeDatum<ConStr>(
    utxo.output.plutusData,
  ).fields as ConStr[];
  const next =
    Number(pending.constructor) === 0
      ? decodePricingRecord(pending.fields[0] as ConStr)
      : null;
  const nextApply =
    Number(when.constructor) === 0
      ? Number((when.fields[0] as { int: bigint }).int)
      : null;
  const datum = {
    current: pricingData(decodePricingRecord(current)),
    next: next ? pricingData(next) : null,
    nextApply,
  };
  const script = settingsScriptFor(d),
    auth = { kind: "key", hash: d.authKeyHash } as const;
  const builder = new TxBuilder({ provider, network });
  return {
    async propose(p: Pricing, ttlMs: number) {
      const timing = {
        validFrom: await chainTime(provider),
        applyDelay: d.applyDelay,
        ttlMs,
      };
      return {
        tx: await builder.build(
          proposeParts({
            ...timing,
            script,
            settingsUtxo: utxo,
            datum,
            newValue: pricingData(p),
            proposeAuth: auth,
          }),
          { payer: wallet },
        ),
        after: proposalTiming(timing).nextApply,
      };
    },
    async apply() {
      const validFrom = await chainTime(provider);
      if (nextApply === null || validFrom < nextApply)
        throw new Error("Credit Settings apply delay has not elapsed.");
      return builder.build(
        applyParts({
          validFrom,
          script,
          settingsUtxo: utxo,
          datum,
          applyAuth: auth,
        }),
        { payer: wallet },
      );
    },
  };
}
