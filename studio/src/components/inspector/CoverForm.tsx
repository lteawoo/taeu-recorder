import { Sparkles } from 'lucide-react'
import { Field } from '@/components/form/Field'
import { NumberField } from '@/components/form/NumberField'
import { ProblemList } from '@/components/inspector/ProblemList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { type CoverItem, setCoverSeconds, setCoverSub, setCoverTitle } from '@/project/document'
import type { ProjectState } from '@/project/useProject'

interface Props {
  item: CoverItem
  index: number
  problems: string[]
  edit: ProjectState['edit']
  onAsk: (field: 'title' | 'sub') => void
}

function AskButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="outline" size="icon" className="shrink-0" aria-label={label} title={label} onClick={onClick}>
      <Sparkles className="text-sky-300" />
    </Button>
  )
}

export function CoverForm({ item, index, problems, edit, onAsk }: Props) {
  return (
    <div className="grid gap-4">
      <ProblemList messages={problems} />
      <Field label={t('cover.title')}>
        <div className="flex gap-1.5">
          <Input value={item.title} aria-invalid={item.title.trim() === ''} onChange={(event) => edit((doc) => setCoverTitle(doc, index, event.target.value))} />
          <AskButton label={t('cover.refineTitle')} onClick={() => onAsk('title')} />
        </div>
      </Field>
      <Field label={t('cover.sub')}>
        <div className="flex gap-1.5">
          <Input value={item.sub} onChange={(event) => edit((doc) => setCoverSub(doc, index, event.target.value))} />
          <AskButton label={t('cover.refineSub')} onClick={() => onAsk('sub')} />
        </div>
      </Field>
      <Field label={t('cover.length')} className="w-32">
        <NumberField
          unit={t('unit.seconds')}
          placeholder="2"
          value={item.seconds}
          aria-invalid={item.seconds !== undefined && !(item.seconds > 0)}
          onValueChange={(seconds) => edit((doc) => setCoverSeconds(doc, index, seconds))}
        />
      </Field>
    </div>
  )
}
