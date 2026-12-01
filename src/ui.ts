// Enkla DOM-paneler för menyer som behöver knappar och textfält (nätspel).
// Text från nätet sätts alltid som textContent, aldrig som HTML.

const root = document.getElementById('ui')!;

type Child = Node | string | null | false | undefined;
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { class?: string } = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { class: cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  for (const c of children) if (c) el.append(c);
  // Låt inte tryck i menyer gå vidare till spelets egna lyssnare
  el.addEventListener('pointerdown', e => e.stopPropagation());
  return el;
}

export function button(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  return h('button', { class: cls, textContent: label, onclick: (e: MouseEvent) => { e.stopPropagation(); onClick(); } });
}

export function show(...content: Child[]) {
  root.replaceChildren(...content.filter((c): c is Node | string => !!c));
  root.hidden = false;
}

export function panel(...content: Child[]) { show(h('div', { class: 'panel' }, ...content)); }

export function hide() { root.hidden = true; root.replaceChildren(); }

export function isOpen() { return !root.hidden; }

/** Fokuserat textfält ska inte styra fightern. */
export function typing(): boolean {
  const a = document.activeElement;
  return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA');
}
