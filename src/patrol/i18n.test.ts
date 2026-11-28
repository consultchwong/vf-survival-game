import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getLocaleBundle,
  LOCALE_BUTTON_LABELS,
  LOCALE_ORDER,
  LOCALES,
  nextLocale,
  normalizeLocale,
} from './i18n';
import { CAMPAIGN_STAGE_ORDER } from './stages';
import { CameraMode, TransformMode, ValkyrieId, WeaponId } from './types';

test('normalizeLocale defaults strictly to English when unset or unknown', () => {
  assert.equal(normalizeLocale(undefined), 'en');
  assert.equal(normalizeLocale(null), 'en');
  assert.equal(normalizeLocale(''), 'en');
  assert.equal(normalizeLocale('fr'), 'en');
  assert.equal(normalizeLocale('en'), 'en');
  assert.equal(normalizeLocale('zh-TW'), 'zh-TW');
  assert.equal(normalizeLocale('zh-Hant'), 'zh-TW');
  assert.equal(normalizeLocale('zh'), 'zh-TW');
  assert.equal(normalizeLocale('ja'), 'ja');
  assert.equal(normalizeLocale('jp'), 'ja');
});

test('nextLocale cycles en -> zh-TW -> ja -> en', () => {
  assert.equal(LOCALE_ORDER[0], 'en');
  assert.equal(nextLocale('en'), 'zh-TW');
  assert.equal(nextLocale('zh-TW'), 'ja');
  assert.equal(nextLocale('ja'), 'en');
});

test('all locale bundles define complete non-empty strings and formatters', () => {
  const valks: ValkyrieId[] = ['vf1s', 'vf1j', 'vf19'];
  const modes: TransformMode[] = ['fighter', 'gerwalk', 'battroid'];
  const weapons: WeaponId[] = ['gu11', 'laser', 'plasma'];
  const cams: CameraMode[] = ['top', 'chase', 'cockpit'];

  for (const id of LOCALE_ORDER) {
    assert.ok(LOCALE_BUTTON_LABELS[id].length > 0);
    const b = getLocaleBundle(id);
    assert.equal(b, LOCALES[id]);
    assert.ok(b.gameTitle.length > 0);
    assert.ok(b.pageTitle.length > 0);
    assert.ok(b.launchBtn.length > 0);
    assert.ok(b.introReady.length > 0);
    assert.ok(b.introBanking('5.0').includes('5.0'));
    assert.ok(b.hudStageWave(1, 2, 1.4).includes('STAGE 1'));
    assert.ok(b.hudScore(1200).includes('1200'));
    assert.ok(b.hudKills(9).includes('9'));
    assert.ok(b.hudArmor(85).includes('85'));
    assert.ok(b.missileReadyText(5, 3).includes('5'));
    assert.ok(b.missileReloadText('1.2').includes('1.2'));
    assert.ok(b.stageClearTitle(1).includes('STAGE 1'));
    assert.ok(b.scNextBtn(2, b.stageShort.ataria).includes('2'));
    assert.ok(b.adTimeLeft('3.5').includes('3.5'));
    assert.ok(b.soundLabel(true) !== b.soundLabel(false));

    for (const v of valks) assert.ok(b.valkShort[v].length > 0);
    for (const s of CAMPAIGN_STAGE_ORDER) {
      assert.ok(b.stageShort[s].length > 0);
      assert.ok(b.stageFull[s].length > 0);
    }
    for (const m of modes) assert.ok(b.transformLabels[m].length > 0);
    for (const w of weapons) assert.ok(b.weaponLabels[w].length > 0);
    for (const c of cams) assert.ok(b.cameraLabels[c].length > 0);
  }
});

test('game titles match VF: Survival (en) and 超時空戰機: 生存 (zh-TW)', () => {
  assert.equal(getLocaleBundle('en').gameTitle, 'VF: Survival');
  assert.equal(getLocaleBundle('en').pageTitle, 'VF: Survival');
  assert.equal(getLocaleBundle('zh-TW').gameTitle, '超時空戰機: 生存');
  assert.equal(getLocaleBundle('zh-TW').pageTitle, '超時空戰機: 生存');
});

