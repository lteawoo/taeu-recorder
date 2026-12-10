import { Field } from '@/components/form/Field'
import { ProblemList } from '@/components/inspector/ProblemList'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { type ProjectView, setName } from '@/project/document'
import type { ProjectState } from '@/project/useProject'

interface Props {
  view: ProjectView
  problems: string[]
  edit: ProjectState['edit']
}

export function ProjectForm({ view, problems, edit }: Props) {
  return (
    <div className="grid gap-4">
      <ProblemList messages={problems} />
      <Field label={t('project.nameLabel')}>
        <Input className="font-mono" value={view.name} onChange={(event) => edit((doc) => setName(doc, event.target.value))} />
      </Field>
      <p className="text-xs leading-5 text-muted-foreground">{t('project.hint')}</p>
    </div>
  )
}
