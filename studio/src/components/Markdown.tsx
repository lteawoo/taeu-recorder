import type { ComponentProps } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { bridge } from '@/bridge'
import { safeExternalUrl } from '@/lib/markdown'

interface Props extends Omit<ComponentProps<'div'>, 'children'> {
  content: string
  onOpenLink?: (url: string) => void
}

const openDefault = (url: string) => {
  void bridge.openExternal(url).catch(() => {})
}

function makeComponents(onOpenLink: (url: string) => void): Components {
  return {
    h1: ({ children }) => <h1 className="mt-3 mb-1.5 text-base font-semibold first:mt-0">{children}</h1>,
    h2: ({ children }) => <h2 className="mt-3 mb-1.5 text-[15px] font-semibold first:mt-0">{children}</h2>,
    h3: ({ children }) => <h3 className="mt-2.5 mb-1 text-sm font-semibold first:mt-0">{children}</h3>,
    h4: ({ children }) => <h4 className="mt-2 mb-1 text-sm font-medium first:mt-0">{children}</h4>,
    p: ({ children }) => <p className="my-1.5 first:mt-0 last:mb-0">{children}</p>,
    ul: ({ children }) => <ul className="my-1.5 list-disc space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ul>,
    ol: ({ children }) => <ol className="my-1.5 list-decimal space-y-1 pl-5 first:mt-0 last:mb-0">{children}</ol>,
    li: ({ children }) => <li className="leading-6 [&>p]:my-0.5">{children}</li>,
    blockquote: ({ children }) => <blockquote className="my-2 border-l-2 border-border pl-3 text-muted-foreground first:mt-0 last:mb-0">{children}</blockquote>,
    hr: () => <hr className="my-3 border-border" />,
    strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
    pre: ({ children }) => (
      <pre className="my-2 overflow-x-auto rounded-md border bg-muted/60 p-2.5 font-mono text-xs leading-5 first:mt-0 last:mb-0 [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-xs">
        {children}
      </pre>
    ),
    code: ({ children }) => <code className="rounded bg-muted px-1 py-0.5 font-mono text-[12px]">{children}</code>,
    table: ({ children }) => (
      <div className="my-2 overflow-x-auto rounded-md border first:mt-0 last:mb-0">
        <table className="w-full border-collapse text-xs">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-muted/50 text-left">{children}</thead>,
    th: ({ children }) => <th className="border-b px-2.5 py-1.5 font-medium">{children}</th>,
    td: ({ children }) => <td className="border-t px-2.5 py-1.5 align-top">{children}</td>,
    a: ({ href, children }) => {
      const safe = safeExternalUrl(href)
      if (!safe) {
        return <span className="underline decoration-dotted">{children}</span>
      }
      return (
        <a
          href={safe}
          className="text-sky-300 underline-offset-2 hover:underline"
          onClick={(event) => {
            event.preventDefault()
            onOpenLink(safe)
          }}
        >
          {children}
        </a>
      )
    },
  }
}

export function Markdown({ content, className, onOpenLink = openDefault, ...props }: Props) {
  return (
    <div {...props} data-testid="markdown" className={`min-w-0 break-words text-sm leading-6 ${className ?? ''}`}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={makeComponents(onOpenLink)}>
        {content}
      </ReactMarkdown>
    </div>
  )
}
