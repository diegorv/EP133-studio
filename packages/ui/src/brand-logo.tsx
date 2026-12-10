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
  const width = Math.round((height * 154) / 24);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="30 0 154 24"
      width={width}
      height={height}
      className={cn("inline-block shrink-0 select-none text-te-ink", className)}
      role="img"
      aria-label={title}
    >
      <title>{title}</title>
      <g fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M32.2 4V20M39.7 10L32.2 16.5M35.4 13.7L40.2 20" />
        <circle cx="49.1" cy="15" r="5" />
        <path d="M59.3 4V20M66.8 10L59.3 16.5M62.5 13.7L67.3 20" />
        <circle cx="76.2" cy="15" r="5" />
      </g>
      <rect x="84.6" y="18.3" width="3.2" height="3.2" rx="0.7" fill="#f15a22" />
      <g fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
        <path d="M90.55 7.4L94.15 4V20" />
        <path d="M98.44 6.25A3.9 3.9 0 1 1 101.97 11.8A4.1 4.1 0 1 1 98.25 17.63" />
        <path d="M110.06 6.25A3.9 3.9 0 1 1 113.59 11.8A4.1 4.1 0 1 1 109.87 17.63" />
        <path d="M127.46 11.25A3.2 2.5 0 1 0 124.69 15A3.2 2.5 0 1 1 121.92 18.75" />
        <path d="M131.29 10H137.29M133.79 5.5V17.5A2.5 2.5 0 0 0 136.29 20H137.29" />
        <path d="M141.09 10V16A4 4 0 0 0 149.09 16M149.09 10V20" />
        <circle cx="158.39" cy="15" r="5" />
        <path d="M163.39 4V20" />
        <path d="M167.79 10V20" />
        <circle cx="177.09" cy="15" r="5" />
      </g>
      <circle cx="167.79" cy="5.6" r="1.43" fill="currentColor" />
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
