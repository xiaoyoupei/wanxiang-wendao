const requiredMajor = 20
const currentVersion = process.versions.node
const currentMajor = Number(currentVersion.split('.')[0])

if (!Number.isFinite(currentMajor) || currentMajor < requiredMajor) {
  console.error([
    '',
    `当前 Node.js 为 v${currentVersion}，万象问道需要 Node.js ${requiredMajor} 或更高版本。`,
    '本机请先执行：nvm use 22.22.2',
    '然后确认：node --version',
    '',
  ].join('\n'))
  process.exit(1)
}
