// @ts-nocheck — 이 함수는 통째로 문자열이 되어 촬영 대상 페이지 안에서 실행된다. 바깥 값을 참조하지 않는다

/**
 * 촬영 대상 페이지에 넣는 화면 효과(가짜 포인터, 클릭 물결, 확대, 강조)
 * <p>확대는 body에 transform을 거는 방식이라 창 자체가 스크롤되면 어긋남. 그런 사이트는 opts.css로 스크롤을 안쪽 영역으로 옮겨 둠
 * @param opts css는 프로젝트가 주는 사이트별 보정 스타일
 */
export function inject(opts) {
  if (window.__tvr) {
    return
  }
  let saved = null
  try {
    saved = JSON.parse(window.name).tvr
  } catch (e) {}
  const st = { s: 1, tx: 0, ty: 0, x: saved ? saved.x : 0, y: saved ? saved.y : 0, placed: !!saved }
  const EASE = 'cubic-bezier(.65,0,.35,1)'
  const fx = (opts && opts.effects) || {}
  const pointerSize = typeof fx.pointerSize === 'number' && fx.pointerSize >= 16 && fx.pointerSize <= 64 ? fx.pointerSize : 34
  const pointerFill = typeof fx.pointerFill === 'string' && /^#[0-9a-fA-F]{6}$/.test(fx.pointerFill) ? fx.pointerFill : '#111111'
  const pointerStroke = typeof fx.pointerStroke === 'string' && /^#[0-9a-fA-F]{6}$/.test(fx.pointerStroke) ? fx.pointerStroke : '#ffffff'
  const rippleColor = typeof fx.rippleColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(fx.rippleColor) ? fx.rippleColor : '#2563eb'
  const spotColor = typeof fx.spotColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(fx.spotColor) ? fx.spotColor : '#60a5fa'
  const dimOpacity = typeof fx.dimOpacity === 'number' && fx.dimOpacity >= 0 && fx.dimOpacity <= 1 ? fx.dimOpacity : 0.5
  const tipX = Math.round((pointerSize * 5) / 34)
  const tipY = Math.round((pointerSize * 3) / 34)

  const css = document.createElement('style')
  css.textContent = `
    .tvr-cursor{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:${pointerSize}px;height:${pointerSize}px;opacity:0;
      filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));will-change:transform}
    .tvr-cursor.on{opacity:1}
    .tvr-ring{position:fixed;left:0;top:0;z-index:2147483646;pointer-events:none;width:72px;height:72px;margin:-36px 0 0 -36px;
      border-radius:50%;background:color-mix(in srgb,${rippleColor} 28%,transparent);border:2px solid color-mix(in srgb,${rippleColor} 75%,transparent);animation:tvr-ring .55s ease-out forwards}
    @keyframes tvr-ring{from{scale:.15;opacity:1}to{scale:1;opacity:0}}
    .tvr-spot{position:fixed;left:0;top:0;z-index:2147483640;pointer-events:none;opacity:0;
      box-shadow:0 0 0 3px ${spotColor},0 0 0 8px color-mix(in srgb,${spotColor} 28%,transparent),0 0 0 9999px rgba(15,23,42,${dimOpacity});transition:opacity .35s ease}
    .tvr-spot.on{opacity:1}
    .tvr-spot.move{transition:opacity .35s ease,left .5s ${EASE},top .5s ${EASE},width .5s ${EASE},height .5s ${EASE}}
    .tvr-spot.tagged{box-shadow:0 0 0 3px #a78bfa,0 0 0 9px rgba(167,139,250,.35),0 0 26px 10px rgba(139,92,246,.45),0 0 0 9999px rgba(15,23,42,${dimOpacity})}
    .tvr-tag{position:absolute;left:-3px;bottom:100%;margin-bottom:12px;display:none;white-space:nowrap;
      background:linear-gradient(100deg,#7c3aed,#2563eb);color:#fff;font:700 17px/1 'Pretendard Variable',Pretendard,'Malgun Gothic',sans-serif;
      padding:9px 15px;border-radius:999px;box-shadow:0 6px 18px rgba(76,29,149,.45);letter-spacing:-.01em}
    .tvr-spot.below .tvr-tag{bottom:auto;top:100%;margin:12px 0 0}
    .tvr-spot.tagged .tvr-tag{display:inline-block}
    ${opts.css || ''}
  `
  const el = (cls, html) => {
    const e = document.createElement('div')
    e.className = cls
    // 포인터·강조 같은 연출 요소가 화면 요소 목록(probe, failed.yml)에 섞이지 않게 한다
    e.setAttribute('aria-hidden', 'true')
    if (html) {
      e.innerHTML = html
    }
    return e
  }
  const cursor = el(
    'tvr-cursor',
    `<svg viewBox="0 0 24 24" width="${pointerSize}" height="${pointerSize}"><path d="M4 2.5v17.2l4.6-4.3 3 6.9 2.9-1.3-3-6.8h6.3z" fill="${pointerFill}" stroke="${pointerStroke}" stroke-width="1.6" stroke-linejoin="round"/></svg>`,
  )
  const spot = el('tvr-spot', '<span class="tvr-tag"></span>')

  const place = (ms) => {
    cursor.style.transition = ms ? `transform ${ms}ms cubic-bezier(.45,.05,.2,1)` : 'none'
    cursor.style.transform = `translate(${st.x - tipX}px,${st.y - tipY}px)`
    cursor.classList.toggle('on', st.placed)
  }
  const apply = (ms) => {
    document.body.style.transformOrigin = '0 0'
    document.body.style.transition = `transform ${ms}ms ${EASE}`
    document.body.style.transform = `translate(${st.tx}px,${st.ty}px) scale(${st.s})`
  }
  const pointer = () => ({ x: st.x * st.s + st.tx, y: st.y * st.s + st.ty })

  const boot = () => {
    document.head.appendChild(css)
    document.documentElement.setAttribute('spellcheck', 'false')
    document.body.appendChild(spot)
    document.body.appendChild(cursor)
    place(0)
  }
  if (document.body) {
    boot()
  } else {
    document.addEventListener('DOMContentLoaded', boot)
  }
  // 같은 탭에서 다음 화면으로 넘어갈 때 포인터가 제자리에서 이어지도록 위치를 남긴다
  window.addEventListener('pagehide', () => {
    if (st.placed) {
      window.name = JSON.stringify({ tvr: pointer() })
    }
  })

  window.__tvr = {
    /** 화면 좌표(지금 보이는 위치)로 포인터 이동 */
    moveTo(vx, vy, ms) {
      st.x = (vx - st.tx) / st.s
      st.y = (vy - st.ty) / st.s
      st.placed = true
      place(ms)
    },
    /** 새 화면이 위치를 이어받지 못했을 때만 포인터를 그 자리에 놓는다 */
    restore(vx, vy) {
      if (!st.placed) {
        this.moveTo(vx, vy, 0)
      }
    },
    pointer,
    ripple() {
      const ring = el('tvr-ring')
      ring.style.left = st.x + 'px'
      ring.style.top = st.y + 'px'
      document.body.appendChild(ring)
      setTimeout(() => ring.remove(), 700)
    },
    /** 화면 좌표의 사각형을 가운데로 끌어와 scale배 확대. 화면 밖 빈 곳이 보이지 않게 가장자리에서 멈춘다 */
    zoomTo(rect, scale, ms) {
      const cx = (rect.x + rect.width / 2 - st.tx) / st.s
      const cy = (rect.y + rect.height / 2 - st.ty) / st.s
      const W = window.innerWidth
      const H = window.innerHeight
      st.s = scale
      st.tx = Math.min(0, Math.max(W * (1 - scale), W / 2 - scale * cx))
      st.ty = Math.min(0, Math.max(H * (1 - scale), H / 2 - scale * cy))
      apply(ms)
    },
    zoomOut(ms) {
      st.s = 1
      st.tx = 0
      st.ty = 0
      apply(ms)
    },
    /** 화면 좌표의 사각형만 남기고 바깥을 어둡게, 테두리를 두른다. 이미 켜져 있으면 그 자리로 미끄러져 간다 */
    spot(rect, pad, radius, tag, below) {
      if (!rect) {
        spot.classList.remove('on')
        return
      }
      spot.classList.toggle('move', spot.classList.contains('on'))
      spot.classList.toggle('tagged', !!tag)
      spot.classList.toggle('below', !!below)
      spot.firstChild.textContent = tag || ''
      spot.style.left = (rect.x - st.tx) / st.s - pad + 'px'
      spot.style.top = (rect.y - st.ty) / st.s - pad + 'px'
      spot.style.width = rect.width / st.s + pad * 2 + 'px'
      spot.style.height = rect.height / st.s + pad * 2 + 'px'
      spot.style.borderRadius = radius + pad + 'px'
      spot.classList.add('on')
    },
  }
}
