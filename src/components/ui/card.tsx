import { HTMLAttributes } from 'react';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  accent?: boolean;
}

export function Card({ accent = false, className = '', children, ...props }: CardProps) {
  return (
    <div
      className={`card ${accent ? 'tag' : ''} ${className}`.trim()}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardTitle({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <h3 className={className} style={{ margin: '0 0 0.35rem', fontSize: '1rem' }}>{children}</h3>;
}

export function CardDescription({ children }: { children: React.ReactNode }) {
  return <p className="muted" style={{ margin: 0 }}>{children}</p>;
}
