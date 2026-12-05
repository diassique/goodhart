import { t } from "./i18n";

export const greeting = (name: string, locale: string): string => t(locale, "greeting", { name });
