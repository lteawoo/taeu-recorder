import { Plus } from 'lucide-react'
import { Field } from '@/components/form/Field'
import { CaptionCard } from '@/components/inspector/CaptionCard'
import { ProblemList } from '@/components/inspector/ProblemList'
import { SceneScriptEditor } from '@/components/inspector/SceneScriptEditor'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { formatDateTime, formatSeconds } from '@/lib/format'
import {
  type SceneItem,
  addCaption,
  moveCaption,
  removeCaption,
  setCaptionAt,
  setCaptionOffset,
  setCaptionPosition,
  setCaptionText,
  setCaptionUntil,
  setSection,
} from '@/project/document'
import type { ProjectState } from '@/project/useProject'
import type { Take } from '@/project/useProjectFiles'

interface Props {
  projectDir: string
  item: SceneItem
  index: number
  take: Take | undefined
  takeTime: number | null
  sceneFileExists: boolean
  filesVersion: number
  onSavedScript: () => void
  systems: string[]
  problems: string[]
  edit: ProjectState['edit']
  onAskCaption: (caption: number) => void
}

function TakeSummary({ take }: { take: Take | undefined }) {
  if (!take) {
    return <p className="text-xs text-muted-foreground">{t('scene.notRecorded')}</p>
  }
  const marks = Object.entries(take.marks)
  return (
    <p className="text-xs text-muted-foreground">
      {t('scene.takeSummary', {
        duration: formatSeconds(take.duration),
        time: formatDateTime(take.recordedAt),
        marks: marks.length === 0 ? t('common.none') : marks.map(([name, seconds]) => `${name} ${formatSeconds(seconds)}`).join(', '),
      })}
    </p>
  )
}

export function SceneForm({ projectDir, item, index, take, takeTime, sceneFileExists, filesVersion, onSavedScript, systems, problems, edit, onAskCaption }: Props) {
  const [system, feature] = item.section ?? ['', '']
  const marks = take?.marks ?? {}
  const listId = `systems-${index}`

  return (
    <div className="grid gap-4">
      <ProblemList messages={problems} />
      <div className="grid gap-1.5">
        <SceneScriptEditor projectDir={projectDir} scene={item.scene} fileExists={sceneFileExists} filesVersion={filesVersion} onSaved={onSavedScript} />
        <TakeSummary take={take} />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label={t('scene.sectionSystem')}>
          <Input list={listId} value={system} onChange={(event) => edit((doc) => setSection(doc, index, [event.target.value, feature]))} />
          <datalist id={listId}>
            {systems.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </Field>
        <Field label={t('scene.sectionFeature')}>
          <Input value={feature} onChange={(event) => edit((doc) => setSection(doc, index, [system, event.target.value]))} />
        </Field>
      </div>

      <div className="grid gap-2">
        <div className="flex items-center">
          <span className="flex-1 text-xs text-muted-foreground">{t('scene.captionCount', { count: item.captions.length })}</span>
          <Button variant="outline" size="xs" onClick={() => edit((doc) => addCaption(doc, index))}>
            <Plus />
            {t('scene.addCaption')}
          </Button>
        </div>
        {item.captions.map((caption, captionIndex) => (
          <CaptionCard
            key={captionIndex}
            caption={caption}
            index={captionIndex}
            count={item.captions.length}
            marks={marks}
            takeTime={takeTime}
            onAt={(at) => edit((doc) => setCaptionAt(doc, index, captionIndex, at))}
            onUntil={(until) => edit((doc) => setCaptionUntil(doc, index, captionIndex, until))}
            onOffset={(offset) => edit((doc) => setCaptionOffset(doc, index, captionIndex, offset))}
            onPosition={(position) => edit((doc) => setCaptionPosition(doc, index, captionIndex, position))}
            onText={(text) => edit((doc) => setCaptionText(doc, index, captionIndex, text))}
            onMove={(delta) => edit((doc) => moveCaption(doc, index, captionIndex, captionIndex + delta))}
            onRemove={() => edit((doc) => removeCaption(doc, index, captionIndex))}
            onAsk={() => onAskCaption(captionIndex)}
          />
        ))}
      </div>
    </div>
  )
}
