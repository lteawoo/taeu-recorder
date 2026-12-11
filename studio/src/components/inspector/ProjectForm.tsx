import { Field } from '@/components/form/Field'
import { NumberField } from '@/components/form/NumberField'
import { ProblemList } from '@/components/inspector/ProblemList'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { type MessageKey, t } from '@/i18n'
import { type ProjectView, setName, setProjectFps, setProjectSize, setProjectSpeed } from '@/project/document'
import type { ProjectState } from '@/project/useProject'

interface Props {
  view: ProjectView
  problems: string[]
  edit: ProjectState['edit']
}

interface SizePreset {
  id: string
  label: MessageKey
  width: number
  height: number
}

const SIZE_PRESETS: SizePreset[] = [
  { id: '1920x1080', label: 'project.preset.fhd', width: 1920, height: 1080 },
  { id: '1280x720', label: 'project.preset.hd', width: 1280, height: 720 },
  { id: '1080x1920', label: 'project.preset.vertical', width: 1080, height: 1920 },
  { id: '1080x1080', label: 'project.preset.square', width: 1080, height: 1080 },
]

const CUSTOM = '__custom__'

export function ProjectForm({ view, problems, edit }: Props) {
  const matchedPreset = SIZE_PRESETS.find((preset) => preset.width === view.size.width && preset.height === view.size.height)

  return (
    <div className="grid gap-4">
      <ProblemList messages={problems} />
      <Field label={t('project.nameLabel')}>
        <Input className="font-mono" value={view.name} onChange={(event) => edit((doc) => setName(doc, event.target.value))} />
      </Field>

      <div className="grid gap-2.5 rounded-lg border bg-card/60 p-3">
        <Field label={t('project.sizePreset')}>
          <Select
            value={matchedPreset ? matchedPreset.id : CUSTOM}
            onValueChange={(next) => {
              const found = SIZE_PRESETS.find((preset) => preset.id === next)
              if (found) {
                edit((doc) => setProjectSize(doc, { width: found.width, height: found.height }))
              }
            }}
          >
            <SelectTrigger className="w-full" aria-label={t('project.sizePreset')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SIZE_PRESETS.map((preset) => (
                <SelectItem key={preset.id} value={preset.id}>
                  {t(preset.label)}
                </SelectItem>
              ))}
              {!matchedPreset && <SelectItem value={CUSTOM}>{t('common.custom')}</SelectItem>}
            </SelectContent>
          </Select>
        </Field>

        <div className="grid grid-cols-2 gap-2">
          <Field label={t('project.width')}>
            <NumberField
              aria-label={t('project.width')}
              unit="px"
              aria-invalid={!Number.isInteger(view.size.width) || view.size.width <= 0}
              value={view.size.width}
              onValueChange={(width) => {
                if (width !== undefined) {
                  edit((doc) => setProjectSize(doc, { width, height: view.size.height }))
                }
              }}
            />
          </Field>
          <Field label={t('project.height')}>
            <NumberField
              aria-label={t('project.height')}
              unit="px"
              aria-invalid={!Number.isInteger(view.size.height) || view.size.height <= 0}
              value={view.size.height}
              onValueChange={(height) => {
                if (height !== undefined) {
                  edit((doc) => setProjectSize(doc, { width: view.size.width, height }))
                }
              }}
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Field label={t('project.fps')}>
            <NumberField
              aria-label={t('project.fps')}
              unit="fps"
              aria-invalid={!Number.isInteger(view.fps) || view.fps <= 0}
              value={view.fps}
              onValueChange={(fps) => edit((doc) => setProjectFps(doc, fps))}
            />
          </Field>
          <Field label={t('project.speed')}>
            <NumberField
              aria-label={t('project.speed')}
              unit="x"
              aria-invalid={!Number.isFinite(view.speed) || view.speed <= 0}
              value={view.speed}
              onValueChange={(speed) => edit((doc) => setProjectSpeed(doc, speed))}
            />
          </Field>
        </div>
        <p className="text-xs leading-5 text-muted-foreground">{t('project.sizeHint')}</p>
      </div>

      <p className="text-xs leading-5 text-muted-foreground">{t('project.hint')}</p>
    </div>
  )
}
