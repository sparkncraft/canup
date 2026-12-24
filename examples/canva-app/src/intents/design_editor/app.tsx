import { useState } from 'react';
import { Alert, FormField, Rows, Text, TextInput } from '@canva/app-ui-kit';
import { addElementAtPoint, addElementAtCursor } from '@canva/design';
import { useFeatureSupport } from '@canva/app-hooks';
import { ActionButton, SubscriptionStatus } from '@canup/ui';
import * as styles from 'styles/components.css';

export function App() {
  const [prompt, setPrompt] = useState('');
  const [returnedNoText, setReturnedNoText] = useState(false);

  const isSupported = useFeatureSupport();
  const addElement = [addElementAtPoint, addElementAtCursor].find((fn) => isSupported(fn));

  const handleResult = async (actionResult: unknown) => {
    const text =
      actionResult && typeof actionResult === 'object' && 'text' in actionResult
        ? String((actionResult as { text: unknown }).text)
        : null;

    // The text on the canvas is the confirmation of a successful run. The hint
    // is for a developer whose action returns no `text` yet.
    setReturnedNoText(text == null);

    if (text != null && addElement) {
      await addElement({ type: 'text', children: [text] });
    }
  };

  return (
    <div className={styles.scrollContainer}>
      <Rows spacing="2u">
        <FormField
          label="Prompt"
          control={(props) => (
            <TextInput
              {...props}
              value={prompt}
              onChange={(value) => {
                setPrompt(value);
              }}
              placeholder="Enter a prompt..."
            />
          )}
        />
        {/* Action panel: the button plus its live credit status, one drop-in
            (ActionButton renders ActionCredits below itself by default, and
            an error alert when a run fails). */}
        <ActionButton
          action="generate-text"
          params={{ prompt }}
          onStart={() => {
            setReturnedNoText(false);
          }}
          onSuccess={handleResult}
          variant="primary"
          stretch
          disabled={!addElement}
        >
          Generate Text
        </ActionButton>
        {returnedNoText && (
          <Alert tone="info" title="No text returned">
            <Text>Hook up your generate-text action server-side to render real output here.</Text>
          </Alert>
        )}
        {/* Account area: subscription status + manage/subscribe pathway. */}
        <SubscriptionStatus />
      </Rows>
    </div>
  );
}
