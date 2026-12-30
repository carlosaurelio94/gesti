const PATHS = {
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  sales: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  addSale: "M6 3h12v18l-3-2-3 2-3-2-3 2zM12 7v6M9 10h6",
  cart: "M3 4h3l2 11h10l2-8H7M10 20h.01M17 20h.01",
  box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  card: "M4 7h16v11H4zM4 11h16M8 15h3",
  percent: "M6 18L18 6M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-4 2.5-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M18 14c2 1 3 3 3 6",
  import: "M12 4v11M8 11l4 4 4-4M4 20h16",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M15 9.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM9 19.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  menu: "M5 7h14M5 12h14M5 17h14",
  plus: "M12 5v14M5 12h14",
};
export type IconName = keyof typeof PATHS;
export function Icon({ name, size = 24 }: { name: IconName; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={PATHS[name]} /></svg>;
}

/** Marca: tres hojas del talonario, la primera con la G. */
export function Logo({ size = 40 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32">
      <rect x="9" y="9" width="21" height="21" rx="4" fill="#ffc9da" /><rect x="5.5" y="5.5" width="21" height="21" rx="4" fill="#ffe48a" /><rect x="2" y="2" width="21" height="21" rx="4" fill="var(--logo)" />
      <path fill="none" stroke="var(--logo-ink)" strokeWidth="3" d="M17 8.5A5.5 5.5 0 1 0 18 13h-5" />
    </svg>
  );
}
