import { StageId, ValkyrieId, WeaponId } from './types';

export function renderValkyrieSvg(
  id: ValkyrieId,
  accentHex: string,
  sizeClass = 'w-16 h-9'
): string {
  if (id === 'vf19') {
    // Forward-swept Excalibur silhouette
    return `
      <svg viewBox="0 0 64 36" class="${sizeClass} shrink-0" aria-hidden="true">
        <polygon points="32,2 37,13 58,9 54,19 38,22 41,33 34,30 32,34 30,30 23,33 26,22 10,19 6,9 27,13" fill="#e6e4eb" stroke="#14111c" stroke-width="2" />
        <polygon points="32,6 34,15 30,15" fill="${accentHex}" />
        <polygon points="15,12 26,15 24,18 12,15" fill="${accentHex}" />
        <polygon points="49,12 38,15 40,18 52,15" fill="${accentHex}" />
        <rect x="29" y="10" width="6" height="8" fill="#1b2638" />
        <rect x="26" y="29" width="4" height="4" fill="#ff9e3b" />
        <rect x="34" y="29" width="4" height="4" fill="#ff9e3b" />
      </svg>
    `;
  }
  if (id === 'vf1j') {
    // Crimson Ace delta Valkyrie silhouette
    return `
      <svg viewBox="0 0 64 36" class="${sizeClass} shrink-0" aria-hidden="true">
        <polygon points="32,2 37,13 59,24 55,28 38,24 41,33 35,30 32,34 29,30 23,33 26,24 9,28 5,24 27,13" fill="#f2eef5" stroke="#14111c" stroke-width="2" />
        <polygon points="32,5 35,14 29,14" fill="${accentHex}" />
        <polygon points="14,22 26,16 26,22 11,26" fill="${accentHex}" />
        <polygon points="50,22 38,16 38,22 53,26" fill="${accentHex}" />
        <rect x="29" y="10" width="6" height="7" fill="#1b2638" />
        <rect x="26" y="29" width="4" height="4" fill="#ff9e3b" />
        <rect x="34" y="29" width="4" height="4" fill="#ff9e3b" />
      </svg>
    `;
  }
  // VF-1S Skull Commander silhouette
  return `
    <svg viewBox="0 0 64 36" class="${sizeClass} shrink-0" aria-hidden="true">
      <polygon points="32,2 37,13 58,23 54,28 38,24 41,33 35,30 32,34 29,30 23,33 26,24 10,28 6,23 27,13" fill="#f5f2f7" stroke="#14111c" stroke-width="2" />
      <polygon points="32,5 35,13 29,13" fill="#201d2b" />
      <rect x="25" y="15" width="14" height="4" fill="${accentHex}" />
      <rect x="13" y="21" width="10" height="3" fill="#201d2b" />
      <rect x="41" y="21" width="10" height="3" fill="#201d2b" />
      <rect x="29" y="9" width="6" height="7" fill="#3a2f1d" />
      <rect x="26" y="29" width="4" height="4" fill="#ff9e3b" />
      <rect x="34" y="29" width="4" height="4" fill="#ff9e3b" />
    </svg>
  `;
}

export function renderStageBiomeSvg(id: StageId, sizeClass = 'w-11 h-7'): string {
  switch (id) {
    case 'canyon':
      return `
        <svg viewBox="0 0 40 24" class="${sizeClass} shrink-0" aria-hidden="true">
          <rect width="40" height="24" fill="#c96b3b" />
          <rect y="0" width="40" height="8" fill="#5e2d34" />
          <polygon points="0,24 0,6 13,6 17,19 23,19 27,6 40,6 40,24" fill="#e58644" stroke="#14111c" stroke-width="1.5" />
          <polygon points="15,24 18,16 22,16 25,24" fill="#4f2732" />
        </svg>
      `;
    case 'ataria':
      return `
        <svg viewBox="0 0 40 24" class="${sizeClass} shrink-0" aria-hidden="true">
          <rect width="40" height="24" fill="#d98b6c" />
          <rect y="13" width="40" height="11" fill="#21486b" />
          <circle cx="29" cy="8" r="4" fill="#ffdf8a" />
          <polygon points="4,15 11,9 18,15" fill="#705147" stroke="#14111c" stroke-width="1" />
          <rect x="21" y="11" width="11" height="4" fill="#b8b5c2" stroke="#14111c" stroke-width="1" />
        </svg>
      `;
    case 'glacier':
      return `
        <svg viewBox="0 0 40 24" class="${sizeClass} shrink-0" aria-hidden="true">
          <rect width="40" height="24" fill="#183459" />
          <path d="M2 7 Q14 2 24 7 T38 5" fill="none" stroke="#4df0b8" stroke-width="2.5" />
          <rect y="16" width="40" height="8" fill="#133859" />
          <polygon points="4,18 12,8 20,18 27,10 36,18" fill="#d9f2ff" stroke="#14111c" stroke-width="1.2" />
        </svg>
      `;
    case 'city':
      return `
        <svg viewBox="0 0 40 24" class="${sizeClass} shrink-0" aria-hidden="true">
          <rect width="40" height="24" fill="#421c47" />
          <rect x="3" y="9" width="6" height="15" fill="#1a162b" stroke="#ff5aa6" stroke-width="1" />
          <rect x="11" y="4" width="7" height="20" fill="#231c38" stroke="#38f2ff" stroke-width="1" />
          <rect x="21" y="7" width="8" height="17" fill="#1a162b" stroke="#ffba42" stroke-width="1" />
          <rect x="31" y="11" width="6" height="13" fill="#231c38" stroke="#38f2ff" stroke-width="1" />
        </svg>
      `;
    case 'space':
      return `
        <svg viewBox="0 0 40 24" class="${sizeClass} shrink-0" aria-hidden="true">
          <rect width="40" height="24" fill="#090c1c" />
          <circle cx="8" cy="6" r="1" fill="#ffffff" />
          <circle cx="31" cy="5" r="1" fill="#9bd8ff" />
          <circle cx="19" cy="4" r="1" fill="#ffffff" />
          <path d="M0 20 Q20 12 40 20 L40 24 L0 24 Z" fill="#185496" stroke="#52d6ff" stroke-width="1.5" />
          <polygon points="27,9 32,7 34,11 30,13" fill="#7d778c" stroke="#14111c" stroke-width="1" />
        </svg>
      `;
  }
}

export function renderWeaponSvg(id: WeaponId, sizeClass = 'w-4 h-4'): string {
  if (id === 'laser') {
    return `
      <svg viewBox="0 0 16 16" class="${sizeClass} shrink-0" aria-hidden="true">
        <rect x="1" y="7" width="11" height="2" fill="#38f2ff" />
        <polygon points="10,4 15,8 10,12 12,8" fill="#dff8ff" />
        <rect x="2" y="5" width="3" height="6" fill="#216d96" />
      </svg>
    `;
  }
  if (id === 'plasma') {
    return `
      <svg viewBox="0 0 16 16" class="${sizeClass} shrink-0" aria-hidden="true">
        <circle cx="4" cy="8" r="2.6" fill="#ff5aa6" />
        <path d="M7 8 L14 3 M7 8 L15 8 M7 8 L14 13" stroke="#ff96cf" stroke-width="1.8" stroke-linecap="square" />
      </svg>
    `;
  }
  return `
    <svg viewBox="0 0 16 16" class="${sizeClass} shrink-0" aria-hidden="true">
      <rect x="2" y="6" width="8" height="4" fill="#d6cadb" />
      <rect x="10" y="6" width="3" height="1.5" fill="#ffba42" />
      <rect x="10" y="8.5" width="3" height="1.5" fill="#ffba42" />
      <rect x="13" y="7" width="2" height="2" fill="#fff2cc" />
    </svg>
  `;
}

export const LOCK_SVG = `
  <svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true">
    <path d="M5 7V5a3 3 0 0 1 6 0v2h1a1 1 0 0 1 1 1v6H3V8a1 1 0 0 1 1-1h1zm2-2v2h2V5a1 1 0 0 0-2 0z" fill="currentColor"/>
  </svg>
`;

export const UI_ICONS = {
  speed: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><polygon points="2,12 14,8 2,4 5,8" fill="#38bdf8"/><rect x="1" y="7" width="3" height="2" fill="#ff9e3b"/></svg>`,
  turn: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><path d="M12 5A5 5 0 1 0 12 11" fill="none" stroke="#6df07c" stroke-width="2"/><polygon points="10,2 14,5 10,7" fill="#6df07c"/></svg>`,
  missile: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><polygon points="3,5 11,5 14,8 11,11 3,11" fill="#ffba42"/><rect x="1" y="6" width="2" height="4" fill="#ff5247"/></svg>`,
  credit: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><polygon points="8,1 14,5 14,11 8,15 2,11 2,5" fill="#ffba42" stroke="#14111c" stroke-width="1"/><polygon points="8,4 11,6 11,10 8,12 5,10 5,6" fill="#fff2cc"/></svg>`,
  playAd: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><rect x="1" y="3" width="14" height="10" fill="#1b3a4b" stroke="currentColor" stroke-width="1.3"/><polygon points="6,5 11,8 6,11" fill="currentColor"/></svg>`,
  overdrive: `<svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true"><polygon points="8,1 14,4 13,10 8,15 3,10 2,4" fill="#17384d" stroke="#38bdf8" stroke-width="1.4"/><polygon points="8,4 11,9 9,9 9,12 7,12 7,9 5,9" fill="#7dd3fc"/></svg>`,
  overcharge: `<svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true"><polygon points="9,1 3,9 8,9 7,15 13,7 8,7" fill="#ff6b57" stroke="#fff2cc" stroke-width="0.9"/></svg>`,
  reviveShield: `<svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true"><polygon points="8,1 14,4 13,10 8,15 3,10 2,4" fill="#143a3a" stroke="#38f2ff" stroke-width="1.4"/><rect x="7" y="4" width="2" height="8" fill="#6df07c"/><rect x="4" y="7" width="8" height="2" fill="#6df07c"/></svg>`,
  launch: `<svg viewBox="0 0 16 16" class="w-4 h-4 shrink-0" aria-hidden="true"><polygon points="2,3 14,8 2,13 5,8" fill="currentColor"/></svg>`,
  retry: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><path d="M13 8A5 5 0 1 1 11.2 4.2" fill="none" stroke="currentColor" stroke-width="2"/><polygon points="10,2 14,2 13,6" fill="currentColor"/></svg>`,
  hangar: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><polygon points="1,7 8,2 15,7 15,14 1,14" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="5" y="9" width="6" height="5" fill="currentColor"/></svg>`,
  star: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><polygon points="8,1 10,6 15,6 11,9 12.5,14 8,11 3.5,14 5,9 1,6 6,6" fill="#fff2cc"/></svg>`,
  crosshair: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="none" stroke="#ff6b57" stroke-width="1.5"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3" stroke="#ff6b57" stroke-width="1.5"/></svg>`,
  skull: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><rect x="3" y="2" width="10" height="8" fill="#ffba42"/><rect x="5" y="5" width="2" height="2" fill="#14111c"/><rect x="9" y="5" width="2" height="2" fill="#14111c"/><rect x="5" y="10" width="6" height="4" fill="#ffba42"/></svg>`,
  trophy: `<svg viewBox="0 0 24 24" class="w-6 h-6 shrink-0" aria-hidden="true"><path d="M6 4h12v5a6 6 0 0 1-12 0V4z" fill="#6df07c" stroke="#14111c" stroke-width="1.5"/><path d="M3 5h3v4H3zM18 5h3v4h-3z" fill="#ffba42"/><rect x="10" y="15" width="4" height="4" fill="#6df07c"/><rect x="7" y="19" width="10" height="2" fill="#fff2cc"/></svg>`,
  check: `<svg viewBox="0 0 16 16" class="w-3.5 h-3.5 shrink-0" aria-hidden="true"><polygon points="2,8 6,12 14,4 12,2 6,8 4,6" fill="#6df07c"/></svg>`,
  pauseBadge: `<svg viewBox="0 0 24 24" class="w-6 h-6 shrink-0" aria-hidden="true"><rect x="5" y="4" width="5" height="16" fill="#f5bf78"/><rect x="14" y="4" width="5" height="16" fill="#f5bf78"/></svg>`,
  downedBadge: `<svg viewBox="0 0 24 24" class="w-6 h-6 shrink-0" aria-hidden="true"><polygon points="12,2 22,20 2,20" fill="#ff5247" stroke="#14111c" stroke-width="1.5"/><rect x="11" y="8" width="2" height="6" fill="#fff2cc"/><rect x="11" y="16" width="2" height="2" fill="#fff2cc"/></svg>`,
  modeFighter: `<svg viewBox="0 0 20 14" class="w-5 h-3.5 shrink-0" aria-hidden="true"><polygon points="10,1 13,6 19,11 12,10 12,13 8,13 8,10 1,11 7,6" fill="currentColor"/></svg>`,
  modeSlit: `<svg viewBox="0 0 20 14" class="w-5 h-3.5 shrink-0" aria-hidden="true"><polygon points="0,0 7,0 9,14 0,14" fill="#9e6244"/><polygon points="13,0 20,0 20,14 11,14" fill="#9e6244"/><polygon points="10,2 11,12 9,12" fill="currentColor"/></svg>`,
  modeBattroid: `<svg viewBox="0 0 20 14" class="w-5 h-3.5 shrink-0" aria-hidden="true"><rect x="8" y="1" width="4" height="3" fill="currentColor"/><rect x="5" y="4" width="10" height="5" fill="currentColor"/><rect x="6" y="9" width="3" height="4" fill="currentColor"/><rect x="11" y="9" width="3" height="4" fill="currentColor"/></svg>`,
};

export function renderStatBars(
  speedLevel: number,
  turnLevel: number,
  missileLevel: number,
  accentHex: string
): string {
  const row = (icon: string, val: number) => {
    const blocks = [1, 2, 3, 4, 5]
      .map(
        (i) =>
          `<span class="inline-block w-3 h-2 ${i <= val ? '' : 'opacity-20'}" style="background:${i <= val ? accentHex : '#6b627a'}"></span>`
      )
      .join('');
    return `
      <div class="flex items-center gap-1.5">
        ${icon}
        <span class="flex items-center gap-0.5">${blocks}</span>
      </div>
    `;
  };
  return `<div class="flex flex-col gap-1">${row(UI_ICONS.speed, speedLevel)}${row(UI_ICONS.turn, turnLevel)}${row(UI_ICONS.missile, missileLevel)}</div>`;
}

export function renderHangarKeyLegendHtml(): string {
  const cap = (key: string, icon: string) => `
    <span class="inline-flex items-center gap-1 bg-[#110e19] border border-[#3a3248] px-1.5 py-0.5">
      <kbd class="font-mono-ui text-[10px] font-bold text-[#fff2cc]">${key}</kbd>
      ${icon}
    </span>
  `;
  const transformIco = `<svg viewBox="0 0 14 14" class="w-3 h-3 text-[#f5bf78]" aria-hidden="true"><path d="M2 4h9M9 2l3 2-3 2M12 10H3M5 8l-3 2 3 2" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>`;
  const lockIco = `<svg viewBox="0 0 14 14" class="w-3 h-3 text-[#38f2ff]" aria-hidden="true"><circle cx="7" cy="7" r="4" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M7 1v2M7 11v2M1 7h2M11 7h2" stroke="currentColor" stroke-width="1.3"/></svg>`;
  const evadeIco = `<svg viewBox="0 0 14 14" class="w-3 h-3 text-[#7dd3fc]" aria-hidden="true"><path d="M3 9C3 4 11 4 11 9" fill="none" stroke="currentColor" stroke-width="1.4"/><polygon points="10,11 13,8 8,8" fill="currentColor"/></svg>`;
  const fireIco = `<svg viewBox="0 0 14 14" class="w-3 h-3 text-[#ff6b57]" aria-hidden="true"><polygon points="2,8 8,5 7,8 12,6 6,11 7,8" fill="currentColor"/></svg>`;
  return `
    <div class="flex flex-wrap items-center gap-1.5">
      ${cap('WASD', UI_ICONS.speed)}
      ${cap('T', transformIco)}
      ${cap('L', lockIco)}
      ${cap('E', evadeIco)}
      ${cap('SPC', fireIco)}
      ${cap('K', UI_ICONS.missile)}
    </div>
  `;
}

export function renderAdRewardEmblemSvg(
  kind: 'credits' | 'overdrive' | 'overcharge' | 'swap' | 'revive'
): string {
  if (kind === 'credits') {
    return `
      <div class="flex items-center justify-center gap-2.5 px-5 py-2.5 bg-[#110e19] border border-[#ffba42]/70">
        <svg viewBox="0 0 68 32" class="w-16 h-8" aria-hidden="true">
          <polygon points="16,6 26,12 26,22 16,28 6,22 6,12" fill="#e5972c" stroke="#14111c" stroke-width="1.5"/>
          <polygon points="16,10 21,13 21,21 16,24 11,21 11,13" fill="#fff2cc"/>
          <polygon points="34,3 46,10 46,22 34,29 22,22 22,10" fill="#ffba42" stroke="#14111c" stroke-width="1.5"/>
          <polygon points="34,8 40,12 40,20 34,24 28,20 28,12" fill="#fff2cc"/>
          <polygon points="52,6 62,12 62,22 52,28 42,22 42,12" fill="#e5972c" stroke="#14111c" stroke-width="1.5"/>
          <polygon points="52,10 57,13 57,21 52,24 47,21 47,13" fill="#fff2cc"/>
          <rect x="33" y="0" width="2" height="2" fill="#6df07c"/>
          <rect x="15" y="2" width="2" height="2" fill="#fff2cc"/>
          <rect x="51" y="2" width="2" height="2" fill="#fff2cc"/>
        </svg>
      </div>
    `;
  }
  if (kind === 'overdrive') {
    return `
      <div class="flex items-center justify-center gap-3 px-4 py-2 bg-[#110e19] border border-[#38bdf8]">
        ${UI_ICONS.overdrive.replace('w-4 h-4', 'w-9 h-9')}
        <div class="flex items-center gap-2.5 font-mono-ui text-xs text-[#7dd3fc] font-bold">
          <span class="flex items-center gap-1">${UI_ICONS.speed}+15%</span>
          <span class="flex items-center gap-1">${UI_ICONS.turn}+15%</span>
          <span class="flex items-center gap-1 text-[#6df07c]">${UI_ICONS.reviveShield}125</span>
        </div>
      </div>
    `;
  }
  if (kind === 'overcharge') {
    return `
      <div class="flex items-center justify-center gap-3 px-4 py-2 bg-[#110e19] border border-[#ff6b57]">
        ${UI_ICONS.overcharge.replace('w-4 h-4', 'w-9 h-9')}
        <div class="flex items-center gap-2.5 font-mono-ui text-xs text-[#ffe2de] font-bold">
          <span class="flex items-center gap-1">${UI_ICONS.crosshair}+25%</span>
          <span class="flex items-center gap-1">${UI_ICONS.missile}+2</span>
          <span class="text-[#ffba42]">-18%</span>
        </div>
      </div>
    `;
  }
  if (kind === 'swap') {
    return `
      <div class="flex items-center justify-center gap-3 px-4 py-2 bg-[#110e19] border border-[#38f2ff]">
        ${renderValkyrieSvg('vf1j', '#ff5247', 'w-14 h-8')}
        <span class="font-display text-sm text-[#38f2ff]">+</span>
        ${renderValkyrieSvg('vf19', '#ffba42', 'w-14 h-8')}
      </div>
    `;
  }
  return `
    <div class="flex items-center justify-center gap-3 px-4 py-2 bg-[#110e19] border border-[#6df07c]">
      ${UI_ICONS.reviveShield.replace('w-4 h-4', 'w-9 h-9')}
      <div class="flex items-center gap-2.5 font-mono-ui text-xs text-[#6df07c] font-bold">
        <span>100%</span>
        <span class="text-[#38f2ff]">3.0s</span>
      </div>
    </div>
  `;
}
