import { format, parseISO } from 'date-fns';

export const dateKey = (date: Date): string => format(date, 'yyyy-MM-dd');
export const todayKey = (): string => dateKey(new Date());
export const displayDate = (key: string): string => format(parseISO(key), 'EEEE, d MMMM yyyy');
export const monthLabel = (year: number, month: number): string =>
  format(new Date(year, month, 1), 'MMMM yyyy');
