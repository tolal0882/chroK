import type { AuthCopy } from './authCopy';

export function deliveryError(code: string | undefined, t: AuthCopy) {
  const km = document.documentElement.lang === 'km';
  if (code === 'sms_disabled') return km ? 'សូមប្រើអ៊ីមែល។ SMS មិនទាន់អាចប្រើបានទេ។' : 'SMS is unavailable. Please use email.';
  if (code === 'rate_limit') return km ? 'សូមរង់ចាំរួចសាកម្ដងទៀត។' : 'Please wait before requesting another code.';
  if (code === 'invalid_target') return t.errIdentifier;
  return km ? 'មិនអាចផ្ញើលេខកូដបានទេ។ សូមសាកម្ដងទៀត។' : 'Unable to send a code. Please try again.';
}
