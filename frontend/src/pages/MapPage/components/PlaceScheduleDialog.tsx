import { useState } from 'react';
import type { SavedPlaces } from '../../../lib/savedPlaces';
import type { AccountProfile } from '../../../services/authTypes';
import { authCopyFor } from '../../LoginPage/authCopy';
import { AccountModal, ProviderDialog } from '../../LoginPage/components/Accounts';
import { useLocale } from '../ViewContext';
import { DepartureReminders } from './DepartureReminders';

interface Props {
  destination: string;
  places: SavedPlaces;
  member: boolean;
  account: AccountProfile | null;
  onClose: () => void;
  onSignIn: () => void;
  onLinked: (profile?: AccountProfile) => void;
  onScheduled: () => void;
}

export function PlaceScheduleDialog({ destination, places, member, account, onClose, onSignIn, onLinked, onScheduled }: Props) {
  const { copy, lang } = useLocale();
  const [linking, setLinking] = useState(false);
  const linked = account && Object.hasOwn(account.connections, 'telegram');

  if (linking) {
    return <ProviderDialog provider="telegram" mode="link" lang={lang}
      close={() => setLinking(false)} onLinked={(profile) => {
        onLinked(profile);
        setLinking(false);
      }} />;
  }

  return (
    <AccountModal title={copy.placeReminder} description={destination} closeLabel={authCopyFor(lang).closeDialog}
      glass close={onClose}>
      {member && linked ? (
        <DepartureReminders places={places} presetDestination={destination} onScheduled={onScheduled} />
      ) : (
        <button type="button" className="account-dialog-action" onClick={() => {
          if (!member) onSignIn();
          else if (account) setLinking(true);
          else onLinked();
        }}>{!member ? copy.login : account ? copy.setLink('Telegram') : copy.accountLoad}</button>
      )}
    </AccountModal>
  );
}
