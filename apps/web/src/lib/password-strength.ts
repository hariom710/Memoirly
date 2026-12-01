export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'too short' | 'weak' | 'fair' | 'good' | 'strong';
}

const COMMON = /(password|1234|qwerty|letmein|memoirly|admin)/i;

/** Local heuristic only: no external service, no password sent anywhere. */
export function passwordStrength(value: string): PasswordStrength {
  if (value.length < 12) return { score: 0, label: 'too short' };
  let points = 0;
  if (value.length >= 16) points += 1;
  if (value.length >= 24) points += 1;
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(value)).length;
  if (classes >= 3) points += 1;
  if (!COMMON.test(value) && !/(.)\1{3,}/.test(value)) points += 1;
  const score = Math.min(4, Math.max(1, points)) as PasswordStrength['score'];
  const labels: PasswordStrength['label'][] = ['too short', 'weak', 'fair', 'good', 'strong'];
  return { score, label: labels[score]! };
}
