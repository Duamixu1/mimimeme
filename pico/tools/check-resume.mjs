// 已安装调试包。用法 node pico/tools/check-resume.mjs 新的输出目录
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, appendFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { setTimeout as sleep } from 'node:timers/promises'

const out = process.argv[2]
const serial = process.env.ANDROID_SERIAL || 'emulator-5554'
if (!out || !/^emulator-\d+$/.test(serial)) throw Error('仅限模拟器，请指定新的输出目录')
mkdirSync(out)
const pkg = 'com.huozhan.kumade'
const adb = (...args) => execFileSync('adb', ['-s', serial, ...args], { timeout: 15000, maxBuffer: 16000000 })
const shell = (...args) => adb('shell', ...args).toString().trim()
const cmd = (name, arg) => shell('am', 'broadcast', '-a', pkg+'.DEBUG', '--es', 'cmd', name, ...(arg ? ['--es','arg',arg] : []))
shell('am','start','-S','-n',pkg+'/.platform.LaunchActivity')
await sleep(4200)
const pid = shell('pidof',pkg)
if (!pid) throw Error('应用没有启动')
const processLog = spawn('adb', ['-s',serial,'logcat','--pid='+pid,'-v','threadtime','-s','Kumade:I','AndroidRuntime:E'])
const lines = []
createInterface({input:processLog.stdout}).on('line',line => {
  lines.push(line)
  appendFileSync(out+'/模拟器.log',line+'\n')
})
let cursor = 0
async function expect(pattern, limit=25) {
  for(let n=0;n<limit*5;n++) {
    while(cursor<lines.length) {
      const s=lines[cursor++]
      if(/FATAL EXCEPTION|等待超时|场景更新失败|搭建场景失败/.test(s)) throw Error(s)
      if(pattern.test(s)) { console.log(s); return }
    }
    await sleep(200)
  }
  throw Error('等待失败 '+pattern+' '+lines.slice(-3))
}
try {
  cmd('start')
  await expect(/摆放 edo/)
  cmd('jump','1')
  await expect(/摆放 seoul/)
  cmd('leave')
  await expect(/暂停展线：seoul/)
  await expect(/Stage 关闭/)
  await sleep(3200)
  writeFileSync(out+'/暂停.png',adb('exec-out','screencap','-p'))
  cmd('start')
  await expect(/从本站重新进入：seoul/)
  await expect(/摆放 seoul/)
  await expect(/等待：.*seoul-11/,100)
  await expect(/（提示）/)
  cmd('demo')
  await expect(/输入 seoul-11 来源=主动示范/)
  await expect(/seoul-11（主动示范）.*sparrow:land-palm/)
  await sleep(1400)
  writeFileSync(out+'/示范.png',adb('exec-out','screencap','-p'))
  cmd('leave')
  await expect(/Stage 关闭/)
  await sleep(1500)
  cmd('reload')
  await expect(/剧本已载入/)
  if (shell('pidof',pkg)!==pid) throw Error('进程变化')
  console.log('本站恢复和提示期间主动示范通过')
} finally {
  processLog.kill()
}
