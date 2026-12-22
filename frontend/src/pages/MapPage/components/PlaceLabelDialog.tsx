import { useRef, useState } from 'react';
import { PLACE_LABEL_ICONS, type PlaceLabel, type PlaceLabelType } from '../../../lib/placeLabels';
import { authCopyFor } from '../../LoginPage/authCopy';
import { AccountModal } from '../../LoginPage/components/Accounts';
import { useLocale } from '../ViewContext';

interface Props {
  name: string;
  label?: PlaceLabel;
  onSave: (label: string, type: PlaceLabelType) => Promise<boolean>;
  onClose: () => void;
}

export function PlaceLabelDialog({ name, label, onSave, onClose }: Props) {
  const { copy, lang } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(label?.label ?? '');
  const [type, setType] = useState<PlaceLabelType>(label?.type ?? 'other');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const names = { home: copy.placeHome, school: copy.placeSchool, university: copy.placeUniversity,
    work: copy.placeWork, shop: copy.placeShop, other: copy.placeOther };
  const save = async (next: string) => {
    if (saving) return;
    setSaving(true);
    setError(false);
    if (!await onSave(next, type)) {
      setError(true);
      setSaving(false);
    }
  };

  return (
    <AccountModal title={copy.placeLabel} description={name} closeLabel={authCopyFor(lang).closeDialog}
      initialFocus={input} glass close={onClose} dismissible={!saving}>
      <form className="reminder-form" onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) void save(value.trim());
      }}>
        <label>{copy.placeLabelName}
          <input ref={input} value={value} maxLength={80} onChange={(event) => setValue(event.target.value)} />
        </label>
        <label>{copy.placeLabelType}
          <select aria-label={copy.placeLabelType} value={type}
            onChange={(event) => setType(event.target.value as PlaceLabelType)}>
            {(Object.keys(PLACE_LABEL_ICONS) as PlaceLabelType[]).map((kind) =>
              <option key={kind} value={kind}>{names[kind]}</option>)}
          </select>
        </label>
        {error && <p className="account-provider-feedback" role="alert">{copy.placeLabelError}</p>}
        <button type="submit" className="account-dialog-action" disabled={saving || !value.trim()}>{copy.placeLabelSave}</button>
        {label && <button type="button" className="set-act danger" disabled={saving} onClick={() => void save('')}>{copy.placeLabelRemove}</button>}
      </form>
    </AccountModal>
  );
}
