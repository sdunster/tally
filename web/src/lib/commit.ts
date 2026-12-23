import { commitMutation } from "react-relay";
import type {
  Environment,
  GraphQLTaggedNode,
  MutationConfig,
  MutationParameters,
} from "relay-runtime";

/** `commitMutation` as a promise, for changes made outside a component. */
export function commit<T extends MutationParameters>(
  environment: Environment,
  mutation: GraphQLTaggedNode,
  variables: T["variables"],
  config: Pick<MutationConfig<T>, "updater" | "optimisticUpdater"> = {},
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
