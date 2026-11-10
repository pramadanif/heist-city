export const LockIcon = ({ open = false }: { open?: boolean }) => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
    <rect x="5" y="10" width="14" height="10" rx="2.5" fill="currentColor" />
    <path d={open ? 'M8 10V7a4 4 0 0 1 7.6-1.8' : 'M8 10V7a4 4 0 0 1 8 0v3'} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    <circle cx="12" cy="15" r="1.6" fill="rgba(0,0,0,.45)" />
  </svg>
);

export const RadarIcon = () => (
  <svg className="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="2" fill="currentColor" />
    <path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2" />
  </svg>
);

export const SirenIcon = ({ on }: { on: boolean }) => (
  <svg className={`siren ${on ? 'on' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M6 18v-6a6 6 0 0 1 12 0v6z" fill="currentColor" />
    <rect x="4" y="18" width="16" height="3" rx="1" fill="currentColor" />
  </svg>
);
