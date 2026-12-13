import assert from "node:assert/strict";
import {
  applyRedeemer,
  authorizationParts,
  settingsDatumToData,
} from "@contracts-library/meshjs";
import {
  TxBuilder,
  TxBuildError,
  output,
  spend,
  validity,
  type Data,
  type NetworkInput,
  type TxWallet,
  type UTxO,
} from "@meshsdk/core";
import { settingsScriptFor, type SettingsDeployment } from "./settings.js";
import type { ChainProvider } from "./node.js";

/** Evaluate a slot-valid interval wholly before activation. Never signs or submits. */
export async function rejectEarlySettingsApply(
  provider: ChainProvider,
  network: NetworkInput,
  wallet: TxWallet,
  deployment: SettingsDeployment,
  settings: UTxO,
  after: number,
  next: Data,
) {
  let unsignedTx: string | undefined;
  await assert.rejects(
    () =>
      new TxBuilder({ provider, network }).build(
        [
          spend.plutus({
            utxo: settings,
            script: settingsScriptFor(deployment),
            redeemer: { data: (tx) => applyRedeemer(tx.output("early-apply")) },
          }),
          output({
            label: "early-apply",
            address: settings.output.address,
            value: settings.output.amount,
            datum: {
              type: "inline",
              data: settingsDatumToData({
                current: next,
                next: null,
                nextApply: null,
              }),
            },
          }),
          ...authorizationParts(
            { kind: "key", hash: deployment.authKeyHash },
            undefined,
          ),
          validity({ from: after - 10000, until: after - 2000 }),
        ],
        { payer: wallet },
      ),
    (error: unknown) => {
      if (!TxBuildError.is(error, "EVALUATION_FAILED")) return false;
      unsignedTx = (error as { details?: { tx?: string } }).details?.tx;
      return true;
    },
  );
  assert.ok(
    unsignedTx,
    "Evaluation failure must include the attempted transaction.",
  );
  return {
    category: "validator evaluation; not submitted",
    errorCode: "EVALUATION_FAILED",
    from: after - 10000,
    until: after - 2000,
    unsignedTx,
  };
}
