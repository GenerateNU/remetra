import { useCallback, useState } from 'react';

type Phase = 'closed' | 'open' | 'closing';

/**
 * Open/close state for a VoiceLogSheet shown inside another Modal.
 *
 * Removing a Modal that iOS is still showing (especially one stacked on another Modal) can leave an
 * invisible layer over the app that blocks every touch (#220). So the sheet stays mounted while it
 * slides closed and is only removed once it reports `onDismissed` (#228). `key` changes on every
 * open, so each one mounts a fresh sheet: it checks the mic and starts recording when it mounts.
 *
 * Render it as:
 *   {voice.mounted && <VoiceLogSheet key={voice.key} visible={voice.visible} onDismissed={voice.dismissed} … />}
 * and call `voice.close()` from every way the sheet can close.
 */
export function useVoiceSheet() {
  const [state, setState] = useState<{ phase: Phase; key: number }>({ phase: 'closed', key: 0 });

  const open = useCallback(() => setState((v) => ({ phase: 'open', key: v.key + 1 })), []);
  const close = useCallback(() => setState((v) => (v.phase === 'open' ? { ...v, phase: 'closing' } : v)), []);
  const dismissed = useCallback(() => setState((v) => (v.phase === 'closing' ? { ...v, phase: 'closed' } : v)), []);

  return {
    mounted: state.phase !== 'closed',
    visible: state.phase === 'open',
    key: state.key,
    open,
    close,
    dismissed,
  };
}
