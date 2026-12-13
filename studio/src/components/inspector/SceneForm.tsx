import { EffectsForm } from './EffectsForm'
import { captionIntervals, sceneWindow } from '@engine/captionTiming'
import { NumberField } from '@/components/form/NumberField'
import { Plus, Timer } from 'lucide-react'
import { Field } from '@/components/form/Field'
import { CaptionCard } from '@/components/inspector/CaptionCard'
import { ProblemList } from '@/components/inspector/ProblemList'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { t } from '@/i18n'
import { formatDateTime, formatSeconds } from '@/lib/format'
import {
  type SceneItem,
  addCaption,
  duplicateCaption,
  moveCaption,
  removeCaption,
  setCaptionAt,
  setCaptionOffset,
  setCaptionPosition,
  setCaptionText,
  setCaptionUntil,
  setCutBefore,
  setSection,
  setSceneEdit,
} from '@/project/document'
import type { ProjectState } from '@/project/useProject'
import type { Take } from '@/project/useProjectFiles'

interface Props {
  item: SceneItem
  index: number
  take: Take | undefined
  onTiming?: () => void
  takeTime: number | null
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

export function SceneForm({ item, index, take, takeTime, onTiming, systems, problems, edit, onAskCaption }: Props) {
  const [system, feature] = item.section ?? ['', '']
  const marks = take?.marks ?? {}
  const clip = take ? sceneWindow(item, take.duration) : null
  const listId = `systems-${index}`

  return (
    <div className="grid gap-4">
      <ProblemList messages={problems} />
      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <TakeSummary take={take} />
          {take && <Button size="xs" variant="outline" data-testid="scene-timing" disabled={!onTiming}
            aria-pressed={takeTime !== null} className="aria-pressed:text-teal-300" onClick={onTiming}>
            <Timer />{t('scene.timing')}
          </Button>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          {(['trimStart', 'trimEnd', 'playbackRate'] as const).map((key) => (
            <Field key={key} label={t(`scene.${key}`)}>
              <NumberField aria-label={t(`scene.${key}`)} data-testid={`scene-${key}`} value={item[key]}
                placeholder={String(key === 'trimEnd' ? take?.duration ?? '' : key === 'trimStart' ? 0 : 1)}
                unit={key === 'playbackRate' ? '×' : 's'}
                onValueChange={(value) => edit((doc) => setSceneEdit(doc, index, key, value))} />
            </Field>
          ))}
        </div>
        {index > 0 && <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={!!item.cutBefore} onChange={(event) => {
            const cut = event.target.checked
            edit((doc) => setCutBefore(doc, index, cut))
          }} />{t('live.cutBefore')}
        </label>}
        {clip && <span className="text-xs text-muted-foreground">{t('scene.edited', { time: formatSeconds(clip.duration) })}</span>}
      </div>

      <EffectsForm key={index} list={item.effects} index={index} edit={edit} from={clip?.start ?? 0} to={clip?.end ?? 2} />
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
          {take && takeTime !== null && (
            <Button size="xs" variant="ghost" disabled={takeTime >= take.duration} onClick={() => {
              const before = captionIntervals(item.captions, take).findIndex((span) => span.kind === 'interval' && span.from > takeTime)
              edit((doc) => addCaption(doc, index, takeTime, before < 0 ? undefined : before))
            }}>{t('edit.insert')}</Button>
          )}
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
            onDuplicate={() => edit((doc) => {
              duplicateCaption(doc, index, captionIndex)
              const span = take && captionIntervals(item.captions, take)[captionIndex]
              if (span?.kind === 'interval' && span.to - span.from >= 0.4) {
                const middle = (span.from + span.to) / 2
                setCaptionUntil(doc, index, captionIndex, middle)
                setCaptionAt(doc, index, captionIndex + 1, middle)
                setCaptionOffset(doc, index, captionIndex + 1, undefined)
              }
            })}
            onRemove={() => edit((doc) => removeCaption(doc, index, captionIndex))}
            onAsk={() => onAskCaption(captionIndex)}
          />
        ))}
      </div>
    </div>
  )
}
