import * as THREE from 'three'
import { campusGuideUrl, githubUrl } from '../site'
import { FANS, TERRACE, terraceHeight } from './landmark-terrace'
import { TOWER } from './places'
import type { Stage, System } from './stage'
import type { Point } from './types'

/**
 * Two cloth banners on bamboo, one in each planter either side of the way most people arrive: who made this, and how to help.
 * One painted sheet and one mesh, so the pair of them is a single draw.
 */
const SHEET = [1024, 512] as const
const CLOTH = { wide: 7.2, tall: 1.7, foot: 3.5 }
/** Metres from the tower, up among the hedges, where neither hides the clock from the steps. */
const OUT = 19
/** Where most people first stand. */
const ARRIVE: Point = [TOWER[0] + Math.cos(-1.9) * 37, TOWER[1] + Math.sin(-1.9) * 37]

type Banner = { turn: number; paper: string; ink: string; accent: string; small: string; big: string; under: string; offer: string; href: string }
export const BANNERS: readonly Banner[] = [
  { turn: FANS[2], paper: '#f4ead0', ink: '#1c2340', accent: '#b3261e', small: 'this campus was made by', big: 'sanjai balajee', under: 'github.com/sanjaibalajee', offer: 'see who made this', href: githubUrl },
  { turn: FANS[1], paper: '#1c2340', ink: '#f4efe0', accent: '#f0b322', small: 'went here too?', big: 'help build it', under: 'half the jobs need no code', offer: 'help build the campus', href: campusGuideUrl },
]
const BAMBOO = '#b9924f'

/** Where a banner hangs, and the paving in front of it where it can be read and answered. It faces halfway between straight out and the way people arrive. */
export const placeOf = ({ turn }: Pick<Banner, 'turn'>) => {
  const [ox, oz] = [Math.cos(turn), Math.sin(turn)]
  const [x, z] = [TOWER[0] + ox * OUT, TOWER[1] + oz * OUT]
  const far = Math.hypot(ARRIVE[0] - x, ARRIVE[1] - z)
  const [fx, fz] = [ox + (ARRIVE[0] - x) / far, oz + (ARRIVE[1] - z) / far]
  const yaw = Math.atan2(fx, fz)
  const reach = TERRACE.edge + 1.4 - OUT
  return { x, z, yaw, foot: [x + Math.sin(yaw) * reach, z + Math.cos(yaw) * reach] as Point }
}

function paint(scale: number) {
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = SHEET.map(size => size * scale)
  const c = canvas.getContext('2d')
  if (c) {
    c.scale(scale, scale)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    BANNERS.forEach(({ paper, ink, accent, small, big, under }, i) => {
      const top = i * 242
      c.fillStyle = paper
      c.fillRect(0, top, SHEET[0], 242)
      c.fillStyle = accent
      for (const y of [10, 226]) c.fillRect(0, top + y, SHEET[0], 6)
      const line = (text: string, y: number, font: string, colour: string) => {
        c.font = font
        c.fillStyle = colour
        c.fillText(text, SHEET[0] / 2, top + y, SHEET[0] * 0.94)
      }
      line(small, 48, '600 38px Verdana, sans-serif', ink)
      line(big, 122, '900 104px Georgia, serif', accent)
      line(under, 198, '600 38px Verdana, sans-serif', ink)
    })
    c.fillStyle = BAMBOO
    c.fillRect(0, 484, SHEET[0], 28)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

/** `hang` holds, for every corner that moves, which one it is and how far from the poles, 0 to 1. */
function build(heightAt: (r: number) => number, light: boolean) {
  const [position, normal, uv]: number[][] = [[], [], []]
  const hang: { corner: number; loose: number; phase: number; out: readonly [number, number] }[] = []
  const parts = light ? 6 : 12
  BANNERS.forEach((banner, i) => {
    const { x, z, yaw } = placeOf(banner)
    const [cos, sin] = [Math.cos(yaw), Math.sin(yaw)]
    const base = heightAt(OUT)
    const put = (across: number, up: number, out: number, facing: number, u: number, v: number, loose = 0) => {
      if (loose) hang.push({ corner: position.length / 3, loose, phase: across * 0.9 + up + i * 2, out: [sin, cos] })
      position.push(x + across * cos + out * sin, base + up, z - across * sin + out * cos)
      normal.push(sin * facing, 0, cos * facing)
      uv.push(u / SHEET[0], 1 - v / SHEET[1])
    }
    const { wide, tall, foot } = CLOTH
    const cloth = (from: number, to: number, facing: number) => {
      for (const [t, up] of facing > 0 ? [[from, 0], [to, 0], [to, 1], [from, 0], [to, 1], [from, 1]] : [[to, 0], [from, 0], [from, 1], [to, 0], [from, 1], [to, 1]]) {
        // The top edge is tied along a rope that dips a little; the foot has only its corners tied.
        const belly = Math.sin(t * Math.PI)
        const [u, v] = facing > 0 ? [t * SHEET[0], i * 242 + (1 - up) * 241 + 0.5] : [512, i * 242 + 5]
        put((t - 0.5) * wide, foot + up * tall - belly * 0.12, facing * 0.012, facing, u, v, belly * (up ? 0.25 : 1))
      }
    }
    for (let k = 0; k < parts; k++) for (const facing of [1, -1]) cloth(k / parts, (k + 1) / parts, facing)
    const sides = light ? 4 : 6
    for (const end of [-1, 1]) for (let k = 0; k < sides; k++) {
      const [a, b] = [(k / sides) * Math.PI * 2, ((k + 1) / sides) * Math.PI * 2]
      const at = end * (wide / 2 + 0.07)
      for (const [turn, up] of [[a, 0], [a, 1], [b, 1], [a, 0], [b, 1], [b, 0]]) put(at + Math.cos(turn) * 0.07, up * (foot + tall + 0.35), -Math.sin(turn) * 0.07, 1, 20, 498)
    }
  })
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.computeBoundingSphere()
  return { geometry, hang, rest: Float32Array.from(position) }
}

export function createMakerBanners(stage: Stage): System {
  const { scene, camera, player, air, tier, still } = stage
  const light = tier === 'low'
  const map = paint(light ? 0.5 : 1)
  const material = new THREE.MeshLambertMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.12 })
  const { geometry, hang, rest } = build(terraceHeight, light)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'maker banners'
  mesh.castShadow = !light
  mesh.matrixAutoUpdate = false
  scene.add(mesh)
  const corners = geometry.getAttribute('position') as THREE.BufferAttribute
  const spots = BANNERS.map(banner => ({
    at: placeOf(banner).foot,
    offer: { text: banner.offer, distance: 0, run: () => void window.open(banner.href, '_blank', 'noopener') },
  }))
  return {
    update() {
      const away = Math.hypot(camera.position.x - TOWER[0], camera.position.z - TOWER[1])
      mesh.visible = away < 170
      if (!mesh.visible) return
      material.emissiveIntensity = 0.12 + air.night * 0.4
      if (!still && !light && away < 75) {
        for (const { corner, loose, phase, out } of hang) {
          const sway = (Math.sin(stage.time * 1.7 + phase) * 0.11 + Math.sin(stage.time * 2.9 + phase * 1.7) * 0.04) * loose
          corners.setX(corner, rest[corner * 3] + sway * out[0])
          corners.setZ(corner, rest[corner * 3 + 2] + sway * out[1])
        }
        corners.needsUpdate = true
      }
      if (!player.enabled || player.riding) return
      for (const { at, offer } of spots) {
        offer.distance = Math.hypot(player.position.x - at[0], player.position.z - at[1])
        if (offer.distance < 3.4) stage.offer(offer)
      }
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
      map.dispose()
    },
  }
}
