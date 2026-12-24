// Uses @canup/ui as an app does, so the starter kit's type check and lint
// check what npm serves: copied into the kit by try-from-npm.sh.
import { Button, Rows } from "@canva/app-ui-kit";
import {
  ActionButton,
  SubscriptionStatus,
  useAction,
  useCredits,
  useSubscription,
} from "@canup/ui";
import { useIntl } from "react-intl";

type Caption = { text: string };

export const CanupProbe = ({ onCaption }: { onCaption: (text: string) => void }) => {
  const intl = useIntl();
  const { run, loading } = useAction<Caption>("generate-text");
  const { credits, refetch } = useCredits("add-caption");
  const { hasPaidPlan } = useSubscription();
  return (
    <Rows spacing="2u">
      <ActionButton action="add-caption" onSuccess={() => onCaption("")} variant="primary">
        {intl.formatMessage({ defaultMessage: "Add caption", description: "Button" })}
      </ActionButton>
      <ActionButton<Caption>
        action="generate-text"
        params={{ prompt: "" }}
        onSuccess={(result) => onCaption(result.text)}
        onError={(error) => onCaption(error.code)}
        variant="secondary"
      >
        {intl.formatMessage({ defaultMessage: "Generate", description: "Button" })}
      </ActionButton>
      <Button
        variant="secondary"
        disabled={loading || !hasPaidPlan || credits?.remaining === 0}
        onClick={() => void run({ prompt: "" }).then((r) => onCaption(r.text)).finally(refetch)}
      >
        {intl.formatMessage({ defaultMessage: "Run", description: "Button" })}
      </Button>
      <SubscriptionStatus />
    </Rows>
  );
};
