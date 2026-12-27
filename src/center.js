// Streaming stereo centre estimate. A sine analysis/synthesis window with
// 50% overlap reconstructs unity gain. Delay is one frame, independent of track length.
const N = 1024,
  H = N / 2
const windowing = Float32Array.from({ length: N }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / N))
const cos = Float32Array.from({ length: H }, (_, i) => Math.cos((2 * Math.PI * i) / N))
const sin = Float32Array.from({ length: H }, (_, i) => Math.sin((2 * Math.PI * i) / N))
const reversed = Uint16Array.from({ length: N }, (_, i) => {
  let r = 0
  for (let n = N; n > 1; n >>= 1, i >>= 1) r = (r << 1) | (i & 1)
  return r
})

function fft(re, im, inverse) {
  for (let i = 0; i < N; i++) {
    const j = reversed[i]
    if (i >= j) continue
    const a = re[i],
      b = im[i]
    re[i] = re[j]
    im[i] = im[j]
    re[j] = a
    im[j] = b
  }
  for (let size = 2; size <= N; size *= 2) {
    const half = size / 2,
      step = N / size
    for (let start = 0; start < N; start += size) {
      for (let k = 0; k < half; k++) {
        const i = start + k,
          j = i + half
        const c = cos[k * step],
          s = inverse ? sin[k * step] : -sin[k * step]
        const a = re[j] * c - im[j] * s,
          b = re[j] * s + im[j] * c
        re[j] = re[i] - a
        im[j] = im[i] - b
        re[i] += a
        im[i] += b
      }
    }
  }
}

export class CenterReducer {
  constructor(rate) {
    this.left = new Float32Array(N)
    this.right = new Float32Array(N)
    this.re = new Float32Array(N)
    this.im = new Float32Array(N)
    this.overlap = new Float32Array(N)
    this.band = Float32Array.from({ length: H }, (_, i) => {
      const hz = (i * rate) / N
      return Math.max(0, Math.min(1, (hz - 90) / 95, (8800 - hz) / 2600))
    })
    this.index = 0
  }
  frame() {
    const { left, right, re, im, overlap, band } = this
    // Pack the real mid and side signals into one complex transform.
    for (let i = 0; i < N; i++) {
      const w = windowing[i] * 0.5
      re[i] = (left[i] + right[i]) * w
      im[i] = (left[i] - right[i]) * w
    }
    fft(re, im, false)
    re[0] = im[0] = re[H] = im[H] = 0
    for (let k = 1; k < H; k++) {
      const j = N - k
      const x = (re[k] + re[j]) * 0.5,
        y = (im[k] - im[j]) * 0.5
      const u = (im[k] + im[j]) * 0.5,
        v = (re[j] - re[k]) * 0.5
      const mid = x * x + y * y,
        side = u * u + v * v
      // Spare panned sources, bass and upper treble. No voice classification.
      const mask = band[k] * Math.max(0, (mid - side) / (mid + 3 * side + 1e-12))
      re[j] = re[k] = x * mask
      im[k] = y * mask
      im[j] = -im[k]
    }
    fft(re, im, true)
    for (let i = 0; i < H; i++) {
      overlap[i] = overlap[i + H] + (re[i] * windowing[i]) / N
      overlap[i + H] = (re[i + H] * windowing[i + H]) / N
    }
  }
  process(l, r, outL, outR, amount) {
    for (let i = 0; i < l.length; i++) {
      const p = this.index,
        q = p + H
      const remove = this.overlap[p] * amount
      outL[i] = this.left[p] - remove
      outR[i] = this.right[p] - remove
      this.left[p] = this.left[q]
      this.right[p] = this.right[q]
      this.left[q] = l[i]
      this.right[q] = r[i]
      if (++this.index === H) {
        this.index = 0
        this.frame()
      }
    }
  }
}
