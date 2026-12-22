import type { ReactNode } from 'react';
import Icon from './Icon';
import { useLargeTitleRef } from '../../contexts/LargeTitleContext';

export interface BrandHeroStat {
  label: string;
  value: ReactNode;
  solid?: boolean;
}

export interface BrandHeroProps {
  title: ReactNode;
  titleLevel?: 1 | 2;
  eyebrow?: ReactNode;
  eyebrowIcon?: string;
  subtitle?: ReactNode;
  stats?: BrandHeroStat[];
  statsLabel?: string;
  action?: ReactNode;
  testId?: string;
}

export function BrandHeroArt({ className = 'tp-brand-hero-art' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 160 160" aria-hidden="true" focusable="false">
      <circle cx="80" cy="80" r="70" />
      <circle cx="80" cy="80" r="46" />
      <circle cx="80" cy="80" r="22" className="is-filled" />
    </svg>
  );
}

export default function BrandHero({
  title,
  titleLevel = 1,
  eyebrow,
  eyebrowIcon,
  subtitle,
  stats,
  statsLabel = '摘要',
  action,
  testId = 'brand-hero',
}: BrandHeroProps) {
  const Heading = titleLevel === 1 ? 'h1' : 'h2';
  const largeTitleRef = useLargeTitleRef(titleLevel === 1);
  const solidIndex = stats?.findIndex((s) => s.solid) ?? -1;
  return (
    <section className="tp-brand-hero" data-testid={testId}>
      <BrandHeroArt />
      {eyebrow && (
        <div className="tp-brand-hero-eyebrow">
          {eyebrowIcon && <Icon name={eyebrowIcon} />}
          <span>{eyebrow}</span>
        </div>
      )}
      <Heading ref={largeTitleRef} className="tp-brand-hero-title">{title}</Heading>
      {subtitle && <p className="tp-brand-hero-subtitle">{subtitle}</p>}
      {stats && stats.length > 0 && (
        <ul className="tp-brand-hero-stats" aria-label={statsLabel}>
          {stats.map((s, i) => (
            <li key={s.label} className="tp-brand-hero-stat" data-solid={i === solidIndex ? '' : undefined}>
              <span className="tp-brand-hero-stat-label">{s.label}</span>
              <span className="tp-brand-hero-stat-value">{s.value}</span>
            </li>
          ))}
        </ul>
      )}
      {action && <div className="tp-brand-hero-action">{action}</div>}
    </section>
  );
}
