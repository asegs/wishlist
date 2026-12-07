// Formats an item's lookup record for the editor's "lookup details" popup.
import type { CoreField, FetchInfo, Item } from './api';
import { t, tn } from './copy';

/** "25 credits (JavaScript rendering + premium proxies)": ZenRows bills 1, 5, 10 or 25 per request. */
function credits(n: number): string {
  const key = `lookupInfo.zenrowsConfig.${n}`;
  const config = t(key as any);
  return config === key ? tn('lookupInfo.credits', n) : `${tn('lookupInfo.credits', n)} (${config})`;
}

const secs = (ms: number) => (ms / 1000).toFixed(1);

/** Credits for a step. Lookups from before credits were recorded stored ZenRows' USD cost
 *  ("0.025", or "0.025 + 0.01" with retries), where 0.001 USD = 1 credit. */
function stepCredits(step: FetchInfo['steps'][number]): number | undefined {
  if (step.credits) return step.credits;
  if (!step.cost) return undefined;
  const usd = step.cost.split('+').reduce((sum, part) => sum + (Number(part.trim()) || 0), 0);
  return usd ? Math.round(usd * 1000) : undefined;
}

export function describeLookup(item: Item): string {
  if (!item.fetch_info) return item.fetch_status === 'pending' ? t('lookupInfo.running') : t('lookupInfo.none');
  const info: Partial<FetchInfo> = JSON.parse(item.fetch_info);
  // If the lookup below ran before the copy was made, it describes the original item.
  const fromOriginal = info.copiedFrom && info.startedAt && info.startedAt < info.copiedFrom.at;
  const copied = info.copiedFrom
    ? t(fromOriginal ? 'lookupInfo.copiedOriginal' : 'lookupInfo.copied',
        { list: info.copiedFrom.listTitle, date: new Date(info.copiedFrom.at).toLocaleDateString() })
    : null;
  const imported = info.importedFrom
    ? t(info.importedFrom.listTitle ? 'lookupInfo.imported' : 'lookupInfo.importedNoTitle', {
        list: info.importedFrom.listTitle, site: info.importedFrom.site,
        date: new Date(info.importedFrom.at).toLocaleDateString(),
      })
    : null;
  // No lookup ran (imported, or added by hand): just say where it came from.
  if (!info.steps) {
    return [copied, imported ? `${imported} ${t('lookupInfo.importedNoLookup')}` : t('lookupInfo.none')].filter(Boolean).join('\n\n');
  }
  const steps = info.steps;
  const field = (f: CoreField) => t(`lookupInfo.fields.${f}`);
  const list = (fs: CoreField[] | undefined) => fs?.length ? fs.map(field).join(', ') : t('lookupInfo.nothing');

  const missing = [!item.price && 'price', !item.image_url && 'imageUrl'].filter(Boolean) as CoreField[];
  const lines = [
    ...(copied ? [copied, ''] : []),
    ...(imported ? [imported, ''] : []),
    ...(info.expanded ? [info.expanded.to
      ? t('lookupInfo.expanded', { from: info.expanded.from })
      : t('lookupInfo.expandFailed', { from: info.expanded.from, error: info.expanded.error ?? '' })] : []),
    info.plan && info.plan.providers.length > 1
      ? t('lookupInfo.raced', { providers: info.plan.providers.join(', ') })
      : t('lookupInfo.fetchedWith', { providers: (info.plan?.providers.length ? info.plan.providers : steps.map(s => s.provider)).join(' → ') || t('lookupInfo.nothing') }),
    ...(info.plan?.rule ? [t('lookupInfo.siteRule', { rule: info.plan.rule })] : []),
    info.totalMs != null ? t('lookupInfo.fetchTime', { seconds: secs(info.totalMs) }) : t('lookupInfo.running'),
    t('lookupInfo.result', {
      result: missing.length ? t('lookupInfo.missing', { fields: list(missing) }) : t('lookupInfo.complete'),
    }),
    t('lookupInfo.started', { time: new Date(info.startedAt!).toLocaleString(), mode: t(`lookupInfo.modes.${info.mode ?? 'add'}`) }),
  ];

  steps.forEach((step, i) => {
    lines.push('', t('lookupInfo.step', { provider: step.provider, seconds: secs(step.ms) })
      + (stepCredits(step) ? ` · ${credits(stepCredits(step)!)}` : ''));
    if (!step.stopped) lines.push(`  ${t('lookupInfo.found', { fields: list(step.found) })}`);
    if (step.stopped) lines.push(`  ${t('lookupInfo.stopped')}`);
    else if (step.used && info.plan && info.plan.providers.length > 1) lines.push(`  ${t('lookupInfo.usedFor', { fields: list(step.used) })}`);
    if (i > 0 && info.backupFilled) lines.push(`  ${t('lookupInfo.usedFor', { fields: list(info.backupFilled) })}`);
    for (const note of step.notes) lines.push(`  ${note}`);
    if (step.error) lines.push(`  ${t('lookupInfo.error', { error: step.error })}`);
    if (step.requestIds?.length) lines.push(`  ${tn('lookupInfo.requestId', step.requestIds.length, { ids: step.requestIds.join(', ') })}`);
  });
  if (info.unconfigured?.length) lines.push('', t('lookupInfo.unconfigured', { providers: info.unconfigured.join(', ') }));
  if (info.backupSkipped) lines.push('', t('lookupInfo.backupSkipped', { reason: info.backupSkipped }));
  return lines.join('\n');
}
