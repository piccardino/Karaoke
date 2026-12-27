import { readArrangement, render } from './instruments.js'
self.onmessage = ({ data }) => {
  const result = render(readArrangement(data))
  self.postMessage(result, [result.mix.buffer, result.guide.buffer])
}
