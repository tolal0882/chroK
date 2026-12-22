import { useRef, useState } from 'react';
import { PLACE_LABEL_ICONS, type PlaceLabel, type PlaceLabelDetails, type PlaceLabelType } from '../../../lib/placeLabels';
import { authCopyFor } from '../../LoginPage/authCopy';
import { AccountModal } from '../../LoginPage/components/Accounts';
import { useLocale } from '../ViewContext';

interface Props {
  name: string;
  label?: PlaceLabel;
  onSave: (details: PlaceLabelDetails | null) => Promise<boolean>;
  onClose: () => void;
}

export function PlaceLabelDialog({ name, label, onSave, onClose }: Props) {
  const { copy, lang } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(label?.label ?? '');
  const [type, setType] = useState<PlaceLabelType>(label?.type ?? 'other');
  const [customType, setCustomType] = useState(label?.customType ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const names = { home: copy.placeHome, school: copy.placeSchool, university: copy.placeUniversity,
    work: copy.placeWork, shop: copy.placeShop, other: copy.placeOther };
  const save = async (next: PlaceLabelDetails | null) => {
    if (saving) return;
    setSaving(true);
    setError(false);
    if (!await onSave(next)) {
      setError(true);
      setSaving(false);
    }
  };

  return (
    <AccountModal title={label ? copy.placeLabelEdit : copy.placeLabel} description={name} closeLabel={authCopyFor(lang).closeDialog}
      initialFocus={input} glass close={onClose} dismissible={!saving}>
      <form className="reminder-form" onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) void save({ label: value.trim(), type, customType: type === 'other' ? customType.trim() || null : null });
      }}>
        <label>{copy.placeLabelName}
          <input ref={input} value={value} maxLength={80} onChange={(event) => setValue(event.target.value)} />
        </label>
        <label>{copy.placeLabelType}
          <select aria-label={copy.placeLabelType} value={type}
            onChange={(event) => setType(event.target.value as PlaceLabelType)}>
            {(Object.keys(PLACE_LABEL_ICONS) as Array<keyof typeof PLACE_LABEL_ICONS>).map((kind) =>
              <option key={kind} value={kind}>{names[kind]}</option>)}
            <option value="other">{names.other}</option>
          </select>
        </label>
        {type === 'other' && (
          <label>{copy.placeLabelCustomType}
            <input value={customType} maxLength={60} onChange={(event) => setCustomType(event.target.value)} />
          </label>
        )}
        {error && <p className="account-provider-feedback" role="alert">{copy.placeLabelError}</p>}
        <button type="submit" className="account-dialog-action" disabled={saving || !value.trim()}>{copy.placeLabelSave}</button>
        {label && <button type="button" className="set-act danger" disabled={saving} onClick={() => void save(null)}>{copy.placeLabelRemove}</button>}
      </form>
    </AccountModal>
  );
}
