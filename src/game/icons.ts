import { shipShapes } from "@/lib/shipShapes";

export const SHP = {
  DD: { L: 22, h: 10, p: shipShapes.DD },
  CA: { L: 26, h: 10, p: shipShapes.CA },
  BB: { L: 30, h: 11, p: shipShapes.BB },
  CV: { L: 30, h: 11, p: shipShapes.CV },
  SS: { L: 20, h: 7.5, p: shipShapes.SS },
} as const;

export function glyph(ctx: CanvasRenderingContext2D, cls: keyof typeof SHP, angle: number) {
  const { L, h, p } = SHP[cls]
  ctx.save()
  ctx.rotate(angle)
  ctx.beginPath()
  for (const poly of p) {
    poly.forEach(([u, v], i) => {
      const x = (u - .5) * L
      if (i) ctx.lineTo(x, v * h)
      else ctx.moveTo(x, v * h)
    })
    ctx.closePath()
  }
  ctx.fill()
  ctx.restore()
}
