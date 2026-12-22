import { useRef, useState } from 'react';
import { authCopyFor } from '../../LoginPage/authCopy';
import { AccountModal } from '../../LoginPage/components/Accounts';
import { useLocale } from '../ViewContext';

interface Props {
  name: string;
  label: string;
  onSave: (label: string) => void;
  onClose: () => void;
}

export function PlaceLabelDialog({ name, label, onSave, onClose }: Props) {
  const { copy, lang } = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(label);

  return (
    <AccountModal title={copy.placeLabel} description={name} closeLabel={authCopyFor(lang).closeDialog}
      initialFocus={input} glass close={onClose}>
      <form className="reminder-form" onSubmit={(event) => {
        event.preventDefault();
        if (value.trim()) onSave(value.trim());
      }}>
        <label>{copy.placeLabelName}
          <input ref={input} value={value} maxLength={80} onChange={(event) => setValue(event.target.value)} />
        </label>
        <div className="reminder-choices">
          {[copy.placeHome, copy.placeWork, copy.placeSchool].map((preset) => (
            <button type="button" key={preset} onClick={() => setValue(preset)}>{preset}</button>
          ))}
        </div>
        <button type="submit" className="account-dialog-action" disabled={!value.trim()}>{copy.placeLabelSave}</button>
        {label && <button type="button" className="set-act danger" onClick={() => onSave('')}>{copy.placeLabelRemove}</button>}
      </form>
    </AccountModal>
  );
}
