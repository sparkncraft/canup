import { prepareDesignEditor } from '@canva/intents/design';
import designEditor from './intents/design_editor';

// Point @canup/ui at another CanUp API, such as one running locally, when
// CANUP_API_URL was set at build time.
if (process.env.CANUP_API_URL) {
  globalThis.__canup_url = process.env.CANUP_API_URL;
}

prepareDesignEditor(designEditor);
