import { cn } from "./cn";

export interface BrandMarkProps {
  size?: number;
  className?: string;
  title?: string;
}

/** App-icon mark: four pads spelling "ko / ko" on a dark tile, the last pad lit in signal orange. Same geometry as docs/assets/koko-133studio-icon.svg. */
export function BrandMark({ size = 28, className, title }: BrandMarkProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="100 100 824 824"
      width={size}
      height={size}
      className={cn("inline-block shrink-0 select-none", className)}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      <rect x="100" y="100" width="824" height="824" rx="186" fill="#181615" />
      <g fill="#faf9f6">
        <rect x="220" y="220" width="270" height="270" rx="58" />
        <rect x="534" y="220" width="270" height="270" rx="58" />
        <rect x="220" y="534" width="270" height="270" rx="58" />
      </g>
      <rect x="534" y="534" width="270" height="270" rx="58" fill="#f15a22" />
      <g fill="none" stroke="#181615" strokeWidth="39" strokeLinecap="round" strokeLinejoin="round">
        <path d="M316 276V434M390 335L316 399M348 371L395 434" />
        <circle cx="669" cy="355" r="66" />
        <path d="M316 590V748M390 649L316 713M348 685L395 748" />
        <circle cx="669" cy="669" r="66" />
      </g>
    </svg>
  );
}

export interface BrandWordmarkProps {
  height?: number;
  className?: string;
  title?: string;
}

/** Monoline lowercase wordmark: a heavy "koko", a signal-orange dot, then a light "133studio". Same lettering as docs/assets/koko-133studio-logo.svg. */
export function BrandWordmark({ height = 20, className, title = "koko.133studio" }: BrandWordmarkProps) {
  const width = Math.round((height * 150) / 24);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="30 0 150 24"
      width={width}
      height={height}
      className={cn("inline-block shrink-0 select-none text-te-ink", className)}
      role="img"
      aria-label={title}
    >
      <title>{title}</title>
      {/* koko */}
      <g fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M32 4V20M39.5 10L32 16.5M35.2 13.7L40 20" />
        <circle cx="48.6" cy="15" r="5" />
        <path d="M58.6 4V20M66.1 10L58.6 16.5M61.8 13.7L66.6 20" />
        <circle cx="75.2" cy="15" r="5" />
      </g>
      {/* Signal-orange dot */}
      <rect x="83.4" y="18.3" width="3" height="3" rx="0.7" fill="#f15a22" />
      <g fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {/* 1 */}
        <path d="M89 7.4L92.6 4V20" />
        {/* 3 */}
        <path d="M96.87 6.25A3.9 3.9 0 1 1 100.4 11.8A4.1 4.1 0 1 1 96.68 17.63" />
        {/* 3 */}
        <path d="M108.57 6.25A3.9 3.9 0 1 1 112.1 11.8A4.1 4.1 0 1 1 108.38 17.63" />
        {/* s */}
        <path d="M125.47 11.25A3.2 2.5 0 1 0 122.7 15A3.2 2.5 0 1 1 119.93 18.75" />
        {/* t */}
        <path d="M128.5 10H134.5M131 5.5V17.5A2.5 2.5 0 0 0 133.5 20H134.5" />
        {/* u */}
        <path d="M137.9 10V16A4 4 0 0 0 145.9 16M145.9 10V20" />
        {/* d */}
        <circle cx="154.9" cy="15" r="5" />
        <path d="M159.9 4V20" />
        {/* i */}
        <path d="M164.1 10V20" />
        {/* o */}
        <circle cx="173.1" cy="15" r="5" />
      </g>
      {/* i dot */}
      <circle cx="164.1" cy="5.6" r="1.15" fill="currentColor" />
    </svg>
  );
}

export interface BrandLockupProps {
  subtitle?: string;
  height?: number;
  className?: string;
}

export function BrandLockup({ subtitle, height = 19, className }: BrandLockupProps) {
  return (
    <span className={cn("inline-flex flex-col gap-0.5 select-none", className)}>
      <BrandWordmark height={height} />
      {subtitle ? (
        <span className="font-mono text-[9px] uppercase tracking-[0.11em] text-te-muted">{subtitle}</span>
      ) : null}
    </span>
  );
}
