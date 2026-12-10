import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PAGE_SEO } from './seo';

// ── The homepage has to say who it is for ─────────────────────────────────
//
// For four days the pivot to the accountant channel lived on two new pages
// while the homepage kept pitching the old persona — "the one person chasing
// invoices" — to whoever landed on /. The founder's ask was direct: make the
// landing page reflect it, say who it is for, make it catchy.
//
// So the hero now names the buyer, leads with the free audit (no account, no
// upload, the core claim demonstrated), and a section beneath it names BOTH
// audiences and sends each where it belongs. This pins that structure so the
// homepage cannot quietly drift back to a single, unnamed reader.

const page = () => readFileSync(resolve(process.cwd(), 'src/pages/TrialPage.jsx'), 'utf8');
const tr = () => readFileSync(resolve(process.cwd(), 'src/translations.js'), 'utf8');
const en = (key) => {
  const at = tr().indexOf(key + ': "');
  if (at < 0) return '';
  const from = at + key.length + 3;
  return tr().slice(from, tr().indexOf('",\n', from));
};

describe('the hero says who it is for and what to do first', () => {
  it('the badge names the accountant channel', () => {
    expect(en('lp_hero_badge').toLowerCase()).toMatch(/accountant|expert/);
  });

  it('the headline is the audit’s promise, and quotes no figure it cannot source', () => {
    // It said "Your clients pay for 80 tools." with no source for the 80; the
    // founder had it removed (October 2026). The headline is now the free
    // audit's own, which the button under it delivers.
    const src = page();
    const hero = src.slice(src.indexOf('{/* ── HERO ── */}'), src.indexOf("{/* ── WHO IT'S FOR ── "));
    expect(hero).toMatch(/<h1[^>]*>\s*\{t\('audit_title_1'\)\} \{t\('audit_title_2'\)\}/);
    expect(en('audit_title_1') + en('audit_title_2')).not.toMatch(/\d/);
    expect(tr()).not.toMatch(/lp_hero_h1_line[12]:/);
  });

  it('the body speaks to the business owner, and still names accountants', () => {
    // December 2026: a month of accountant-only outreach brought no one, so
    // the hero now speaks to the owner of the bank account first. The old
    // "one person chasing" line lives in the SMB card below.
    expect(en('lp_hero_body')).not.toMatch(/one person chasing/i);
    expect(en('lp_hero_body')).toMatch(/your bank export/i);
    expect(en('lp_hero_body')).toMatch(/never leaves your computer/i);
    expect(en('lp_hero_body')).toMatch(/accountants/i);
  });

  it('the first button shows the sample result, then the visitor’s own file, then the demo', () => {
    // Asking for a bank file before showing anything was the biggest wall:
    // the first click now opens the audit on sample data (?sample=1).
    const src = page();
    const hero = src.slice(src.indexOf('{/* ── HERO ── */}'), src.indexOf("{/* ── WHO IT'S FOR ── "));
    expect(hero, 'the hero must exist between those markers').not.toBe('');
    const sample = hero.indexOf('<Link to="/audit-saas?sample=1"');
    const own = hero.indexOf('<Link to="/audit-saas"');
    const demo = hero.indexOf("t('lp_cta_demo')");
    expect(sample, 'no sample link in the hero').toBeGreaterThan(-1);
    expect(own, 'no link to run it on your own file').toBeGreaterThan(sample);
    expect(demo, 'the demo comes last').toBeGreaterThan(own);
    expect(hero).toMatch(/t\('lp_cta_sample'\)/);
    // Sign-up lives in the menu, not as a button here.
    expect(hero).not.toMatch(/lp_cta_start/);
  });

  it('shows an example of the audit result, and says it is an example', () => {
    const src = page();
    const hero = src.slice(src.indexOf('{/* ── HERO ── */}'), src.indexOf("{/* ── WHO IT'S FOR ── "));
    expect(hero).toMatch(/<AuditExampleCard /);
    const card = readFileSync(resolve(process.cwd(), 'src/components/AuditExampleCard.jsx'), 'utf8');
    expect(card).toMatch(/t\('lp_ex_badge'\)/);
    expect(card).toMatch(/t\('lp_ex_sub'\)/);
    expect(en('lp_ex_badge')).toBe('Example');
    expect(en('lp_ex_sub')).toMatch(/^Example data/);
  });

  it('keeps the free-plan fine print, which plan-claims.test.js pins to the real limits', () => {
    expect(page()).toMatch(/t\('lp_hero_fine_print'\)/);
  });
});

describe('the audience section names both buyers and routes each', () => {
  const src = () => {
    const s = page();
    return s.slice(s.indexOf("{/* ── WHO IT'S FOR ── "), s.indexOf('{/* ── TRUST SIGNALS ── */}'));
  };

  it('exists, between the hero and the trust strip', () => {
    expect(src().length).toBeGreaterThan(500);
  });

  it('sends accountants to their page', () => {
    expect(src()).toMatch(/<Link to="\/experts-comptables"/);
    expect(src()).toMatch(/lp_who_acct_title/);
  });

  it('sends SMB leads to sign-up, not to the accountant page', () => {
    // Sliced from the card's opening tag, not its eyebrow text: the onClick
    // that opens sign-up sits on the <button> BEFORE the eyebrow renders. A
    // first version sliced from the eyebrow and failed on correct code.
    const smb = src().slice(src().indexOf("location: 'who_smb'"));
    expect(smb).toMatch(/setShowAuth\(true\)/);
    expect(smb).not.toMatch(/experts-comptables/);
  });

  it('the SMB card carries the persona line the hero used to', () => {
    expect(en('lp_who_smb_title')).toMatch(/one person chasing/i);
  });

  it('every key it renders exists in English and French', () => {
    const keys = [...new Set([...src().matchAll(/\bt\('([a-z0-9_]+)'/g)].map(m => m[1]))];
    expect(keys.length).toBeGreaterThan(8);
    for (const k of [...keys, 'lp_cta_audit', 'lp_cta_sample', 'lp_cta_own_file', 'lp_hero_badge', 'audit_title_1', 'audit_title_2', 'lp_hero_body']) {
      expect(tr().split(k + ':').length - 1, `${k} needs EN and FR`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('search results say the same thing the page does', () => {
  it('the homepage title and description name the accountant channel', () => {
    expect(PAGE_SEO['/'].title).toMatch(/accountant/i);
    expect(PAGE_SEO['/'].description).toMatch(/audit/i);
    // seo.test.js holds the length and uniqueness rules; this only checks
    // the positioning did not stay on the old line.
    expect(PAGE_SEO['/'].description).not.toMatch(/clarity layer/);
  });
});
