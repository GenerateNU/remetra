/** Confirms turning the AI features off, from the Profile toggle. Style follows Figma "Profile / Sign out". */
import { PillButton } from '../profile/ProfileKit';
import { ConsentSheetFrame, SheetBody, SheetError } from './ConsentSheetFrame';

export function AiOffSheet({
  visible,
  saving,
  error,
  onKeep,
  onTurnOff,
}: {
  visible: boolean;
  saving: boolean;
  error: string | null;
  onKeep: () => void;
  onTurnOff: () => void;
}) {
  return (
    <ConsentSheetFrame visible={visible} title="Turn off AI features?" onClose={onKeep}>
      <SheetBody>
        Ask Remetra, Say it and tonight’s dinner ideas will stop working, and nothing more will be sent to Google
        Gemini. Your logs and weekly insights stay just as they are, and you can turn AI back on anytime.
      </SheetBody>
      <SheetError>{error}</SheetError>
      <PillButton label="Keep AI features on" onPress={onKeep} disabled={saving} />
      <PillButton label="Turn off" variant="text" onPress={onTurnOff} loading={saving} />
    </ConsentSheetFrame>
  );
}
