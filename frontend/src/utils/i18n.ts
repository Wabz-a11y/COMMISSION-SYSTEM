import { DeliveryChannelSettings } from '../types';

export type PortalLanguage = DeliveryChannelSettings['language'];

export const LANGUAGE_STORAGE_KEY = 'acc_portal_language_v1';

export const tr = (lang: PortalLanguage | undefined, en: string, sw: string): string => {
  if (lang === 'Kiswahili') return sw;
  if (lang === 'Bilingual (EN + SW)') return `${en} / ${sw}`;
  return en;
};

export const trBlock = (lang: PortalLanguage | undefined, en: string, sw: string): string => {
  if (lang === 'Kiswahili') return sw;
  if (lang === 'Bilingual (EN + SW)') return `${en} • ${sw}`;
  return en;
};

export const getLocalizedGreeting = (
  lang: PortalLanguage | undefined,
  now: Date = new Date()
): string => {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return tr(lang, 'Good morning', 'Habari ya asubuhi');
  if (hour >= 12 && hour < 17) return tr(lang, 'Good afternoon', 'Habari ya mchana');
  return tr(lang, 'Good evening', 'Habari ya jioni');
};

export const getLocalizedShortStageBadge = (
  lang: PortalLanguage | undefined,
  stageIndex: number
): string => {
  switch (stageIndex) {
    case 0:
      return tr(lang, 'INTAKE & REVIEW', 'UPOKEAJI NA UKAGUZI');
    case 1:
      return tr(lang, 'ASSESSMENT', 'TATHMINI');
    case 2:
      return tr(lang, 'ADR ROUTING', 'USULUHISHI (ADR)');
    case 3:
      return tr(lang, 'INVESTIGATION', 'UCHUNGUZI');
    case 4:
      return tr(lang, 'RESOLVED', 'IMETATULIWA');
    default:
      return tr(lang, 'IN PROGRESS', 'INAENDELEA');
  }
};
