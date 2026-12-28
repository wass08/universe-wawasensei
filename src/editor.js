// The side screens: real code from this project next to a chat with an assistant.
const CODE = `import * as THREE from 'three/webgpu'
import { Fn, vec3, texture3D } from 'three/tsl'
import { U } from './uniforms.js'

// one frame = one instant of the universe
export function universe(noise, steps) {
  const node = Fn(() => {
    const rd = rayDir().toVar()
    const ro = U.camPos
    const col = vec3(0).toVar()
    Loop(steps, ({ i }) => {
      const p = ro.add(rd.mul(t))
      const gas = texture3D(noise, p.mul(1.28))
      const thread = exp(gas.r.sub(0.5).pow(2))
      col.addAssign(ember.mul(thread).mul(T))
      T.mulAssign(exp(thread.mul(-0.11)))
      t.addAssign(dt)
    })
    return vec4(col, 1)
  })()
  return mesh(fullscreen(), additive(node), 3)
}

export const expansion = u => {
  if (u <= 0) return 0
  return 34 * (1 - Math.exp(-1.6 * u)) ** 2.2
}

// the galaxy condenses from the filaments
export function galaxy(map, noise) {
  const arms = 2, pitch = 0.3
  const dust = lanes(map, arms, pitch)
  const stars = heroStars(260_000, map)
  return [dust, stars, bulge(noise)]
}`.split('\n');
const CHAT = [[1, 'can we go closer? all the way to one planet'], [0, 'Yes. I kept a single camera move and hid the change of scale behind the star. Earth now fills the frame at 9 s.'], [1, 'now add people'], [0, 'Added New York at night, with lit windows. Someone is still awake.'], [1, 'who is in there?'], [0, 'Someone making a universe.']];
const INK = [[/^\/\/.*/, '#5d6685'], [/^'[^']*'/, '#a8cc8c'], [/^(import|export|from|const|function|return|if|as)\b/, '#b48ee0'], [/^[\d._]+/, '#e0a070'], [/^[A-Za-z_]\w*(?=\()/, '#7fa8ee'], [/^[A-Za-z_]\w*/, '#c3c9dd'], [/^\s+/, '#000'], [/^./, '#7d86a6']];

export function drawEditor(g, w, h, font) {
  g.fillStyle = '#10121a'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#161923'; g.fillRect(0, 0, w, 40); g.fillStyle = '#0c0e15'; g.fillRect(0, 40, 48, h);
  g.fillStyle = '#141721'; g.fillRect(800, 40, w - 800, h);
  g.textBaseline = 'top'; g.font = `500 16px ${font}`;
  g.fillStyle = '#9aa2c0'; g.fillText('universe.js', 72, 12); g.fillStyle = '#5d6685'; g.fillText('timeline.js', 214, 12);
  g.font = `500 21px ${font}`;
  CODE.slice(4, 32).forEach((line, i) => {
    const y = 56 + i * 26.4;
    g.fillStyle = '#3d435a'; g.fillText(String(i + 5).padStart(2), 62, y);
    let x = 104, rest = line;
    while (rest) {
      const [re, color] = INK.find(([re]) => re.test(rest)), token = re.exec(rest)[0];
      g.fillStyle = color; g.fillText(token, x, y); x += g.measureText(token).width; rest = rest.slice(token.length);
    }
  });
  g.font = `500 16px ${font}`;
  let y = 64;
  for (const [mine, text] of CHAT) {
    const width = mine ? 330 : 400, x = mine ? w - 24 - width : 824, lines = [''];
    for (const word of text.split(' ')) (g.measureText(`${lines.at(-1)} ${word}`).width > width - 32 ? lines.push(word) : lines.push(`${lines.pop()} ${word}`.trim()));
    g.fillStyle = mine ? '#3f3d9c' : '#1c202d'; g.beginPath(); g.roundRect(x, y, width, lines.length * 23 + 24, 12); g.fill();
    g.fillStyle = mine ? '#e4e3ff' : '#aab1c9'; lines.forEach((l, i) => g.fillText(l, x + 16, y + 14 + i * 23));
    y += lines.length * 23 + 42;
  }
}
