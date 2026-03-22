const COLORS: Record<string, string> = {
  main: '\x1b[36m',       // cyan
  preload: '\x1b[33m',    // yellow
  'electron-vite': '\x1b[32m', // green
}

const LEVEL_COLORS = {
  warn: '\x1b[33m',  // yellow
  error: '\x1b[31m', // red
}

const RESET = '\x1b[0m'

export interface Logger {
  info(msg: string): void
  warn(msg: string): void
  error(msg: string): void
}

export function createLogger(scope: string): Logger {
  const color = COLORS[scope] ?? '\x1b[37m' // white fallback

  function format(level: 'info' | 'warn' | 'error', msg: string): string {
    const levelColor = level === 'info' ? '' : LEVEL_COLORS[level]
    const prefix = `${color}[${scope}]${RESET}`
    const body = levelColor ? `${levelColor}${msg}${RESET}` : msg
    return `${prefix} ${body}\n`
  }

  return {
    info(msg) {
      process.stdout.write(format('info', msg))
    },
    warn(msg) {
      process.stderr.write(format('warn', msg))
    },
    error(msg) {
      process.stderr.write(format('error', msg))
    },
  }
}

export function banner(url: string): void {
  const log = createLogger('electron-vite')
  log.info('Dev server ready')
  process.stdout.write(`  → URL: ${url}\n`)
  process.stdout.write(`  → Building main + preload...\n`)
}
