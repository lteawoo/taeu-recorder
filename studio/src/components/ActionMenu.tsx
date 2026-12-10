import type { ReactNode } from 'react'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'

interface Action {
  label: string
  icon?: ReactNode
  disabled?: boolean
  /** 삭제처럼 되돌리기 어려운 동작 */
  danger?: boolean
  onSelect?: () => void
  /** 있으면 옆으로 펼쳐지는 하위 메뉴가 된다 */
  items?: Action[]
}

export type MenuEntry = Action | 'separator'

interface Props {
  /** 메뉴가 열리는 순간의 상태(선택한 글자 등)로 항목을 만들 수 있게 함수로도 받는다 */
  entries: MenuEntry[] | (() => MenuEntry[])
  onOpen?: () => void
  children: ReactNode
}

function Entry({ entry }: { entry: MenuEntry }) {
  if (entry === 'separator') {
    return <ContextMenuSeparator />
  }
  if (entry.items) {
    return (
      <ContextMenuSub>
        <ContextMenuSubTrigger disabled={entry.disabled || entry.items.length === 0}>
          {entry.icon}
          {entry.label}
        </ContextMenuSubTrigger>
        <ContextMenuSubContent>
          {entry.items.map((item) => (
            <Entry key={item.label} entry={item} />
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>
    )
  }
  return (
    <ContextMenuItem disabled={entry.disabled} variant={entry.danger ? 'destructive' : 'default'} onSelect={entry.onSelect}>
      {entry.icon}
      {entry.label}
    </ContextMenuItem>
  )
}

const isEditable = (target: EventTarget) => target instanceof Element && target.closest('input, textarea, [contenteditable="true"]') !== null

/** 우클릭 메뉴. 메뉴의 항목은 화면의 버튼으로도 할 수 있는 일의 지름길이어야 한다 */
export function ActionMenu({ entries, onOpen, children }: Props) {
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) {
          onOpen?.()
        }
      }}
    >
      <ContextMenuTrigger
        asChild
        // 글자를 넣는 칸에서는 이 메뉴 대신 복사·붙여넣기 메뉴가 떠야 한다
        onContextMenuCapture={(event) => {
          if (isEditable(event.target)) {
            event.stopPropagation()
          }
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-40">
        <Entries entries={entries} />
      </ContextMenuContent>
    </ContextMenu>
  )
}

// 열려 있는 동안에만 그려지므로, 함수로 받은 항목은 열릴 때의 상태로 만들어진다
function Entries({ entries }: Pick<Props, 'entries'>) {
  const list = typeof entries === 'function' ? entries() : entries
  return (
    <>
      {list.map((entry, index) => (
        <Entry key={entry === 'separator' ? `separator-${index}` : entry.label} entry={entry} />
      ))}
    </>
  )
}

export const copyText = (text: string) => navigator.clipboard.writeText(text).catch(() => {})

export const selectedText = () => window.getSelection()?.toString() ?? ''
