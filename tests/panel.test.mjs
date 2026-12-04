// Node tests for the panel's redraw rules. Run with: node --test tests/*.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SOURCE = readFileSync(
  new URL("../custom_components/move_device/frontend/move-device-panel.js", import.meta.url),
  "utf8",
);

function load() {
  const defined = {};
  const timers = [];
  const context = {
    console,
    CSS: { escape: (s) => s },
    setTimeout: (fn) => {
      timers.push(fn);
      return timers.length;
    },
    clearTimeout: (id) => {
      if (id) timers[id - 1] = null;
    },
    HTMLElement: class {
      attachShadow() {
        const listeners = {};
        this.shadowRoot = {
          activeElement: null,
          innerHTML: "",
          listeners,
          addEventListener: (type, fn) => {
            listeners[type] = fn;
          },
          querySelector: () => null,
          querySelectorAll: () => [],
        };
        return this.shadowRoot;
      }
    },
    customElements: {
      get: (name) => defined[name],
      define: (name, cls) => {
        defined[name] = cls;
      },
    },
  };
  vm.createContext(context);
  vm.runInContext(SOURCE, context);
  const run = () => {
    const pending = timers.splice(0).filter(Boolean);
    pending.forEach((fn) => fn());
  };
  return { Panel: defined["move-device-panel"], run };
}

function hass(areas, devices) {
  return { areas, devices, states: {}, user: { is_admin: true } };
}

test("redraws when areas or devices change, not on state changes", () => {
  const { Panel } = load();
  const panel = new Panel();
  let draws = 0;
  panel._render = () => {
    draws += 1;
  };
  const areas = {};
  const devices = {};
  panel.hass = hass(areas, devices);
  assert.equal(draws, 1);
  panel.hass = { ...hass(areas, devices), states: { "light.a": {} } };
  assert.equal(draws, 1);
  panel.hass = hass({ office: { area_id: "office", name: "Office" } }, devices);
  assert.equal(draws, 2);
  panel.hass = hass(areas, { d1: {} });
  assert.equal(draws, 3);
});

test("waits for the person to leave a text box before redrawing", () => {
  const { Panel, run } = load();
  const panel = new Panel();
  let draws = 0;
  panel._render = () => {
    draws += 1;
  };
  panel.hass = hass({}, {});
  panel.shadowRoot.activeElement = { tagName: "INPUT", type: "text" };
  panel.hass = hass({ a: {} }, {});
  assert.equal(draws, 1);
  panel.shadowRoot.activeElement = null;
  panel.shadowRoot.listeners.focusout();
  run();
  assert.equal(draws, 2);
});

test("search redraws once typing pauses", () => {
  const { Panel, run } = load();
  const panel = new Panel();
  let draws = 0;
  panel._render = () => {
    draws += 1;
  };
  panel.hass = hass({}, {});
  panel._searchFor("k");
  panel._searchFor("ki");
  panel._searchFor("kit");
  assert.equal(draws, 1);
  run();
  assert.equal(draws, 2);
  assert.equal(panel._search, "kit");
});
