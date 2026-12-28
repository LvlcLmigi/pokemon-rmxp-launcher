'use strict'
// The box in your hands: turning it, lighting it, and flying it on and off the shelf.
const Scene = (() => {
  const REST = { x: -5, y: -26, z: 1 }
  const pose = { ...REST }, vel = { x: 0, y: 0 }
  let cube = null, target = null, drag = null, touched = 0, calm = false, flying = null, last = 0

  const rad = d => d * Math.PI / 180
  const NORMALS = { front: [0, 0, 1], back: [0, 0, -1], spine: [-1, 0, 0], edge: [1, 0, 0], top: [0, -1, 0], base: [0, 1, 0] }
  const LIGHT = [-0.35, -0.55, 0.76]

  function paint(t) {
    if (!cube) return
    const sway = calm || drag || t - touched < 1800 || !document.hasFocus() ? 0 : Math.min(1, (t - touched - 1800) / 1500)
    const x = pose.x + sway * Math.sin(t / 1900) * 2.2, y = pose.y + sway * Math.sin(t / 2700) * 7
    cube.style.transform = `scale3d(${pose.z},${pose.z},${pose.z}) rotateX(${x}deg) rotateY(${y}deg)`
    const cx = Math.cos(rad(x)), sx = Math.sin(rad(x)), cy = Math.cos(rad(y)), sy = Math.sin(rad(y))
    for (const f of cube.children) {
      const [a, b, c] = NORMALS[f.dataset.f]
      const x1 = a * cy + c * sy, z1 = -a * sy + c * cy
      const y2 = b * cx - z1 * sx, z2 = b * sx + z1 * cx
      const lit = Math.max(0, x1 * LIGHT[0] + y2 * LIGHT[1] + z2 * LIGHT[2])
      f.style.setProperty('--dark', (0.62 * (1 - lit)).toFixed(3))
      f.style.setProperty('--shine', `${(50 + x1 * 95).toFixed(1)}%`)
    }
  }

  function tick(t) {
    requestAnimationFrame(tick)
    if (!cube || flying) return
    const dt = Math.min(3, (t - last) / 16.7); last = t
    if (target) {
      let left = 0
      for (const k of ['x', 'y', 'z']) { const d = target[k] - pose[k]; pose[k] += d * Math.min(1, 0.14 * dt); left += Math.abs(d) }
      if (left < 0.05) target = null
      touched = t
    } else if (!drag) {
      pose.y += vel.y * dt; pose.x = clamp(pose.x + vel.x * dt)
      vel.x *= 0.94 ** dt; vel.y *= 0.94 ** dt
      if (Math.abs(vel.x) + Math.abs(vel.y) > 0.05) touched = t
    }
    paint(t)
  }
  const clamp = v => Math.max(-75, Math.min(75, v))
  requestAnimationFrame(tick)

  function spin(dx, dy) { target = null; pose.y += dx; pose.x = clamp(pose.x + dy); touched = performance.now() }
  function flip() { target = { x: REST.x, y: Math.round((pose.y - REST.y) / 180 + 1) * 180 + REST.y, z: pose.z }; vel.x = vel.y = 0 }
  function reset() { pose.y = ((pose.y + 180) % 360 + 360) % 360 - 180; target = { ...REST }; vel.x = vel.y = 0 }
  function zoom(k) { target = null; pose.z = Math.max(0.6, Math.min(1.7, pose.z * k)); touched = performance.now() }

  function bind(stage) {
    stage.addEventListener('pointerdown', e => {
      if (e.button || e.target.closest('button') || !cube || flying) return
      stage.setPointerCapture(e.pointerId)
      drag = { x: e.clientX, y: e.clientY, t: e.timeStamp, far: 0, onBox: !!e.target.closest('.cube') }
      vel.x = vel.y = 0; target = null; stage.classList.add('held')
    })
    stage.addEventListener('pointermove', e => {
      if (!drag) return
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y, dt = Math.max(8, e.timeStamp - drag.t)
      spin(dx * 0.45, -dy * 0.35)
      vel.y = dx * 0.45 * 16.7 / dt; vel.x = -dy * 0.35 * 16.7 / dt
      Object.assign(drag, { x: e.clientX, y: e.clientY, t: e.timeStamp, far: drag.far + Math.abs(dx) + Math.abs(dy) })
    })
    const end = e => {
      if (!drag) return
      if (drag.far < 5 && drag.onBox && e.type === 'pointerup') flip()
      if (calm || e.timeStamp - drag.t > 80) vel.x = vel.y = 0
      drag = null; stage.classList.remove('held')
    }
    stage.addEventListener('pointerup', end); stage.addEventListener('pointercancel', end)
    stage.addEventListener('wheel', e => { if (cube) zoom(e.deltaY < 0 ? 1.08 : 1 / 1.08) }, { passive: true })
  }

  // Follows the cube through re-renders. `null` puts it away.
  function hold(el, fresh) {
    if (fresh) { Object.assign(pose, REST); target = null; vel.x = vel.y = 0; touched = performance.now() }
    cube = el; paint(performance.now())
  }

  // Moves the box between its place on the shelf (`from`) and the camera.
  async function fly(from, home) {
    if (!cube || calm || !from) return
    const holder = cube.parentElement
    const r = holder.getBoundingClientRect()
    const dx = from.left + from.width / 2 - r.left - r.width / 2, dy = from.top + from.height / 2 - r.top - r.height / 2, k = from.width / r.width
    if (!home) for (const m of ['y', 'x']) pose[m] = m === 'y' ? ((pose.y + 180) % 360 + 360) % 360 - 180 : pose.x
    const held = `scale3d(${pose.z},${pose.z},${pose.z}) rotateX(${pose.x}deg) rotateY(${pose.y}deg)`
    const flat = 'scale3d(1,1,1) rotateX(0deg) rotateY(0deg)'
    const far = `translate(${dx}px,${dy}px) scale(${k})`
    const time = home ? 820 : 520, easing = 'cubic-bezier(.3,.05,.15,1)'
    const path = home
      ? [{ transform: far }, { transform: `translate(${dx}px,${dy - 46}px) scale(${k * 1.12})`, offset: 0.2 }, { transform: 'translate(0,0) scale(1)' }]
      : [{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${dx}px,${dy - 30}px) scale(${k * 1.08})`, offset: 0.78 }, { transform: far }]
    const turn = home
      ? [{ transform: flat }, { transform: 'scale3d(1,1,1) rotateX(6deg) rotateY(-10deg)', offset: 0.2 }, { transform: 'scale3d(1,1,1) rotateX(-12deg) rotateY(-52deg)', offset: 0.7 }, { transform: held }]
      : [{ transform: held }, { transform: flat, offset: 0.75 }, { transform: flat }]
    flying = [holder.animate(path, { duration: time, easing, fill: 'both' }), cube.animate(turn, { duration: time, easing, fill: 'both' })]
    const mine = flying
    await Promise.all(mine.map(a => a.finished.catch(() => {})))
    if (home) mine.forEach(a => a.cancel())
    if (flying === mine) flying = null
    touched = performance.now()
  }

  return { bind, hold, fly, spin, flip, reset, zoom, setCalm: v => { calm = v }, isCalm: () => calm }
})()
