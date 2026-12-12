import { systemColor } from '@engine/theme'
import { ChevronDown, RotateCcw, Sparkles } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { ColorField } from '@/components/form/ColorField'
import { Field } from '@/components/form/Field'
import { NumberField } from '@/components/form/NumberField'
import { ProblemList } from '@/components/inspector/ProblemList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { t } from '@/i18n'
import { type ProjectView, setSystemColor, setThemeValue } from '@/project/document'
import { type PreviewMode, type ThemeField, type ThemeGroup, fieldProblem, themeGroups, themeValue, unitText } from '@/project/themeFields'
import type { ProjectState } from '@/project/useProject'

interface Props {
  view: ProjectView
  /** 타임라인에 처음 나온 순서의 시스템 이름 */
  systems: string[]
  problems: string[]
  edit: ProjectState['edit']
  onPreview: (mode: PreviewMode) => void
  /** group이 null이면 디자인 전체를 맡긴다 */
  onAsk: (group: string | null) => void
}

// 0.1 + 0.2 같은 오차가 파일에 남지 않게 한다
const tidy = (value: number) => Number(value.toFixed(4))

function FieldInput({ field, value, onChange }: { field: ThemeField; value: string | number; onChange: (value: string | number | undefined) => void }) {
  const invalid = fieldProblem(field, value) !== null
  if (field.kind === 'color') {
    return <ColorField label={t(field.label)} value={String(value)} onValueChange={onChange} />
  }
  if (field.kind === 'select') {
    return (
      <Select value={String(value)} onValueChange={onChange}>
        <SelectTrigger className="w-full" aria-label={t(field.label)} aria-invalid={invalid}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {field.options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {t(option.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }
  if (field.kind === 'number') {
    const scale = field.scale ?? 1
    return (
      <NumberField
        aria-label={t(field.label)}
        unit={unitText(field.unit)}
        aria-invalid={invalid}
        value={typeof value === 'number' ? tidy(value * scale) : undefined}
        onValueChange={(next) => {
          onChange(next === undefined ? undefined : tidy(next / scale))
        }}
      />
    )
  }
  return <Input aria-label={t(field.label)} className="font-mono md:text-xs" spellCheck={false} aria-invalid={invalid} maxLength={field.kind === 'text' ? field.maxLength : undefined} value={String(value)} onChange={(event) => onChange(event.target.value)} />
}

function Group({ group, view, edit, onPreview, onAsk, children }: Pick<Props, 'view' | 'edit' | 'onPreview' | 'onAsk'> & { group: ThemeGroup; children?: ReactNode }) {
  const [expanded, setExpanded] = useState(group.id === 'common')
  const changed = group.fields.filter((field) => view.themeOverrides.includes(field.path))
  const show = () => {
    if (group.preview) {
      onPreview(group.preview)
    }
  }

  return (
    <section data-testid={`theme-${group.id}`} className="grid min-w-0 gap-2.5 rounded-lg border bg-card/60 p-3" onFocusCapture={show} onPointerDownCapture={show}>
      <div className="flex min-h-6 items-center gap-2">
        <button type="button" className="flex items-center gap-1.5 text-sm font-medium" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <ChevronDown className={expanded ? 'size-4' : 'size-4 -rotate-90'} />{t(group.title)}
        </button>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{group.note && t(group.note)}</span>
        {group.preview && (
          <Button variant="ghost" size="icon-xs" aria-label={t('theme.refineGroup', { group: t(group.title) })} title={t('caption.refine')} onClick={() => onAsk(group.id)}>
            <Sparkles className="text-sky-300" />
          </Button>
        )}
        {changed.length > 0 && (
          <Button
            variant="ghost"
            size="xs"
            title={t('theme.resetHint')}
            onClick={() =>
              edit((doc) => {
                for (const field of changed) {
                  setThemeValue(doc, field.path, undefined)
                }
              })
            }
          >
            <RotateCcw />
            {t('theme.reset')}
          </Button>
        )}
      </div>
      {expanded && <div className="grid grid-cols-2 gap-x-2 gap-y-2.5">
        {group.fields
          .filter((field) => !field.when || field.when(view.theme))
          .map((field) => (
            <Field key={field.path} label={t(field.label)} className={field.kind === 'text' || field.kind === 'font' ? 'col-span-2' : undefined}>
              <FieldInput field={field} value={themeValue(view.theme, field.path)} onChange={(value) => edit((doc) => setThemeValue(doc, field.path, value))} />
            </Field>
          ))}
      </div>}
      {expanded && children}
    </section>
  )
}

function SystemColors({ view, systems, edit }: Pick<Props, 'view' | 'systems' | 'edit'>) {
  if (systems.length === 0) {
    return null
  }
  return (
    <div className="grid gap-2 border-t pt-2.5">
      <span className="text-xs text-muted-foreground">{t('theme.systemColors')}</span>
      {systems.map((system) => (
        <div key={system} className="grid grid-cols-2 items-center gap-2">
          <span className="truncate text-sm">{system}</span>
          <ColorField label={t('theme.systemColor', { system })} value={systemColor(view.systems, systems, system)} onValueChange={(color) => edit((doc) => setSystemColor(doc, system, color))} />
        </div>
      ))}
    </div>
  )
}

export function ThemeForm({ view, systems, problems, edit, onPreview, onAsk }: Props) {
  return (
    <div className="grid gap-3">
      <ProblemList messages={problems} />
      <p className="text-xs leading-5 text-muted-foreground">
        {t('theme.intro')}
      </p>
      <Button variant="outline" size="sm" className="justify-self-start" onClick={() => onAsk(null)}>
        <Sparkles className="text-sky-300" />
        {t('theme.refineAll')}
      </Button>
      <div className="grid grid-cols-3 gap-2" aria-label={t('theme.frameStyle')}>
        {([
          ['clean', 'none', '#151515', '#151515', '#151515'],
          ['midnight', 'browser', '#101729', '#38bdf8', '#a78bfa'],
          ['paper', 'window', '#e7eef9', '#ffffff', '#b3ccf5'],
        ] as const).map(([label, style, background, glowA, glowB]) => (
          <button type="button" key={label} data-testid={`design-${label}`} className="grid gap-1 rounded-md border p-1 text-xs hover:border-sky-400"
            onClick={() => {
              onPreview('scene')
              edit((doc) => {
                setThemeValue(doc, 'frame.style', style)
                if (style !== 'none') {
                  setThemeValue(doc, 'frame.background', background)
                  setThemeValue(doc, 'frame.glowA', glowA)
                  setThemeValue(doc, 'frame.glowB', glowB)
                }
              })
            }}>
            <span className="grid h-10 place-items-center rounded" style={{ background: `linear-gradient(130deg, ${glowA}, ${background}, ${glowB})` }}>
              <span className="h-6 w-3/4 rounded-sm border border-white/50 bg-neutral-800" />
            </span>
            {t(`theme.${label}`)}
          </button>
        ))}
      </div>
      {themeGroups.map((group) => (
        <Group key={group.id} group={group} view={view} edit={edit} onPreview={onPreview} onAsk={onAsk}>
          {group.id === 'section' && <SystemColors view={view} systems={systems} edit={edit} />}
        </Group>
      ))}
    </div>
  )
}
