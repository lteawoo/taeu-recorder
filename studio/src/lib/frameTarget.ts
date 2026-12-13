export type Point = { x: number; y: number }
export type FrameTarget = {
  seconds: number
  source: 'recorded' | 'proposed'
  shape: Point & ({ kind: 'point' } | { kind: 'area'; width: number; height: number })
}

export function videoBounds(box: { width: number; height: number }, width: number, height: number) {
  const scale = Math.min(box.width / width, box.height / height)
  return { left: (box.width - width * scale) / 2, top: (box.height - height * scale) / 2,
    width: width * scale, height: height * scale }
}

export function frameShape(a: Point, b: Point): FrameTarget['shape'] {
  const width = Math.abs(a.x - b.x), height = Math.abs(a.y - b.y)
  if (!width || !height) return { kind: 'point', ...a }
  return { kind: 'area', x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width, height }
}

export function frameInstruction({ shape, seconds, source }: FrameTarget) {
  const pct = (n: number) => (100 * n).toFixed(2) + '%'
  const size = shape.kind === 'area' ? ', width=' + pct(shape.width) + ', height=' + pct(shape.height) : ''
  return [
    'Visual reference on the ' + source + ' take at source time ' + seconds.toFixed(3) + ' seconds.',
    shape.kind + ' from the top left of the video frame: x=' + pct(shape.x) + ', y=' + pct(shape.y) + size + '.',
    'Use this as a hint. Verify the intended element from the script and site files. If ambiguous, ask for clarification.',
  ].join(' ')
}
