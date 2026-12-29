import type { TextInputProps } from 'react-native';

/** Allow only digits (0-9) and at most one decimal point. */
export function sanitizeDecimal(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const firstDot = cleaned.indexOf('.');
  if (firstDot === -1) return cleaned;
  return cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
}

/** Allow only whole digits (0-9). */
export function sanitizeDigits(text: string): string {
  return text.replace(/[^0-9]/g, '');
}

/** Allow digits and standard phone formatting characters. */
export function sanitizePhone(text: string): string {
  return text.replace(/[^0-9+\-()\s]/g, '');
}

/** Automatically sanitize input based on keyboardType. */
export function sanitizeByKeyboardType(
  text: string,
  keyboardType?: TextInputProps['keyboardType']
): string {
  if (keyboardType === 'numeric' || keyboardType === 'decimal-pad') {
    return sanitizeDecimal(text);
  }
  if (keyboardType === 'number-pad') {
    return sanitizeDigits(text);
  }
  if (keyboardType === 'phone-pad') {
    return sanitizePhone(text);
  }
  return text;
}
