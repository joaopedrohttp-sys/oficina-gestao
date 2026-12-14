import './globals.css';
export const metadata = { title: 'Gestão de oficina' };
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' } as any;
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="pt-BR"><body>{children}</body></html>;
}
