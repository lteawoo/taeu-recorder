import { type Brand, type Effect, kinds } from '@engine/effects'
import { projectHash } from '@engine/renderedTimeline'
import type { SceneEdit } from '@engine/captionTiming'
import { type CaptionPosition, type Theme, resolveTheme } from '@engine/theme'
import { type Document, type Pair, Scalar, type YAMLMap, YAMLSeq, isMap, isNode, isScalar, isSeq, parseDocument, visit } from 'yaml'
import { t } from '@/i18n'

export type TimeRef = string | number

export interface Caption {
  at: TimeRef
  until?: TimeRef
  offset?: number
  position?: CaptionPosition | string
  text: string
}

export interface CoverItem {
  kind: 'cover'
  title: string
  sub: string
  seconds?: number
}

export interface SceneItem extends SceneEdit {
  kind: 'scene'
  scene: string
  effects?: Effect[]
  cutBefore?: boolean
  section: [string, string] | null
  captions: Caption[]
}

export type TimelineItem = (CoverItem | SceneItem) & { itemHash?: string }

export type OutputSettings = Partial<Record<'width' | 'fps' | 'gifWidth' | 'gifFps', number>>

export interface ProjectView {
  languages?: string[]
  brand?: Brand
  portrait?: boolean
  output: OutputSettings
  name: string
  /** 찍을 사이트의 시작 주소. 없으면 빈 글 */
  site: string
  size: { width: number; height: number }
  fps: number
  speed: number
  systems: Record<string, string>
  /** 기본값을 채운 모양 */
  theme: Theme
  /** project.yml에 직접 적힌 theme 값의 경로. 'caption.size' 꼴 */
  themeOverrides: string[]
  timeline: TimelineItem[]
}

type Path = (string | number)[]
type Raw = Record<string, unknown>

// 긴 자막이 저장할 때 여러 줄로 접히지 않게 한다
const STRINGIFY = { lineWidth: 0 } as const

const COVER_KEYS = ['title', 'sub', 'seconds']
const SCENE_KEYS = ['scene', 'cutBefore', 'trimStart', 'trimEnd', 'playbackRate', 'section', 'captions']
const CAPTION_KEYS = ['at', 'until', 'offset', 'position', 'text']

const asRaw = (value: unknown): Raw => (value !== null && typeof value === 'object' ? (value as Raw) : {})
const asText = (value: unknown) => (value === undefined || value === null ? '' : String(value))
const asTimeRef = (value: unknown): TimeRef | undefined => (typeof value === 'number' || typeof value === 'string' ? value : undefined)

function toCaption(value: unknown): Caption {
  const raw = asRaw(value)
  return {
    at: asTimeRef(raw.at) ?? 'start',
    until: asTimeRef(raw.until),
    offset: typeof raw.offset === 'number' ? raw.offset : undefined,
    position: typeof raw.position === 'string' ? raw.position : undefined,
    text: asText(raw.text),
  }
}

function toItem(value: unknown): TimelineItem {
  const raw = asRaw(value)
  if ('cover' in raw) {
    const cover = asRaw(raw.cover)
    return { kind: 'cover', title: asText(cover.title), sub: asText(cover.sub), seconds: typeof cover.seconds === 'number' ? cover.seconds : undefined }
  }
  const section = Array.isArray(raw.section) ? ([asText(raw.section[0]), asText(raw.section[1])] as [string, string]) : null
  return {
    kind: 'scene', scene: asText(raw.scene), section,
    effects: Array.isArray(raw.effects) ? raw.effects.filter((e) => e && kinds.includes(e.kind)) : undefined,
    cutBefore: raw.cutBefore === true,
    trimStart: typeof raw.trimStart === 'number' ? raw.trimStart : undefined,
    trimEnd: typeof raw.trimEnd === 'number' ? raw.trimEnd : undefined,
    playbackRate: typeof raw.playbackRate === 'number' ? raw.playbackRate : undefined,
    captions: Array.isArray(raw.captions) ? raw.captions.map(toCaption) : [],
  }
}

// yaml은 { a }와 [ a ]의 안쪽 여백을 한 옵션으로만 정해서, [a, b]로 쓴 목록은 노드마다 여백 없이 찍게 한다
function tighten(seq: YAMLSeq) {
  seq.flow = true
  seq.toString = (ctx, onComment, onChompKeep) =>
    YAMLSeq.prototype.toString.call(seq, ctx && { ...ctx, flowCollectionPadding: '' }, onComment, onChompKeep)
}

export function parseProject(text: string): Document {
  const doc = parseDocument(text)
  if (doc.errors.length > 0) {
    throw new Error(doc.errors.map((error) => error.message).join('\n'))
  }
  visit(doc, {
    Seq(_key, seq) {
      if (seq.flow && seq.range && text[seq.range[0] + 1] !== ' ') {
        tighten(seq)
      }
    },
  })
  return doc
}

export function stringifyProject(doc: Document) {
  return doc.toString(STRINGIFY)
}

export function toView(doc: Document): ProjectView {
  const raw = asRaw(doc.toJS())
  const systems = Object.fromEntries(Object.entries(asRaw(raw.systems)).map(([name, color]) => [name, asText(color)]))
  const size = asRaw(raw.size)
  const badge = asRaw(raw.brand)
  return {
    languages: Object.keys(asRaw(raw.translations)),
    portrait: raw.portrait === true,
    brand: raw.brand ? { name: asText(badge.name), color: /^#[0-9a-f]{6}$/i.test(asText(badge.color)) ? asText(badge.color) : '#7c3aed' } : undefined,
    output: asRaw(raw.output),
    name: asText(raw.name),
    site: asText(raw.site),
    size: { width: typeof size.width === 'number' ? size.width : 1920, height: typeof size.height === 'number' ? size.height : 1080 },
    fps: typeof raw.fps === 'number' ? raw.fps : 30,
    speed: typeof raw.speed === 'number' ? raw.speed : 1,
    systems,
    theme: resolveTheme(raw.theme),
    themeOverrides: leafPaths(asRaw(raw.theme)),
    timeline: Array.isArray(raw.timeline) ? raw.timeline.map((item) => ({ ...toItem(item), itemHash: projectHash(item) })) : [],
  }
}

function leafPaths(raw: Raw, prefix = ''): string[] {
  return Object.entries(raw).flatMap(([key, value]) => (value !== null && typeof value === 'object' ? leafPaths(asRaw(value), `${prefix}${key}.`) : [prefix + key]))
}

function sortKeys(node: unknown, order: string[]) {
  if (!isMap(node)) {
    return
  }
  const rank = (key: unknown) => {
    const index = order.indexOf(String(isScalar(key) ? key.value : key))
    return index < 0 ? order.length : index
  }
  node.items.sort((a, b) => rank(a.key) - rank(b.key))
}

/** undefined면 키를 지우고, 새로 생기는 키는 order에 맞는 자리에 둔다 */
function setField(doc: Document, mapPath: Path, key: string, value: unknown, order: string[]) {
  const path = [...mapPath, key]
  const had = doc.hasIn(path)
  if (value === undefined) {
    if (had) {
      doc.deleteIn(path)
    }
    return
  }
  doc.setIn(path, value)
  if (!had) {
    sortKeys(doc.getIn(mapPath, true), order)
  }
}

function seqAt(doc: Document, mapPath: Path, key: string, order: string[]): YAMLSeq {
  const found = doc.getIn([...mapPath, key], true)
  if (isSeq(found)) {
    return found
  }
  const created = new YAMLSeq()
  setField(doc, mapPath, key, created, order)
  return created
}

function move<T>(items: T[], from: number, to: number) {
  if (to < 0 || to >= items.length) {
    return
  }
  const [moved] = items.splice(from, 1)
  items.splice(to, 0, moved)
}

// 항목 사이를 빈 줄로 띄워 쓴 파일이면 순서를 바꾸거나 끼워 넣은 뒤에도 그 모양을 지킨다
function respace(seq: YAMLSeq) {
  const nodes = seq.items.filter(isNode)
  if (!nodes.some((node) => node.spaceBefore)) {
    return
  }
  nodes.forEach((node, index) => {
    node.spaceBefore = index > 0
  })
}

const timeline = (doc: Document) => seqAt(doc, [], 'timeline', [])
const itemPath = (item: number): Path => ['timeline', item]
const coverPath = (item: number): Path => ['timeline', item, 'cover']
const captions = (doc: Document, item: number) => seqAt(doc, itemPath(item), 'captions', SCENE_KEYS)
const captionPath = (item: number, caption: number): Path => ['timeline', item, 'captions', caption]

const keyName = (pair: Pair) => String(isScalar(pair.key) ? pair.key.value : pair.key)

// 새로 생긴 최상위 키가 긴 timeline 뒤에 붙지 않게 그 앞으로 옮긴다
function liftAboveTimeline(doc: Document, key: string) {
  const root = doc.contents
  if (!isMap(root)) {
    return
  }
  const from = root.items.findIndex((pair) => keyName(pair) === key)
  const to = root.items.findIndex((pair) => keyName(pair) === 'timeline')
  if (to >= 0 && from > to) {
    const [pair] = root.items.splice(from, 1)
    root.items.splice(to, 0, pair)
  }
}

// '#'으로 시작하는 값은 따옴표가 꼭 필요하고, 손으로 쓴 파일과 같은 작은따옴표로 맞춘다
function styleNode(doc: Document, value: string | number) {
  const node = doc.createNode(value)
  if (isScalar(node) && typeof value === 'string' && value.startsWith('#')) {
    node.type = Scalar.QUOTE_SINGLE
  }
  return node
}

/** 최상위 key 아래 path에 값을 둔다. 중간 단계가 없으면 만들고, undefined면 지운 뒤 빈 단계를 걷어낸다 */
function setDeep(doc: Document, path: string[], value: string | number | undefined) {
  if (value === undefined) {
    if (doc.hasIn(path)) {
      doc.deleteIn(path)
    }
    for (let depth = path.length - 1; depth >= 1; depth--) {
      const parent = doc.getIn(path.slice(0, depth), true)
      if (!isMap(parent) || parent.items.length > 0) {
        break
      }
      doc.deleteIn(path.slice(0, depth))
    }
    return
  }
  const isNew = !doc.has(path[0])
  for (let depth = 1; depth < path.length; depth++) {
    const parent = path.slice(0, depth)
    if (doc.hasIn(parent) && !isMap(doc.getIn(parent, true))) {
      doc.deleteIn(parent)
    }
  }
  doc.setIn(path, styleNode(doc, value))
  if (isNew) {
    liftAboveTimeline(doc, path[0])
  }
}

/** path는 'caption.size' 꼴. undefined면 기본값으로 되돌린다(키를 지움) */
export function setThemeValue(doc: Document, path: string, value: string | number | undefined) {
  setDeep(doc, ['theme', ...path.split('.')], value)
}

export function setSite(doc: Document, site: string) {
  setDeep(doc, ['site'], site.trim() === '' ? undefined : site.trim())
}

export function setSystemColor(doc: Document, system: string, color: string) {
  setDeep(doc, ['systems', system], color)
}

export function setName(doc: Document, name: string) {
  doc.set('name', name)
}

export function setProjectSize(doc: Document, size: { width: number; height: number } | undefined) {
  if (!size) {
    setDeep(doc, ['size'], undefined)
    return
  }
  const isNew = !doc.has('size')
  const node = doc.createNode({ width: size.width, height: size.height }) as YAMLMap
  node.flow = true
  doc.set('size', node)
  if (isNew) {
    liftAboveTimeline(doc, 'size')
  }
}

export function setProjectFps(doc: Document, fps: number | undefined) {
  setDeep(doc, ['fps'], fps)
}

export function setOutput(doc: Document, key: keyof OutputSettings, value?: number) {
  setDeep(doc, ['output', key], value)
}

export function setProjectSpeed(doc: Document, speed: number | undefined) {
  setDeep(doc, ['speed'], speed)
}

export function insertCover(doc: Document, at: number) {
  const cover = doc.createNode({ title: t('timeline.newCover'), seconds: 2 }) as YAMLMap
  cover.flow = true
  const seq = timeline(doc)
  seq.items.splice(at, 0, doc.createNode({ cover }))
  respace(seq)
}

export function insertScene(doc: Document, at: number, scene: string) {
  const seq = timeline(doc)
  seq.items.splice(at, 0, doc.createNode({ scene }))
  respace(seq)
}

export function moveItem(doc: Document, from: number, to: number) {
  const seq = timeline(doc)
  move(seq.items, from, to)
  respace(seq)
}

export function copyItems(doc: Document, indices: number[]) {
  const seq = timeline(doc)
  return indices.flatMap((index) => {
    const node = seq.items[index]
    return isMap(node) ? [node.clone()] : []
  })
}

export function pasteItems(doc: Document, at: number, items: ReturnType<typeof copyItems>) {
  const seq = timeline(doc)
  seq.items.splice(at, 0, ...items.map((item) => item.clone()))
  respace(seq)
}

export function duplicateItem(doc: Document, index: number) {
  const seq = timeline(doc)
  const item = seq.items[index]
  if (!isMap(item)) return
  seq.items.splice(index + 1, 0, item.clone())
  respace(seq)
}

export function cutItem(doc: Document, index: number, cut: { left: number | null; right: number | null }) {
  const split = cut.left !== null && cut.right !== null
  if (split) {
    duplicateItem(doc, index)
    setCutBefore(doc, index + 1, true)
  }
  if (cut.left !== null) setSceneEdit(doc, index, 'trimEnd', cut.left)
  if (cut.right !== null) setSceneEdit(doc, split ? index + 1 : index, 'trimStart', cut.right)
}

export function duplicateCaption(doc: Document, item: number, index: number) {
  const seq = captions(doc, item)
  const caption = seq.items[index]
  if (isMap(caption)) seq.items.splice(index + 1, 0, caption.clone())
}

export function removeItem(doc: Document, index: number) {
  const seq = timeline(doc)
  seq.items.splice(index, 1)
  respace(seq)
}

export function setCoverTitle(doc: Document, item: number, title: string) {
  setField(doc, coverPath(item), 'title', title, COVER_KEYS)
}

export function setCoverSub(doc: Document, item: number, sub: string) {
  setField(doc, coverPath(item), 'sub', sub === '' ? undefined : sub, COVER_KEYS)
}

export function setCoverSeconds(doc: Document, item: number, seconds: number | undefined) {
  setField(doc, coverPath(item), 'seconds', seconds, COVER_KEYS)
}

export function setCutBefore(doc: Document, index: number, cut: boolean) {
  setField(doc, itemPath(index), 'cutBefore', cut || undefined, SCENE_KEYS)
}

export function setSceneEdit(doc: Document, item: number, key: keyof SceneEdit, value?: number) {
  setField(doc, itemPath(item), key, value, SCENE_KEYS)
}

export function setSection(doc: Document, item: number, section: [string, string]) {
  if (section[0] === '' && section[1] === '') {
    setField(doc, itemPath(item), 'section', undefined, SCENE_KEYS)
    return
  }
  const node = doc.createNode(section) as YAMLSeq
  tighten(node)
  setField(doc, itemPath(item), 'section', node, SCENE_KEYS)
}

export function addCaption(doc: Document, item: number, at: TimeRef = 'start', before?: number) {
  const node = doc.createNode({ at, text: '' }) as YAMLMap
  node.flow = true
  const seq = captions(doc, item)
  seq.items.splice(before ?? seq.items.length, 0, node)
}

export function removeCaption(doc: Document, item: number, caption: number) {
  const seq = captions(doc, item)
  seq.items.splice(caption, 1)
  if (seq.items.length === 0) {
    setField(doc, itemPath(item), 'captions', undefined, SCENE_KEYS)
  }
}

export function moveCaption(doc: Document, item: number, from: number, to: number) {
  move(captions(doc, item).items, from, to)
}

export function setCaptionAt(doc: Document, item: number, caption: number, at: TimeRef) {
  setField(doc, captionPath(item, caption), 'at', at, CAPTION_KEYS)
}

export function setCaptionUntil(doc: Document, item: number, caption: number, until: TimeRef | undefined) {
  setField(doc, captionPath(item, caption), 'until', until, CAPTION_KEYS)
}

export function setCaptionOffset(doc: Document, item: number, caption: number, offset: number | undefined) {
  setField(doc, captionPath(item, caption), 'offset', offset === 0 ? undefined : offset, CAPTION_KEYS)
}

export function setCaptionPosition(doc: Document, item: number, caption: number, position: CaptionPosition | undefined) {
  setField(doc, captionPath(item, caption), 'position', position, CAPTION_KEYS)
}

export function setCaptionText(doc: Document, item: number, caption: number, text: string) {
  setField(doc, captionPath(item, caption), 'text', text, CAPTION_KEYS)
}

export function setEffects(doc: Document, index: number, effects: Effect[]) {
  setField(doc, ['timeline', index], 'effects', effects.length ? doc.createNode(effects) : undefined, SCENE_KEYS)
}

export function setBrand(doc: Document, brand: Brand) {
  doc.set('brand', doc.createNode(brand))
  liftAboveTimeline(doc, 'brand')
}

export function insertCard(doc: Document, intro: boolean, title: string, sub: string) {
  const at = intro ? 0 : timeline(doc).items.length
  insertCover(doc, at)
  setCoverTitle(doc, at, title)
  setCoverSub(doc, at, sub)
  setCoverSeconds(doc, at, intro ? 2 : 3)
}
