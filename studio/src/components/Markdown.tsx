import { lazy, memo, Suspense, type ComponentProps } from 'react'

const Body = lazy(() => import('./MarkdownBody').then(({ Markdown }) => ({ default: Markdown })))

export const Markdown = memo(function Markdown(props: ComponentProps<typeof Body>) {
  return <Suspense fallback={<div className="whitespace-pre-wrap">{props.content}</div>}>
    <Body {...props} />
  </Suspense>
})
