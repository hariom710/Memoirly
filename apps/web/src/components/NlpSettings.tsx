/** Individual NLP feature controls. Shared by local desktop and server web settings.
 * Every feature is off by default; nothing runs until the user enables it. */
import { useState } from 'react';
import { Card } from './ui.js';
import {
  NLP_FEATURES,
  loadNlpSettings,
  saveNlpSettings,
  type NlpFeature,
  type NlpSettings,
} from '../lib/nlp-settings.js';

const DESCRIPTIONS: Record<NlpFeature, string> = {
  spelling: 'Spelling suggestions in the journal editor. You choose accept, ignore or dismiss; content is never changed automatically.',
  sentiment: 'Optional emotional tone estimate. Off by default, English only, approximate and never a diagnosis or judge of your expression.',
  summaries: 'On-demand extractive summaries. The original entry stays unchanged; copy or save explicitly.',
  tags: 'Suggested tags from entry text. Tags are added only when you select them.',
  search: 'Relevance-ranked search using a temporary in-memory index built after unlock.',
  related: 'Related memories by text similarity, computed in memory and excluded from deleted or unopened entries.',
  language: 'Language compatibility checks. Unsupported languages are reported as unknown; English-only tools are not applied to them.',
};

export function NlpSettings() {
  const [settings, setSettings] = useState<NlpSettings>(() => loadNlpSettings());
  const toggle = (feature: NlpFeature) => {
    const next = { ...settings, [feature]: !settings[feature] };
    setSettings(next);
    saveNlpSettings(next);
  };

  return (
    <Card data-testid="nlp-settings">
      <h2 className="mb-1 text-xl font-semibold">Writing assist (optional)</h2>
      <p className="mb-4 text-sm text-muted">
        All of these run only on this device after you unlock your vault. They are off until you enable them.
        Nothing is sent anywhere, no model is downloaded, and no emotional profile is stored.
      </p>
      <div className="space-y-3">
        {NLP_FEATURES.map((feature) => (
          <label key={feature} className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              data-testid={`nlp-toggle-${feature}`}
              aria-label={`Enable ${feature}`}
              checked={settings[feature]}
              onChange={() => toggle(feature)}
              className="mt-1"
            />
            <span>
              <span className="font-medium capitalize">{feature === 'sentiment' ? 'Emotional tone' : feature === 'related' ? 'Related memories' : feature}</span>
              <span className="block text-xs text-muted">{DESCRIPTIONS[feature]}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted">
        Results are transient. They are cleared on lock, logout and vault switching. You are free to feel and write anything; these tools never censor, diagnose or restrict you.
      </p>
    </Card>
  );
}
