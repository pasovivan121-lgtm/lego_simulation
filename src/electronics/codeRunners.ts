/**
 * Lightweight in-browser sketch runners for the DIY Electronics sandbox.
 *
 * - `compileArduino` transpiles the Arduino C++ subset (`setup()` / `loop()`,
 *   pinMode/digitalWrite/analogWrite/analogRead/digitalRead/Servo/Serial/delay/
 *   pulseIn/map/constrain) into an async function that talks to the hardware bridge.
 * - `compileMicroPython` transpiles the MicroPython subset (`machine.Pin`,
 *   `machine.PWM`, `machine.ADC`, `machine.I2C`, `time.sleep_ms`) the same way.
 *
 * Neither runner ever stores or exports geometry: sketches are plain text, the
 * simulation state lives in the bridge object.
 */

export interface CompileResult {
  js: string;
  warnings: string[];
}

const TYPE_WORDS =
  /\b(?:unsigned\s+long|unsigned\s+int|unsigned|const|volatile|int|long|float|double|byte|char|bool|boolean|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t|void)\b\s*/g;

export function compileArduino(src: string): CompileResult {
  const warnings: string[] = [];
  let s = src.replace(/\r\n/g, '\n');

  // Strip comments and preprocessor includes (keeps the runtime self-contained).
  s = s.replace(/\/\*[\s\S]*?\*\//g, ' ');
  s = s.replace(/\/\/[^\n]*/g, ' ');

  const consts: string[] = [];
  s = s.replace(/^[ \t]*#define[ \t]+([A-Za-z_]\w*)[ \t]*([^\n]*)$/gm, (_m, name: string, value: string) => {
    consts.push(`const ${name} = ${value.trim() || '1'};`);
    return '';
  });
  s = s.replace(/^[ \t]*#include[^\n]*$/gm, '');

  // User functions (async so `delay()` can yield without freezing the UI).
  const userFns = new Set<string>();
  s = s.replace(
    /\b(?:void|int|long|float|double|bool|boolean|byte|char|String|unsigned\s+long)\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*\{/g,
    (_m, name: string, params: string) => {
      userFns.add(name);
      const clean = params.replace(TYPE_WORDS, '').replace(/\s+/g, ' ').trim();
      return `async function ${name}(${clean}) {`;
    }
  );

  // Servo / stepper instances.
  s = s.replace(/\bServo\s+([A-Za-z_]\w*)\s*;/g, 'const $1 = __servo();');

  // Local declarations -> let.
  s = s.replace(
    /\b(?:unsigned\s+long|unsigned\s+int|const\s+)?(?:int|long|float|double|byte|char|bool|boolean|String|uint8_t|uint16_t|uint32_t|int8_t|int16_t|int32_t|size_t)\s+([A-Za-z_]\w*)\s*(?=[=;,)\[])/g,
    'let $1 '
  );

  // Serial monitor.
  s = s.replace(/\bSerial\s*\.\s*begin\s*\(/g, '__serialBegin(');
  s = s.replace(/\bSerial\s*\.\s*println\s*\(/g, '__serialPrintln(');
  s = s.replace(/\bSerial\s*\.\s*print\s*\(/g, '__serialPrint(');
  s = s.replace(/\bSerial\s*\.\s*available\s*\(\s*\)/g, '__serialAvailable()');
  s = s.replace(/\bSerial\s*\.\s*read\s*\(\s*\)/g, '__serialRead()');

  // Blocking helpers become awaited yields.
  s = s.replace(/\bdelayMicroseconds\s*\(/g, 'await __delayMicros(');
  s = s.replace(/\bdelay\s*\(/g, 'await __delay(');
  s = s.replace(/\bpulseIn\s*\(/g, 'await __pulseIn(');
  s = s.replace(/(?<!\.)\bmap\s*\(/g, '__map(');
  s = s.replace(/(?<!\.)\bconstrain\s*\(/g, '__constrain(');

  for (const name of userFns) {
    if (name === 'setup' || name === 'loop') continue;
    const re = new RegExp(`(?<!function\\s)(?<![\\w$.])${name}\\s*\\(`, 'g');
    s = s.replace(re, `await ${name}(`);
  }

  const hasSetup = userFns.has('setup');
  const hasLoop = userFns.has('loop');
  if (!hasLoop) warnings.push('No loop() found — the sketch runs once.');
  if (!hasSetup) warnings.push('No setup() found — starting straight into loop().');

  const driver = [
    hasSetup ? 'await setup();' : '',
    hasLoop
      ? 'while (true) { if (__aborted()) return; await loop(); await __idle(); }'
      : 'if (__aborted()) return;',
  ]
    .filter(Boolean)
    .join('\n');

  return { js: `${consts.join('\n')}\n${s}\n${driver}`, warnings };
}

function pyExpr(expr: string): string {
  let out = expr;
  out = out.replace(/\bPin\.(OUT|IN|PULL_UP|PULL_DOWN|OPEN_DRAIN)\b/g, '"$1"');
  out = out.replace(/\bmachine\./g, '');
  out = out.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null');
  out = out.replace(/\band\b/g, '&&').replace(/\bor\b/g, '||');
  out = out.replace(/(?<![=!<>])not\s+/g, '!');
  // MicroPython constructors -> bridge handles
  out = out.replace(/\bPin\s*\(/g, '__pin(');
  out = out.replace(/\bPWM\s*\(/g, '__pwm(');
  out = out.replace(/\bADC\s*\(/g, '__adc(');
  out = out.replace(/\bI2C\s*\(/g, '__i2c(');
  out = out.replace(/\bprint\s*\(/g, '__print(');
  out = out.replace(/\btime\s*\.\s*sleep_ms\s*\(/g, 'await __sleepMs(');
  out = out.replace(/\btime\s*\.\s*sleep_us\s*\(/g, 'await __sleepUs(');
  out = out.replace(/\btime\s*\.\s*sleep\s*\(/g, 'await __sleepSec(');
  out = out.replace(/\btime\s*\.\s*ticks_ms\s*\(\s*\)/g, '__millis()');
  out = out.replace(/\bglobal\s+/g, '');
  return out;
}

/**
 * Indentation-aware MicroPython subset -> JavaScript. Supports `def`, `if`,
 * `elif`, `else`, `while`, `for i in range(...)`, assignments and the
 * `machine` / `time` calls above. Anything else is reported as a warning.
 */
export function compileMicroPython(src: string): CompileResult {
  const warnings: string[] = [];
  const rawLines = src.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];
  const frames: number[] = [];
  const assigned = new Set<string>();
  const defs = new Set<string>();

  const indentOf = (line: string): number => {
    let n = 0;
    for (const ch of line) {
      if (ch === ' ') n += 1;
      else if (ch === '\t') n += 4;
      else break;
    }
    return n;
  };

  for (const raw of rawLines) {
    const stripped = raw.replace(/#.*$/, '');
    if (!stripped.trim()) continue;
    const text = stripped.trim();
    const indent = indentOf(raw);

    if (/^(from\s+\w+\s+import|import\s+)/.test(text)) continue;
    if (/^(try\s*:|except\b|finally\s*:|with\s+|class\s+|@)/.test(text)) {
      warnings.push(`Unsupported MicroPython statement skipped: ${text}`);
      continue;
    }

    while (frames.length > 0 && indent <= frames[frames.length - 1]) {
      frames.pop();
      out.push('}');
    }

    const openBlock = (header: string) => {
      out.push(`${header} {`);
      frames.push(indent);
    };

    let m: RegExpExecArray | null;
    if ((m = /^def\s+([A-Za-z_]\w*)\s*\((.*)\)\s*:$/.exec(text))) {
      defs.add(m[1]);
      openBlock(`async function ${m[1]}(${pyExpr(m[2])})`);
      continue;
    }
    if ((m = /^if\s+(.+)\s*:$/.exec(text))) {
      openBlock(`if (${pyExpr(m[1])})`);
      continue;
    }
    if ((m = /^elif\s+(.+)\s*:$/.exec(text))) {
      openBlock(`else if (${pyExpr(m[1])})`);
      continue;
    }
    if (/^else\s*:$/.test(text)) {
      openBlock('else');
      continue;
    }
    if ((m = /^while\s+(.+)\s*:$/.exec(text))) {
      openBlock(`while (${pyExpr(m[1])})`);
      // Every loop yields to the Stop button so a firmware-style `while True:`
      // can never freeze the tab.
      out.push('if (__aborted()) return;');
      continue;
    }
    if ((m = /^for\s+([A-Za-z_]\w*)\s+in\s+range\s*\(([^)]*)\)\s*:$/.exec(text))) {
      const args = m[2].split(',').map((a) => pyExpr(a.trim()));
      const start = args.length > 1 ? args[0] : '0';
      const end = args.length > 1 ? args[1] : args[0];
      const step = args[2] ?? '1';
      openBlock(`for (let ${m[1]} = ${start}; ${m[1]} < ${end}; ${m[1]} += ${step})`);
      out.push('if (__aborted()) return;');
      continue;
    }

    // Plain statement / assignment.
    const assignMatch = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(text);
    if (assignMatch) assigned.add(assignMatch[1]);
    out.push(`${pyExpr(text)};`);
  }

  while (frames.length > 0) {
    frames.pop();
    out.push('}');
  }

  for (const name of defs) {
    const re = new RegExp(`(?<!function\\s)(?<![\\w$.])${name}\\s*\\(`, 'g');
    for (let i = 0; i < out.length; i++) {
      if (out[i].startsWith(`async function ${name}`)) continue;
      out[i] = out[i].replace(re, `await ${name}(`);
    }
  }

  const declarations = Array.from(assigned)
    .filter((name) => !defs.has(name))
    .map((name) => `${name}`);
  const header = declarations.length > 0 ? `let ${declarations.join(', ')};` : '';

  return { js: `${header}\n${out.join('\n')}\nif (__aborted()) return;`, warnings };
}

/**
 * Runs a compiled sketch against the hardware bridge. The bridge object is
 * exposed through `with` so generated code can call `digitalWrite()` etc.
 */
export async function executeSketch(js: string, bridge: Record<string, unknown>): Promise<void> {
  const factory = new Function(
    '__hw',
    `with (__hw) { return (async () => {\n${js}\n})(); }`
  ) as (hw: Record<string, unknown>) => Promise<void>;
  await factory(bridge);
}
