// A small stand-in for the browser's DOM, enough for React to mount the demo and for tests to click,
// type and pick. It is not a browser: no layout, no CSS, no network. It exists so the click-through
// test can press every button in the demo and catch anything that throws.
/* eslint-disable @typescript-eslint/no-explicit-any */

type Listener = { fn: any; capture: boolean };

export class MiniEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented = false;
  timeStamp = Date.now();
  isTrusted = true;
  target: any = null;
  currentTarget: any = null;
  eventPhase = 0;
  key?: string;
  _stop = false;
  constructor(type: string, init: { bubbles?: boolean; cancelable?: boolean; key?: string } = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? true;
    this.cancelable = init.cancelable ?? true;
    if (init.key) this.key = init.key;
  }
  preventDefault() {
    if (this.cancelable) this.defaultPrevented = true;
  }
  stopPropagation() {
    this._stop = true;
  }
  stopImmediatePropagation() {
    this._stop = true;
  }
  getModifierState() {
    return false;
  }
  composedPath() {
    const out: any[] = [];
    for (let n = this.target; n; n = n.parentNode ?? (n.nodeType === 9 ? win : null)) out.push(n);
    return out;
  }
}

export class MiniNode {
  childNodes: MiniNode[] = [];
  parentNode: MiniNode | null = null;
  nodeType = 1;
  nodeName = '';
  ownerDocument: any;
  _listeners = new Map<string, Listener[]>();
  [k: string]: any;
  constructor(doc: any) {
    this.ownerDocument = doc;
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }
  get nextSibling(): MiniNode | null {
    const p = this.parentNode;
    if (!p) return null;
    return p.childNodes[p.childNodes.indexOf(this) + 1] ?? null;
  }
  get previousSibling(): MiniNode | null {
    const p = this.parentNode;
    if (!p) return null;
    return p.childNodes[p.childNodes.indexOf(this) - 1] ?? null;
  }
  get parentElement(): MiniNode | null {
    return this.parentNode && this.parentNode.nodeType === 1 ? this.parentNode : null;
  }
  get isConnected() {
    for (let n: any = this; n; n = n.parentNode) if (n.nodeType === 9) return true;
    return false;
  }
  appendChild(c: MiniNode) {
    if (c.nodeType === 11) {
      for (const x of [...c.childNodes]) this.appendChild(x);
      return c;
    }
    c.parentNode?.removeChild(c);
    c.parentNode = this;
    this.childNodes.push(c);
    return c;
  }
  insertBefore(c: MiniNode, ref: MiniNode | null) {
    if (!ref) return this.appendChild(c);
    c.parentNode?.removeChild(c);
    const i = this.childNodes.indexOf(ref);
    c.parentNode = this;
    this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, c);
    return c;
  }
  removeChild(c: MiniNode) {
    const i = this.childNodes.indexOf(c);
    if (i >= 0) this.childNodes.splice(i, 1);
    c.parentNode = null;
    return c;
  }
  remove() {
    this.parentNode?.removeChild(this);
  }
  contains(n: any) {
    for (let x = n; x; x = x.parentNode) if (x === this) return true;
    return false;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join('');
  }
  set textContent(v: string) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    if (v !== '' && v != null) this.appendChild(this.ownerDocument.createTextNode(String(v)));
  }
  addEventListener(type: string, fn: any, opts?: any) {
    const capture = typeof opts === 'boolean' ? opts : !!opts?.capture;
    const list = this._listeners.get(type) ?? [];
    list.push({ fn, capture });
    this._listeners.set(type, list);
  }
  removeEventListener(type: string, fn: any, opts?: any) {
    const capture = typeof opts === 'boolean' ? opts : !!opts?.capture;
    const list = this._listeners.get(type);
    if (list) this._listeners.set(type, list.filter((l) => !(l.fn === fn && l.capture === capture)));
  }
  _fire(ev: MiniEvent, capture: boolean) {
    for (const l of [...(this._listeners.get(ev.type) ?? [])]) {
      if (l.capture !== capture) continue;
      ev.currentTarget = this;
      if (typeof l.fn === 'function') l.fn.call(this, ev);
      else l.fn.handleEvent(ev);
    }
  }
  dispatchEvent(ev: MiniEvent) {
    ev.target = this;
    const path = ev.composedPath();
    ev.eventPhase = 1;
    for (let i = path.length - 1; i >= 0 && !ev._stop; i--) path[i]._fire(ev, true);
    ev.eventPhase = 3;
    for (let i = 0; i < path.length && !ev._stop; i++) {
      path[i]._fire(ev, false);
      if (!ev.bubbles) break;
    }
    return !ev.defaultPrevented;
  }
}

class MiniText extends MiniNode {
  data: string;
  constructor(doc: any, data: string) {
    super(doc);
    this.nodeType = 3;
    this.nodeName = '#text';
    this.data = data;
  }
  get nodeValue() {
    return this.data;
  }
  set nodeValue(v: string) {
    this.data = v;
  }
  get textContent() {
    return this.data;
  }
  set textContent(v: string) {
    this.data = v;
  }
}

class MiniComment extends MiniText {
  constructor(doc: any, data: string) {
    super(doc, data);
    this.nodeType = 8;
    this.nodeName = '#comment';
  }
  get textContent() {
    return '';
  }
  set textContent(_v: string) {}
}

function makeStyle() {
  const st: any = {};
  st.setProperty = (k: string, v: string) => (st[k] = v);
  st.removeProperty = (k: string) => delete st[k];
  st.getPropertyValue = (k: string) => st[k] ?? '';
  return st;
}

export class MiniElement extends MiniNode {
  tagName: string;
  localName: string;
  namespaceURI: string;
  attrs = new Map<string, string>();
  style = makeStyle();
  scrollTop = 0;
  scrollLeft = 0;
  constructor(doc: any, tag: string, ns = 'http://www.w3.org/1999/xhtml') {
    super(doc);
    this.nodeType = 1;
    this.localName = ns.endsWith('xhtml') ? tag.toLowerCase() : tag;
    this.tagName = ns.endsWith('xhtml') ? tag.toUpperCase() : tag;
    this.nodeName = this.tagName;
    this.namespaceURI = ns;
    const t = this.localName;
    if (t === 'input') {
      this.value = '';
      this.type = 'text';
      this.checked = false;
      this.defaultValue = '';
      this.defaultChecked = false;
    }
    if (t === 'textarea') {
      this.value = '';
      this.defaultValue = '';
    }
    if (t === 'option') {
      this.selected = false;
      this.defaultSelected = false;
    }
    if (t === 'button') this.type = 'submit';
    if (t === 'input' || t === 'button' || t === 'select' || t === 'textarea') this.disabled = false;
  }
  setAttribute(n: string, v: any) {
    this.attrs.set(n, String(v));
    if (n === 'type' && (this.localName === 'button' || this.localName === 'input')) this.type = String(v);
    if (n === 'disabled') this.disabled = true;
  }
  setAttributeNS(_ns: string, n: string, v: any) {
    this.setAttribute(n, v);
  }
  getAttribute(n: string) {
    return this.attrs.has(n) ? this.attrs.get(n)! : null;
  }
  hasAttribute(n: string) {
    return this.attrs.has(n);
  }
  removeAttribute(n: string) {
    this.attrs.delete(n);
    if (n === 'disabled') this.disabled = false;
  }
  removeAttributeNS(_ns: string, n: string) {
    this.removeAttribute(n);
  }
  get attributes() {
    return [...this.attrs].map(([name, value]) => ({ name, value }));
  }
  get className() {
    return this.getAttribute('class') ?? '';
  }
  set className(v: string) {
    this.setAttribute('class', v);
  }
  get id() {
    return this.getAttribute('id') ?? '';
  }
  get classList() {
    const get = () => this.className.split(/\s+/).filter(Boolean);
    return {
      contains: (c: string) => get().includes(c),
      add: (...c: string[]) => (this.className = [...new Set([...get(), ...c])].join(' ')),
      remove: (...c: string[]) => (this.className = get().filter((x) => !c.includes(x)).join(' ')),
      toggle: (c: string) => (get().includes(c) ? (this.className = get().filter((x) => x !== c).join(' ')) : (this.className = [...get(), c].join(' '))),
    };
  }
  get children() {
    return this.childNodes.filter((c) => c.nodeType === 1);
  }
  set innerHTML(v: string) {
    this.textContent = v.replace(/<[^>]+>/g, '');
  }
  get innerHTML() {
    return this.textContent;
  }
  // select support
  get options(): any[] {
    const out: any[] = [];
    const walk = (n: MiniNode) => {
      for (const c of n.childNodes) {
        if (c.localName === 'option') out.push(c);
        else walk(c);
      }
    };
    walk(this);
    return out;
  }
  get selectedIndex() {
    return this.options.findIndex((o) => o.selected);
  }
  focus() {
    this.ownerDocument.activeElement = this;
  }
  blur() {
    if (this.ownerDocument.activeElement === this) this.ownerDocument.activeElement = this.ownerDocument.body;
  }
  click() {
    this.dispatchEvent(new MiniEvent('click'));
  }
  getBoundingClientRect() {
    return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
  }
  scrollIntoView() {}
  setPointerCapture() {}
  releasePointerCapture() {}
  querySelectorAll(sel: string): MiniElement[] {
    const m = sel.match(/^\[([\w-]+)\]$/);
    const out: MiniElement[] = [];
    const walk = (n: MiniNode) => {
      for (const c of n.childNodes) {
        if (c.nodeType !== 1) continue;
        if (m ? c.hasAttribute(m[1]) : c.localName === sel) out.push(c as MiniElement);
        walk(c);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel: string) {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

// value / selected need accessors on select and option, so define them as getters on the instance class.
Object.defineProperty(MiniElement.prototype, 'value', {
  configurable: true,
  get(this: any) {
    if (this.localName === 'select') {
      const o = this.options.find((x: any) => x.selected) ?? this.options[0];
      return o ? o.value : '';
    }
    if (this.localName === 'option') return this.attrs.has('value') ? this.attrs.get('value') : this.textContent;
    return this._value ?? '';
  },
  set(this: any, v: any) {
    if (this.localName === 'select') {
      for (const o of this.options) o.selected = o.value === String(v);
      return;
    }
    if (this.localName === 'option') {
      this.attrs.set('value', String(v));
      return;
    }
    this._value = String(v);
  },
});

class MiniDocument extends MiniNode {
  documentElement: MiniElement;
  head: MiniElement;
  body: MiniElement;
  activeElement: any;
  title = '';
  defaultView: any;
  /** React checks "oninput" in document to decide whether onChange listens to input events. */
  oninput = null;
  onchange = null;
  constructor() {
    super(null);
    this.ownerDocument = this;
    this.nodeType = 9;
    this.nodeName = '#document';
    this.documentElement = new MiniElement(this, 'html');
    this.head = new MiniElement(this, 'head');
    this.body = new MiniElement(this, 'body');
    this.appendChild(this.documentElement);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
    this.activeElement = this.body;
  }
  createElement(tag: string) {
    return new MiniElement(this, tag);
  }
  createElementNS(ns: string, tag: string) {
    return new MiniElement(this, tag, ns);
  }
  createTextNode(t: string) {
    return new MiniText(this, t);
  }
  createComment(t: string) {
    return new MiniComment(this, t);
  }
  createDocumentFragment() {
    const f = new MiniElement(this, '#fragment');
    f.nodeType = 11;
    return f;
  }
  getElementById(id: string) {
    const walk = (n: MiniNode): any => {
      for (const c of n.childNodes) {
        if (c.nodeType === 1 && c.getAttribute('id') === id) return c;
        const r = walk(c);
        if (r) return r;
      }
      return null;
    };
    return walk(this);
  }
  querySelectorAll(sel: string) {
    return this.documentElement.querySelectorAll(sel);
  }
  querySelector(sel: string) {
    return this.documentElement.querySelector(sel);
  }
  getSelection() {
    return null;
  }
}

const win: any = globalThis;

/** Put the stand-in DOM on the global object. Call before react-dom/client is imported. */
export function installMiniDom() {
  const doc = new MiniDocument();
  const store = new Map<string, string>();
  win.window = win;
  win.document = doc;
  doc.defaultView = win;
  win.HTMLIFrameElement = class {};
  win.HTMLElement = MiniElement;
  win.Element = MiniElement;
  win.Node = MiniNode;
  win.Event = MiniEvent;
  win.innerHeight = 800;
  win.innerWidth = 1280;
  win.scrollTo = () => {};
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  win.requestAnimationFrame = (f: any) => setTimeout(() => f(Date.now()), 0);
  win.cancelAnimationFrame = (id: any) => clearTimeout(id);
  win.localStorage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => store.set(k, String(v)),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };
  win.IS_REACT_ACT_ENVIRONMENT = true;
  win._listeners = new Map();
  win.addEventListener = MiniNode.prototype.addEventListener;
  win.removeEventListener = MiniNode.prototype.removeEventListener;
  win._fire = MiniNode.prototype._fire;
  return doc;
}
