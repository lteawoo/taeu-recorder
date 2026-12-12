import { type Effect, kinds } from '@engine/effects'
import { NumberField } from '@/components/form/NumberField'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { type ProjectView, insertCard, setBrand, setEffects } from '@/project/document'
import type { ProjectState } from '@/project/useProject'

type Edit = ProjectState['edit']

export function BrandForm({ view, edit }: { view: ProjectView; edit: Edit }) {
  const brand = view.brand ?? { name: '', color: '#7c3aed' }
  return <div className="grid gap-2 rounded-lg border p-3 text-xs">
    <label>{t('fx.brand')}
      <Input data-testid="brand" maxLength={48} value={brand.name}
        onChange={(e) => edit((doc) => setBrand(doc, { ...brand, name: e.target.value }))} />
    </label>
    <label className="flex items-center gap-2">
      <input type="color" value={brand.color} onChange={(e) => edit((doc) => setBrand(doc, { ...brand, color: e.target.value }))} />
      {t('fx.color')}
    </label>
    <div className="flex flex-wrap gap-2">
      <Button size="xs" variant="outline" data-testid="intro" onClick={() =>
        edit((doc) => insertCard(doc, true, brand.name || view.name, t('fx.open')))}>{t('fx.intro')}</Button>
      <Button size="xs" variant="outline" data-testid="outro" onClick={() =>
        edit((doc) => insertCard(doc, false, t('fx.close'), brand.name || view.name))}>{t('fx.outro')}</Button>
    </div>
    <label className="flex gap-2">
      <input type="checkbox" data-testid="portrait" checked={!!view.portrait}
        onChange={(e) => edit((doc) => e.target.checked ? doc.set('portrait', true) : doc.delete('portrait'))} />
      {t('fx.portrait')}
    </label>
  </div>
}

export function EffectsForm({ list = [], index, edit, from, to }: {
  list?: Effect[]; index: number; edit: Edit; from: number; to: number
}) {
  const save = (next: Effect[]) => edit((doc) => setEffects(doc, index, next))
  return <details className="rounded-lg border p-3 text-xs" data-testid="effects">
    <summary className="cursor-pointer font-medium">{t('fx.title')} ({list.length})</summary>
    <p className="my-3 text-muted-foreground">{t('fx.hint')}</p>
    <div className="flex flex-wrap gap-1">{kinds.map((kind) =>
      <Button key={kind} disabled={list.length >= 64} data-testid={'fx-' + kind} size="xs" variant="outline"
        onClick={() => save([...list, { kind, x: 35, y: 40, from, to: to > from ? to : from + 2,
          ...(kind === 'number' ? { text: String(list.filter((e) => e.kind === kind).length + 1) } : {}) }])}>
        + {t(`fx.${kind}`)}
      </Button>)}</div>
    {list.map((e, i) => {
      const change = (patch: Partial<Effect>) => save(list.map((other, j) => j === i ? { ...e, ...patch } : other))
      const field = (key: Exclude<keyof Effect, 'kind' | 'text'>, fallback: number, min = 0, max = 100) =>
        <label>{t(`fx.${key}`)}
          <NumberField value={e[key] ?? fallback} min={min} max={max} step="any"
            onValueChange={(v) => change({ [key]: Math.max(min, Math.min(max, v ?? fallback)) })} />
        </label>
      return <div key={i + e.kind} className="mt-3 grid grid-cols-2 gap-2 border-t pt-2">
        <strong className="self-center">{t(`fx.${e.kind}`)}</strong>
        <Button size="xs" variant="ghost" onClick={() => save(list.filter((_, j) => i !== j))}>{t('fx.remove')}</Button>
        {field('from', 0, 0, 86400)}{field('to', 2, .001, 86400)}
        {e.to <= e.from && <span className="col-span-2 text-destructive">{t('fx.invalid')}</span>}
        {field('x', 35)}{field('y', 40)}
        {e.kind === 'zoom' ? <>{field('endX', e.x)}{field('endY', e.y)}{field('zoom', 2, 1, 6)}</>
          : <>{field('width', 25, 1)}{field('height', 15, 1)}</>}
        {(e.kind === 'number' || e.kind === 'callout') &&
          <Input className="col-span-2" aria-label={t('fx.text')} value={e.text ?? ''} maxLength={100}
            onChange={(event) => change({ text: event.target.value })} />}
      </div>
    })}
  </details>
}
