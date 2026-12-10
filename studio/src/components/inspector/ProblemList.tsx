export function ProblemList({ messages }: { messages: string[] }) {
  if (messages.length === 0) {
    return null
  }
  return (
    <ul className="grid gap-0.5 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs">
      {messages.map((message) => (
        <li key={message}>{message}</li>
      ))}
    </ul>
  )
}
