// NKSC1-76d3fb833a54d336e16b0f7ac97dca40-ebab5613b4c0a685124646af8b2cdeeea7a989edcb5e51a09477d2bb2c742fd3

import type { BroadcastSafetyForm } from '../types';

export function defaultBroadcastSafetyForm(): BroadcastSafetyForm {
  return {
    consent_category: 'marketing',
    consent_confirmed: false,
    consent_source: '',
    consent_granted_at: '',
    consent_note: '',
    risk_acknowledged: false,
    override_phrase: '',
    override_reason: '',
  };
}
