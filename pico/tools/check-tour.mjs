// 先安装调试包，在仓库根运行 node pico/tools/check-tour.mjs 新的输出目录 [最短秒数]
import { execFileSync, spawn } from 'node:child_process'
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import { createInterface } from 'node:readline'
import { performance } from 'node:perf_hooks'

const dir = process.argv[2]
const duration = Number(process.argv[3] || 0)
if (!dir || !Number.isFinite(duration)) throw Error('请指定输出目录和有效秒数')
mkdirSync(dir)
const serial = process.env.ANDROID_SERIAL || 'emulator-5554'
if (!/^emulator-\d+$/.test(serial)) throw Error('仅限模拟器')
const pkg = 'com.huozhan.kumade'
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], { timeout: 15000, maxBuffer: 16000000 })
const shell = (...args) => adb('shell', ...args).toString().trim()
const cmd = (key, arg) => shell('am', 'broadcast', '-a', pkg+'.DEBUG', '--es', 'cmd', key, ...(arg ? ['--es','arg',arg] : []))
const pid = () => shell('pidof', pkg)
shell('am','start','-S','-n',pkg+'/.platform.LaunchActivity')
await sleep(4000)
const initial = pid()
if (!initial) throw Error('启动失败')
const log = spawn('adb', ['-s', serial, 'logcat', '--pid='+initial, '-v','threadtime','-s','Kumade:I','AndroidRuntime:E'])
const lines = []
const start = performance.now()
const elapsed = () => Math.round((performance.now()-start)/1000)
const report = message => {
  const entry = elapsed()+'s '+message
  console.log(entry)
  appendFileSync(dir+'/结果.txt', entry+'\n')
}
createInterface({input:log.stdout}).on('line', line => {
  lines.push(line)
  appendFileSync(dir+'/应用.log', line+'\n')
})
const gestures = {伸手:'reach',摊开手掌:'palm-up',沿路径描:'trace',轻触玻璃:'press-glass',拍手:'clap'}
const shot = name => writeFileSync(dir+'/'+name+'.png',adb('exec-out','screencap','-p'))
let cursor = 0
async function tour(mode, first, short = true) {
  cursor = lines.length
  cmd(mode)
  const stations = [], waits = []
  let last = elapsed()
  while (elapsed()-last < 90) {
    await sleep(400)
    if (pid() !== initial) throw Error('进程变化')
    while (cursor < lines.length) {
      const line = lines[cursor++]
      if (/等待超时|FATAL EXCEPTION|载入失败|搭建场景失败|（静音）|音效解码失败|播放失败|场景更新失败|猫动画 .*(:|：)0 个片段|猫动画 .*初始化失败/.test(line)) throw Error(line)
      const cast = line.match(/角色入场：(\w+) 白猫向导=(true|false)/)
      if (cast && (cast[2] === 'true') !== ['edo','home'].includes(cast[1])) throw Error('向导出现在错误站点 '+line)
      if (first && line.includes('ny-01 narrator')) { await sleep(900); shot('ny-overview') }
      const station = line.match(/进站 (\d+)：/)
      if (station) { stations.push(station[1]); last = elapsed() }
      if (line.includes('展线结束')) {
        if (stations.join('') !== (short ? '12' : '12345') || waits.join(',') !==
          (short ? 'noir-reach,min-palm' : 'edo-11,seoul-11,seoul-14,ny-05,ny-12,ny-13,lon-06,lon-07,lon-12,home-03,home-07')) {
          throw Error('漏站或输入点不符 '+stations+' '+waits)
        }
        if (first) { await sleep(600); shot(short ? 'gallery-end' : 'night-end') }
        report(mode+' 完成 '+waits.join(','))
        return
      }
      const match = line.match(/等待：([^（]+)（([^）]+)）/)
      if (!match) continue
      const [, label, beat] = match
      waits.push(beat)
      last = elapsed()
      await sleep(1250)
      if (first) { report(beat+' '+label); shot(beat+'-wait') }
      if (label === '拍手') cmd('tejime')
      else if (gestures[label]) cmd('gesture', gestures[label])
      else cmd('hang',label)
      if (first) { await sleep(1600); shot(beat+'-done') }
    }
  }
  throw Error('剧情超过 90 秒无进度 '+lines.slice(-4))
}
try {
  report('进程 '+initial)
  await tour('gallery', true)
  await tour('switch', true, false)
  for (const clip of ['noir/settle', 'noir/trust', 'min/settle', 'min/tickle', 'ukiyo-white/look-back',
    'ukiyo-white/rub-hand', 'ukiyo-white/clap-paws', 'joseon-tabby/climb-step',
    'quilt-red/peel-off', 'quilt-red/draw-heart', 'bastet-bronze/awaken']) {
    if (!lines.some(line => line.includes('动作 cat.' + clip))) throw Error('缺少骨骼动作 ' + clip)
  }
  report('六只猫的关键片段均已启动')
  await tour('switch', false)
  while (performance.now()-start < duration*1000) await tour('restart',false)
  cmd('leave')
  await sleep(2000)
  if (pid() !== initial) throw Error('退出时进程改变')
  if (!lines.slice(cursor).some(line => line.includes('Stage 关闭'))) throw Error('退出没有关闭舞台')
  shot('return')
  report('走查通过，进程 '+initial)
} finally {
  log.kill()
}
