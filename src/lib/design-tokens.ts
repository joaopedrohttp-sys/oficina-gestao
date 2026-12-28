/**
 * Design tokens – alinhados aos vídeos de referência (Invelo light + CRM dark).
 * Dark mode é o padrão. Light mode disponível via data-theme="light".
 */

export const tokens = {
  colors: {
    background: { dark: '20 14% 7%', light: '0 0% 98%' },
    foreground: { dark: '40 40% 96%', light: '224 71% 4%' },
    card: { dark: '24 16% 10%', light: '0 0% 100%' },
    cardForeground: { dark: '40 40% 96%', light: '224 71% 4%' },
    primary: { dark: '27 95% 54%', light: '27 95% 48%' },
    primaryForeground: { dark: '0 0% 100%', light: '0 0% 100%' },
    accent: { dark: '38 92% 55%', light: '38 92% 50%' },
    accentForeground: { dark: '0 0% 100%', light: '0 0% 100%' },
    secondary: { dark: '24 12% 16%', light: '220 14% 96%' },
    secondaryForeground: { dark: '40 40% 96%', light: '220 9% 46%' },
    muted: { dark: '24 12% 14%', light: '220 14% 96%' },
    mutedForeground: { dark: '25 10% 55%', light: '220 9% 46%' },
    border: { dark: '28 14% 18%', light: '220 13% 91%' },
    input: { dark: '28 14% 18%', light: '220 13% 91%' },
    ring: { dark: '27 95% 54%', light: '27 95% 48%' },
    success: { dark: '142 71% 45%', light: '142 71% 40%' },
    successForeground: { dark: '0 0% 100%', light: '0 0% 100%' },
    warning: { dark: '38 92% 55%', light: '38 92% 45%' },
    warningForeground: { dark: '0 0% 100%', light: '0 0% 100%' },
    destructive: { dark: '0 72% 56%', light: '0 72% 51%' },
    destructiveForeground: { dark: '0 0% 100%', light: '0 0% 100%' },
    topbar: { dark: '20 14% 5%', light: '0 0% 100%' },
  },
  radius: {
    sm: '0.5rem',
    md: '0.75rem',
    lg: '1rem',
    xl: '1.25rem',
    '2xl': '1.75rem',
    full: '9999px',
  },
  font: {
    sans: 'Inter, system-ui, -apple-system, sans-serif',
    heading: 'Sora, Inter, system-ui, sans-serif',
  },
} as const;

export type StatusVariant = 'ok' | 'warn' | 'danger' | 'pending' | 'info';
