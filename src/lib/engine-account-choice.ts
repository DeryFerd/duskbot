import type { ModelSelection } from "../../shared/wire";
import { accountsLike, addedAccount, keysLike } from "../../shared/engine-accounts";
import type { InstanceInfo } from "@/state/instance-info";

export const REMOVED_ACCOUNT = "removed";

export interface AccountChoice {
  value: string;
  options: Array<{ value: string; label: string }>;
  removed: boolean;
  /** The choice is between saved API keys, not signed-in accounts. */
  keys?: true;
}

/** The signed-in accounts, or the saved API keys, of the provider a bot runs on, for the bot's Account row; null when
 * there is nothing to choose: one account or key, or an AI that has neither. */
export function accountChoice(instances: readonly InstanceInfo[], instanceId: string): AccountChoice | null {
  const removed = !instances.some((instance) => instance.instanceId === instanceId) && Boolean(addedAccount(instanceId));
  const signedIn = accountsLike(instances, instanceId);
  const accounts = (signedIn.length ? signedIn : keysLike(instances, instanceId))
    .filter((instance) => instance.instanceId === instanceId || instance.snapshot.state === "available");
  if (accounts.length < (removed ? 1 : 2)) return null;
  const named = (instance: InstanceInfo) => {
    const email = instance.snapshot.account?.email;
    const twin = accounts.some((other) => other !== instance && other.displayName === instance.displayName);
    return twin && email ? `${instance.displayName} · ${email}` : instance.displayName;
  };
  return {
    value: removed ? REMOVED_ACCOUNT : instanceId,
    removed, ...(signedIn.length || removed ? {} : { keys: true as const }),
    options: accounts.map((instance) => ({ value: instance.instanceId, label: named(instance) })),
  };
}

/** The same model on another account: kept when that account offers it, else that account's default. */
export function onAccount(selection: ModelSelection, account: InstanceInfo): ModelSelection {
  const offered = account.models.options.length === 0 || account.models.options.some((option) => option.id === selection.model);
  if (offered) return { ...selection, instanceId: account.instanceId };
  return { instanceId: account.instanceId, model: account.models.default, ...(selection.effort ? { effort: selection.effort } : {}) };
}
