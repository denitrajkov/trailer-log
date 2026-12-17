import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import ts from "typescript";

// Run the real TS modules in memory with a private browser store. No browser profile or generated files.
const requireModule = createRequire(import.meta.url);
const records = new Map();
let failKey;
const storage = {
  getItem: k => records.get(k) ?? null,
  setItem(k, v) {
    if (failKey && k.endsWith(":" + failKey)) throw Error("quota");
    records.set(k, v);
  },
  removeItem: k => records.delete(k),
};
const cache = new Map();
const notices = [];
const browser = { dispatchEvent: event => notices.push(event.detail) };
const params = new URLSearchParams();
const media = { videos: new Map(), frames: new Map() };
const mocks = {
  idb: { openDB: async () => ({
    getKey: async (store, key) => media[store].has(key) ? key : undefined,
    add: async (store, value, key) => {
      if (media[store].has(key)) throw Error("duplicate");
      media[store].set(key, value);
    },
  }) },
  "next/navigation": { useRouter: () => ({}), useSearchParams: () => params },
  "@/lib/geo": { getPosition: async () => null },
  "@/lib/pdf": {},
  "@/lib/media/spin": { createSpinView: async () => 24 },
};
function load(name, base = process.cwd()) {
  if (name in mocks) return mocks[name];
  if (!name.startsWith(".") && !name.startsWith("@/")) return requireModule(name);
  const path = resolve(name.startsWith("@/") ? process.cwd() : base, name.replace(/^@\//, ""));
  const file = existsSync(path + ".ts") ? path + ".ts" : path + ".tsx";
  if (cache.has(file)) return cache.get(file);
  const exports = {};
  cache.set(file, exports);
  const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
    fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  });
  const run = new Function("exports", "require", "window", "localStorage", outputText);
  run(exports, id => load(id, dirname(file)), browser, storage);
  return exports;
}

const { data, write, commitMovement } = load("./lib/data/storage");
const { findOpenStartInspection } = load("./lib/compare");
const { returnProblem } = load("./lib/data/rentals");

const checkout = { company_id: "co-yopo", id: "HO-1", type: "Check-out", trailerId: "tr-1", driverId: "d-1", state: "Open", date: "2026-01-01T12:00:00Z" };
beforeEach(() => {
  records.clear();
  notices.length = 0;
  failKey = undefined;
  write("trailers", data.trailers().map(t => ({ ...t, inspectionExpiry: "2099-01-01", registrationExpiry: "2099-01-01" })));
});

test("closed, absent and ambiguous checkouts cannot be returned", () => {
  const closed = { ...checkout, state: "Closed" };
  for (const list of [[], [closed], [checkout, { ...checkout, id: "HO-2" }]]) {
    assert.equal(findOpenStartInspection(list, "tr-1"), undefined);
    assert.ok(returnProblem(findOpenStartInspection(list, "tr-1"), checkout.date));
  }
  assert.equal(findOpenStartInspection([closed, checkout], "tr-1"), checkout);
  assert.ok(returnProblem({ ...checkout, linkedId: "HO-3" }, checkout.date));
});
test("invalid and earlier dates fail, same-time and later returns pass", () => {
  for (const when of ["", "invalid", "2026-01-01T11:59Z"]) assert.ok(returnProblem(checkout, when));
  for (const when of [checkout.date, "2026-01-01T13:00Z"]) assert.equal(returnProblem(checkout, when), "");
});
test("different drivers cannot take the same trailer or one driver two trailers", () => {
  for (const diff of [{ driverId: "d-3" }, { trailerId: "tr-3" }]) {
    assert.equal(write("handoffs", [checkout, { ...checkout, id: "HO-2", ...diff }]), false);
    assert.equal(records.size, 1);
  }
  assert.equal(write("handoffs", [checkout, { ...checkout, id: "HO-2", state: "Closed" }]), true);
});
test("aborted validation discards staged changes and preserves existing records", () => {
  write("handoffs", [checkout]);
  const before = new Map(records);
  assert.throws(() => commitMovement(() => {
    write("audit", []);
    write("handoffs", [checkout, { ...checkout, driverId: "d-3" }]);
  }), /two open/);
  assert.deepEqual(records, before);
});

// Minimal hook host for the wizard. Exercise its JSX handlers without camera, geolocation or a DOM.
let slots, cursor, dirty;
mocks.react = {
  useCallback: fn => fn, useEffect() {},
  useRef: value => mocks.react.useState(() => ({ current: value }))[0],
  useState(initial) {
    const i = cursor++;
    const state = slots;
    if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
    return [state[i], value => {
      state[i] = typeof value === "function" ? value(state[i]) : value;
      dirty = true;
    }];
  },
};
const { HandoffWizard } = load("./components/handoff-wizard");
const fields = load("./components/field");
fields.jumpToInvalid = () => {};
function wizard(mode = "Check-out", id = "tr-1") {
  params.set("trailer", id);
  params.set("driver", "d-1");
  const parent = [], inner = [];
  let key, nodes;
  function render() {
    for (let pass = 0; pass < 8; pass++) {
      dirty = false;
      slots = parent;
      cursor = 0;
      const outer = HandoffWizard({ mode });
      const child = outer.type(outer.props);
      if (key !== child.key) { inner.length = 0; key = child.key; }
      slots = inner;
      cursor = 0;
      const root = child.type(child.props);
      nodes = [];
      function visit(x) {
        if (Array.isArray(x)) return x.forEach(visit);
        if (!x?.props) return;
        nodes.push(x);
        visit(x.props.children);
      }
      visit(root);
      if (!dirty) return;
    }
    assert.fail("unstable wizard render");
  }
  function find(fn) {
    render();
    const node = nodes.find(fn);
    assert.ok(node, String(fn) + " missing");
    return node.props;
  }
  const button = text => find(n => n.type === "button" && [n.props.children].flat().includes(text));
  const field = label => find(n => n.props.label === label).children.props;
  const checklist = () => find(n => n.props.onChecklist);
  const click = text => button(text).onClick();
  const change = (input, value) => input.onChange({ target: { value, checked: value } });
  function inspect(afterReadings) {
    if (mode === "Check-out") change(field("Driver truck #"), "205");
    else change(field("Return date & time"), "2030-01-01T10:00");
    click("Next");
    find(n => n.props["data-testid"] === "all-same-as-last").onClick();
    afterReadings?.();
    click("Next");
    const c = checklist();
    c.onChecklist(Object.fromEntries(c.items.map(i => [i.label, { ok: true, note: "" }])));
    c.onPhotos(c.requiredAngles.map(angle => ({ angle, src: "proof" })));
  }
  function sign() {
    change(find(n => n.props.type === "checkbox"), true);
    click("Next");
    for (const label of ["Driver signature", "Staff signature"]) find(n => n.props.label === label).onChange("signed");
  }
  return { find, button, click, change, field, checklist, inspect, sign };
}

test("normal round trip closes only the matching rental and clears assignment", async () => {
  const out = wizard();
  out.inspect();
  out.sign();
  const save = out.button("Save Check-out").onClick;
  await Promise.all([save(), save()]);
  const start = data.openRental("d-1").handoff;
  assert.equal(data.handoffs().filter(h => h.trailerId === "tr-1" && h.state === "Open").length, 1);
  const back = wizard("Check-in");
  back.inspect();
  back.sign();
  await back.click("Save Check-in");
  const end = data.handoffs().find(h => h.linkedId === start.id);
  assert.equal(end.type, "Check-in");
  assert.equal(data.handoffs().find(h => h.id === start.id).linkedId, end.id);
  assert.equal(data.drivers()[0].currentTrailerId, undefined);
  assert.equal(data.trailers()[0].status, "In Yard");
});

test("earlier and absent returns stay on details without changing history", () => {
  for (const missing of [false, true]) {
    if (missing) write("handoffs", data.handoffs().filter(h => h.state !== "Open"));
    const back = wizard("Check-in", "tr-2");
    if (!missing) back.change(back.field("Return date & time"), "2020-01-01T10:00");
    const before = new Map(records);
    back.click("Next");
    assert.match(back.find(n => n.props["data-testid"] === "form-error").children, /before|single/);
    assert.deepEqual(records, before);
  }
});

test("a stale return cannot close a newer rental", async () => {
  const w = wizard("Check-in", "tr-2");
  w.inspect();
  w.sign();
  write("handoffs", data.handoffs().map(h => h.state === "Open" ? { ...h, id: "HO-9999" } : h));
  const before = new Map(records);
  await w.click("Save Check-in");
  assert.deepEqual(records, before);
  assert.equal(notices.at(-1).tone, "error");
});

test("changing trailers remounts the entire draft, cancellation keeps the original", () => {
  const w = wizard();
  w.inspect();
  w.find(n => n.props.rule).onChange({ blob: {}, meta: {} });
  w.sign();
  for (let i = 0; i < 4; i++) w.click("Back");
  const select = () => w.find(n => n.key === "tr-3" && n.type === "button").onClick();
  const dialog = () => w.find(n => n.props.title === "Change trailer?" && n.props.open);
  select();
  dialog().onCancel();
  w.click("Next");
  assert.equal(w.field("Driver truck #").value, "205");
  w.click("Back");
  select();
  dialog().onConfirm();
  assert.equal(w.field("Driver truck #").value, "");
  w.change(w.field("Driver truck #"), "307");
  w.click("Next");
  assert.equal(w.find(n => n.props["aria-label"]?.endsWith(" tread") && n.type === "input").value, "");
  w.find(n => n.props["data-testid"] === "all-same-as-last").onClick();
  w.click("Next");
  assert.deepEqual(w.checklist().photos, []);
  assert.deepEqual(w.checklist().checklist, {});
  assert.equal(w.find(n => n.props.rule).draft, null);
  assert.equal(w.find(n => n.props.type === "checkbox").checked, false);
});

for (const edit of ["rate", "photo", "video", "checklist", "driver", "reading"]) {
  test(edit + " change invalidates acknowledgment and both signatures", () => {
    const w = wizard();
    w.inspect();
    w.sign();
    w.click("Back");
    assert.equal(w.find(n => n.props.type === "checkbox").checked, true);
    const c = w.checklist();
    if (edit === "photo") c.onPhotos([...c.photos, { angle: "Extra", src: "proof2" }]);
    if (edit === "video") w.find(n => n.props.rule).onChange({ blob: {}, meta: {} });
    if (edit === "checklist") c.onChecklist({ ...c.checklist, Doors: { ok: false, severity: "Minor", note: "Dent" } });
    if (["rate", "driver", "reading"].includes(edit)) {
      w.click("Back");
      if (edit === "reading") w.change(w.find(n => n.type === "input" && n.props["aria-label"]?.endsWith(" tread")), "10");
      else {
        w.click("Back");
        if (edit === "rate") w.change(w.field("Weekly rent ($)"), "250");
        else w.change(w.field("Driver name"), "d-3");
        w.click("Next");
      }
      w.click("Next");
    }
    const agree = w.find(n => n.props.type === "checkbox");
    assert.equal(agree.checked, false);
    w.change(agree, true);
    w.click("Next");
    for (const label of ["Driver signature", "Staff signature"]) assert.equal(w.find(n => n.props.label === label).value, "");
  });
}

for (const key of ["customers", "audit", "handoffs", "issues", "trailers", "drivers"]) {
  test("failure writing " + key + " rolls back all records, preserves draft and allows retry", async () => {
    write("trailers", data.trailers());
    write("handoffs", data.handoffs());
    const before = new Map(records);
    const w = wizard();
    w.change(w.field("Customer name (lessee)"), "__new");
    w.change(w.field("New customer name"), "New rental");
    w.inspect();
    const c = w.checklist();
    c.onChecklist({ ...c.checklist, Doors: { ok: false, severity: "Minor", note: "Dent" } });
    w.sign();
    failKey = key;
    await w.click("Save Check-out");
    assert.deepEqual(records, before);
    assert.equal(notices.at(-1).tone, "error");
    assert.equal(w.find(n => n.props.label === "Staff signature").value, "signed");
    failKey = undefined;
    await w.click("Save Check-out");
    const h = data.openRental("d-1").handoff;
    assert.equal(h.rental.customerName, "New rental");
    assert.equal(h.issueIds[0], data.issues()[0].id);
    assert.equal(data.customers().filter(c => c.name === "New rental").length, 1);
    assert.equal(data.trailers()[0].status, "Checked Out");
    assert.equal(data.drivers()[0].currentTrailerId, "tr-1");
  });
}

test("late invalid mechanical input is rechecked at final save", async () => {
  const w = wizard();
  let reading;
  w.inspect(() => { reading = w.find(n => n.type === "input" && n.props["aria-label"]?.endsWith(" tread")); });
  w.sign();
  const before = new Map(records);
  w.change(reading, "");
  await w.click("Save Check-out");
  assert.match(w.find(n => n.props["data-testid"] === "form-error").children, /every reading/);
  assert.deepEqual(records, before);
});

test("two employees with overlapping drafts cannot release the same unit", async () => {
  const a = wizard(), b = wizard();
  a.inspect();
  a.sign();
  b.change(b.field("Driver name"), "d-3");
  b.inspect();
  b.sign();
  await Promise.all([a.click("Save Check-out"), b.click("Save Check-out")]);
  assert.equal(data.handoffs().filter(h => h.trailerId === "tr-1" && h.state === "Open").length, 1);
  assert.equal(data.drivers().filter(d => d.currentTrailerId === "tr-1").length, 1);
  assert.equal(notices.filter(n => n.tone === "success").length, 1);
});

test("video failure keeps draft, rollback removes only newly staged media", async t => {
  const { videoStore } = load("./lib/data/videos");
  const remove = t.mock.method(videoStore, "remove", async () => {});
  const put = t.mock.method(videoStore, "put", async () => { throw Error("collision"); });
  const w = wizard();
  w.inspect();
  w.find(n => n.props.rule).onChange({ blob: {}, meta: {} });
  w.sign();
  const before = new Map(records);
  await w.click("Save Check-out");
  assert.equal(remove.mock.callCount(), 0);
  assert.deepEqual(records, before);
  put.mock.mockImplementation(async () => {});
  failKey = "drivers";
  await w.click("Save Check-out");
  assert.equal(remove.mock.callCount(), 1);
  assert.equal(remove.mock.calls[0].arguments[0], put.mock.calls[1].arguments[0]);
  assert.deepEqual(records, before);
});

test("blocked tire checkout preserves the major finding without releasing the trailer", () => {
  const w = wizard();
  w.change(w.field("Driver truck #"), "205");
  w.click("Next");
  w.change(w.find(n => n.type === "input" && n.props["aria-label"]?.endsWith(" tread")), "1");
  w.click("Next");
  assert.equal(data.trailers()[0].status, "Damaged");
  assert.equal(data.issues()[0].severity, "Major");
  assert.equal(data.openRental("d-1"), undefined);
});

test("stopped checkout preserves individual defects and photos without a rental", () => {
  const { reportBlockedCheckout } = load("./lib/issues");
  const previous = data.handoffs();
  const drivers = data.drivers();
  const findings = [
    { item: "Doors", note: "Latch broken", photos: ["latch"] },
    { item: "Lights", note: "Rear lights out", photos: ["rear"] },
  ];
  const report = () => commitMovement(() => reportBlockedCheckout("tr-1", findings, { id: "", name: "Test" }));
  const before = new Map(records);
  failKey = "trailers";
  assert.throws(report);
  assert.deepEqual(records, before);
  failKey = undefined;
  report();
  assert.equal(data.trailers()[0].status, "Damaged");
  assert.equal(data.issues().length, 2);
  assert.deepEqual(data.issues().map(i => i.photos), [["latch"], ["rear"]]);
  assert.equal(data.issues().every(i => !i.responsibility && i.status === "Open"), true);
  assert.deepEqual(data.handoffs(), previous);
  assert.deepEqual(data.drivers(), drivers);
  assert.throws(report);
  assert.equal(data.issues().length, 2);
});

test("video insertion never replaces older footage or orphaned frames", async () => {
  const { videoStore } = load("./lib/data/videos");
  await videoStore.put("HO-1", "old video");
  media.frames.set("HO-2", ["old frames"]);
  await assert.rejects(videoStore.put("HO-1", "new video"));
  await assert.rejects(videoStore.put("HO-2", "new video"));
  assert.equal(media.videos.get("HO-1"), "old video");
  assert.equal(media.videos.has("HO-2"), false);
  assert.deepEqual(media.frames.get("HO-2"), ["old frames"]);
});

