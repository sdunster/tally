import { commitMutation } from "react-relay";
import type {
  Environment,
  GraphQLTaggedNode,
  MutationConfig,
  MutationParameters,
} from "relay-runtime";

export type MutateConfig<T extends MutationParameters> = Pick<
  MutationConfig<T>,
  "updater" | "optimisticUpdater"
>;

/** Send a mutation, as a promise of its response. */
export function mutate<T extends MutationParameters>(
  environment: Environment,
  mutation: GraphQLTaggedNode,
  variables: T["variables"],
  config: MutateConfig<T> = {},
): Promise<T["response"]> {
  return new Promise((resolve, reject) => {
    commitMutation<T>(environment, {
      ...config,
      mutation,
      variables,
      onCompleted: (response) => resolve(response),
      onError: reject,
    });
  });
}
