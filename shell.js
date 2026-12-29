// A small pretend shell with a real puzzle in it. Only a fingerprint of the answer is kept here.
const ANSWER = '8fb5ecd2e9b4942d0f74649a13a8a27ff54f4978156b7cba63db55c9a1cbd5d0';
const LOCKED = 'c3ludHtldnFyX2Zuc3Jfb2VybnhfZ3V2YXRmfQ==';
const rot13 = (s) => s.replace(/[a-z]/gi, (c) => String.fromCharCode((c <= 'Z' ? 90 : 122) >= (c = c.charCodeAt(0) + 13) ? c : c - 26));
const FILES = {
  'about.txt': 'Brijesharun Gurumurthy, software engineer, Chennai.\nSecond place at InCTF Nationals 2022, beginner category.',
  'notes.txt': 'The flag looks like flag{something}.\n1. It was packed with base64. Try: base64 -d flag.enc\n2. Then every letter was moved 13 places. Try: rot13 <text>\n3. Hand it in with: flag <what you found>',
  'flag.enc': LOCKED,
};
const HELP = 'ls                 list the files\ncat <file>         read a file\nbase64 -d <file>   unpack a file\nrot13 <text>       shift letters 13 places\nflag <answer>      hand in the flag\nclear              start clean';

export function createShell({ out, form, input, tries, root, onWin }) {
  const history = []; let back = 0, stage = 0;
  const say = (text, kind = '') => { const p = document.createElement('div'); p.className = kind; p.textContent = text; out.append(p); out.scrollTop = out.scrollHeight; };
  const hints = [['ls', 'cat notes.txt'], ['cat notes.txt', 'base64 -d flag.enc'], ['base64 -d flag.enc', 'help'], ['help', 'cat about.txt']];
  const offer = () => tries.replaceChildren(...hints[stage].map((t) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => run(t); return b; }));

  async function check(guess) {
    if (!guess) return say('Type it after the word flag, like: flag flag{answer}', 'bad');
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(guess));
    const hash = [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
    if (hash !== ANSWER) return say(guess.startsWith('synt{') ? 'So close. That one still needs rot13.' : 'Not that one. cat notes.txt has the steps.', 'bad');
    say('Correct, that\'s the flag. Email me if you liked it.', 'good'); root.classList.add('won'); onWin();
  }
  async function run(line) {
    say(`$ ${line}`, 'in'); history.push(line); back = history.length;
    const [cmd, ...args] = line.trim().split(/\s+/), file = args.at(-1);
    const missing = () => say(file ? `${file}: no such file. Try ls.` : 'Which file? Try ls.', 'bad');
    switch (cmd) {
      case '': break;
      case 'help': say(HELP); break;
      case 'ls': say(Object.keys(FILES).join('   ')); stage = Math.max(stage, 1); break;
      case 'cat': if (!FILES[file]) { missing(); break; } say(FILES[file]); if (file === 'notes.txt') stage = Math.max(stage, 2); break;
      case 'base64': if (file !== 'flag.enc') { missing(); break; } say(atob(FILES[file])); stage = 3; break;
      case 'rot13': say(args.length ? rot13(args.join(' ')) : 'Give it some text: rot13 uryyb', args.length ? '' : 'bad'); break;
      case 'flag': await check(args.join(' ')); break;
      case 'clear': out.replaceChildren(); break;
      case 'whoami': say('guest'); break;
      case 'sudo': say('guest is not allowed to use sudo.', 'bad'); break;
      case 'exit': say('Close the tab to leave.'); break;
      default: say(`${cmd}: not found. Try help.`, 'bad');
    }
    offer();
  }
  form.onsubmit = (e) => { e.preventDefault(); const v = input.value; input.value = ''; run(v); };
  input.onkeydown = (e) => { if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return; e.preventDefault(); back = Math.max(0, Math.min(history.length, back + (e.key === 'ArrowUp' ? -1 : 1))); input.value = history[back] ?? ''; };
  say('Type help to see the commands.'); offer();
}
