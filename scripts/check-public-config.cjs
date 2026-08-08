const { execFileSync } = require('node:child_process')
const { readFileSync } = require('node:fs')
const { extname, relative, resolve } = require('node:path')

const root = resolve(__dirname, '..')
const output = execFileSync(
  'git',
  ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { cwd: root, encoding: 'utf8' },
)

const textExtensions = new Set([
  '.cjs', '.css', '.example', '.html', '.js', '.json', '.md', '.mjs', '.ps1',
  '.sql', '.ts', '.tsx', '.txt', '.yaml', '.yml',
])
const textNames = new Set(['.gitignore', '.nvmrc', 'Dockerfile'])
const sensitiveEnvName = /(PASSWORD|PASSWD|SECRET|API_KEY|ACCESS_KEY|PRIVATE_KEY|TOKEN)$/
const placeholderValue = /^(?:replace|change|example|your)(?:[-_]|$)/i

const rules = [
  ['private IPv4 address', /\b(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2})\b/g],
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['OpenAI-style API key', /\bsk-[A-Za-z0-9_-]{20,}\b/g],
  ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
]

const issues = []
const paths = output.split('\0').filter(Boolean)
for (const path of paths) {
  const normalized = path.replace(/\\/g, '/')
  const baseName = normalized.slice(normalized.lastIndexOf('/') + 1)
  const isEnvFile = /(?:^|\/)\.env(?:\.|$)/.test(normalized)
  if (isEnvFile && !normalized.endsWith('.env.example') && baseName !== '.env.example') {
    issues.push(`${normalized}: local environment file would be published`)
    continue
  }
  if (!textExtensions.has(extname(baseName).toLowerCase()) && !textNames.has(baseName)) continue

  let content
  try {
    content = readFileSync(resolve(root, path), 'utf8')
  } catch {
    continue
  }

  const lines = content.split(/\r?\n/)
  for (const [label, pattern] of rules) {
    pattern.lastIndex = 0
    let match
    while ((match = pattern.exec(content))) {
      const line = content.slice(0, match.index).split(/\r?\n/).length
      issues.push(`${normalized}:${line}: ${label}`)
    }
  }

  if (normalized.endsWith('.env.example')) {
    lines.forEach((line, index) => {
      const match = line.match(/^\s*([A-Z][A-Z0-9_]*)=(.*)$/)
      if (!match || !sensitiveEnvName.test(match[1])) return
      const value = match[2].trim()
      if (value && !placeholderValue.test(value)) {
        issues.push(`${normalized}:${index + 1}: ${match[1]} must be empty or an obvious placeholder`)
      }
    })
  }
}

if (issues.length) {
  console.error('Public configuration check failed:')
  issues.forEach((issue) => console.error(`- ${issue}`))
  process.exit(1)
}

console.log(`Public configuration check passed (${paths.length} publishable files checked).`)
