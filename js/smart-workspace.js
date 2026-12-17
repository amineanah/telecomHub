"use strict";

const el = (id) => document.getElementById(id);

// Hash links let visitors bookmark a tool and use Back without losing form values.
function displayTool(focusHeading = false) {
  const sections = [...document.querySelectorAll(".section")];
  const section = sections.find((s) => s.id === location.hash.slice(1)) || el("home");
  sections.forEach((s) => s.classList.toggle("active", s === section));
  document.querySelectorAll(".nav a").forEach((a) => {
    const selected = a.dataset.id === section.id;
    a.classList.toggle("active", selected);
    if (selected) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  el("mobileTool").value = section.id;
  if (section.id === "home") renderTasks();
  const heading = section.querySelector("h1");
  document.title =
    (section.id === "home" ? "" : heading.textContent + " | ") + "Smart Workspace | Telecom Digital Hub";
  if (focusHeading) heading.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", () => displayTool(true));
window.addEventListener("pageshow", () => displayTool());
el("mobileTool").addEventListener("change", (e) => {
  location.hash = e.target.value;
});
// Set the body class before the shared theme controller reads it.
el("themeToggle").addEventListener("click", () => document.body.classList.toggle("dark-mode"), {
  capture: true,
});
function load(k, d) {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
}
function save(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}
let tasks = load("tdh-workspace-tasks", []);
if (!Array.isArray(tasks)) tasks = [];
tasks = tasks.filter((t) => t && typeof t.text === "string");
function renderTasks() {
  el("taskCount").textContent = tasks.filter((t) => !t.done).length;
  el("doneCount").textContent = tasks.filter((t) => t.done).length;
  let list = el("taskList");
  list.replaceChildren();
  if (!tasks.length) {
    let p = document.createElement("div");
    p.className = "empty";
    p.textContent = "No tasks yet. Add your first task above.";
    list.append(p);
  }
  tasks.forEach((t, i) => {
    let row = document.createElement("div");
    row.className = "task" + (t.done ? " done" : "");
    let ck = document.createElement("input");
    ck.type = "checkbox";
    ck.checked = t.done;
    ck.setAttribute("aria-label", "Complete task " + t.text);
    ck.onchange = () => {
      t.done = ck.checked;
      persist();
    };
    let s = document.createElement("span");
    s.textContent = t.text + (t.project ? " · " + t.project : "");
    let b = document.createElement("button");
    b.className = "btn mini";
    b.textContent = "Delete";
    b.setAttribute("aria-label", "Delete task " + t.text);
    b.onclick = () => {
      tasks.splice(i, 1);
      persist();
    };
    row.append(ck, s, b);
    list.append(row);
  });
}
function persist() {
  if (!save("tdh-workspace-tasks", tasks))
    el("saveState").textContent = "Storage unavailable. Changes last until you close or reload this page.";
  renderTasks();
}
function addTask() {
  let text = el("taskText").value.trim();
  if (!text) {
    el("taskText").focus();
    return;
  }
  tasks.push({ text, project: el("projectText").value.trim(), done: false });
  el("taskText").value = "";
  persist();
}
el("notes").value = load("tdh-workspace-notes", "");
el("notes").oninput = () => {
  el("saveState").textContent = save("tdh-workspace-notes", el("notes").value)
    ? "Saved locally."
    : "Storage unavailable. Notes last until you close or reload this page.";
};
renderTasks();
function download(blob, name) {
  let u = URL.createObjectURL(blob),
    a = document.createElement("a");
  a.href = u;
  a.download = name;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1500);
}

// Spreadsheet comparison
function parseCSV(s) {
  let rows = [],
    row = [],
    v = "",
    q = false;
  for (let i = 0; i < s.length; i++) {
    let c = s[i];
    if (c === '"') {
      if (q && s[i + 1] === '"') {
        v += '"';
        i++;
      } else q = !q;
    } else if (!q && c === ",") {
      row.push(v);
      v = "";
    } else if (!q && (c === "\n" || c === "\r")) {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(v);
      rows.push(row);
      row = [];
      v = "";
    } else v += c;
  }
  if (v || row.length) {
    row.push(v);
    rows.push(row);
  }
  return rows;
}
async function rowsFor(f) {
  if (!f) throw Error("Select both files.");
  if (/\.csv$/i.test(f.name)) return parseCSV((await f.text()).replace(/^\uFEFF/, ""));
  if (!window.XLSX) throw Error("Excel support did not load. Reload this page or use CSV.");
  let w = XLSX.read(await f.arrayBuffer(), { type: "array" });
  return XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, raw: false, defval: "" });
}
function keys(rows, key) {
  if (!rows.length) throw Error("Empty file.");
  let h = rows[0].map((x) => String(x).trim()),
    idx = key.trim() ? h.findIndex((x) => x.toLowerCase() === key.trim().toLowerCase()) : 0;
  if (idx < 0) throw Error("Column not found: " + key + " | Available: " + h.join(", "));
  let m = new Map();
  for (let r of rows.slice(1)) {
    let v = String(r[idx] ?? "").trim();
    if (v) m.set(v, (m.get(v) || 0) + 1);
  }
  return m;
}
let comparison = [];
async function compareFiles() {
  if (el("compareButton").disabled) return;
  el("compareButton").disabled = true;
  el("compareStatus").textContent = "Comparing files…";
  comparison = [];
  el("compareResults").replaceChildren();
  try {
    let [a, b] = await Promise.all([rowsFor(el("fileA").files[0]), rowsFor(el("fileB").files[0])]);
    let A = keys(a, el("keyA").value),
      B = keys(b, el("keyB").value);
    let onlyA = 0,
      onlyB = 0,
      dups = 0;
    for (let k of new Set([...A.keys(), ...B.keys()])) {
      let x = A.get(k) || 0,
        y = B.get(k) || 0;
      if (!y) onlyA++;
      if (!x) onlyB++;
      if (x > 1 || y > 1) dups++;
      if (!x || !y || x > 1 || y > 1)
        comparison.push([
          k,
          x,
          y,
          [!y ? "Only A" : "", !x ? "Only B" : "", x > 1 ? "Duplicate A" : "", y > 1 ? "Duplicate B" : ""]
            .filter(Boolean)
            .join(" / "),
        ]);
    }
    el("compareStatus").textContent =
      `Unique A: ${A.size} | Unique B: ${B.size}\nOnly A: ${onlyA} | Only B: ${onlyB} | Duplicate keys: ${dups}\nExact, case-sensitive ID matching after trimming spaces.`;
    let t = document.createElement("table");
    for (let r of [["Identifier", "Count A", "Count B", "Status"], ...comparison.slice(0, 500)]) {
      let tr = t.insertRow();
      r.forEach((v) => {
        let c = tr.insertCell();
        c.textContent = v;
      });
    }
    el("compareResults").append(t);
    if (comparison.length > 500)
      el("compareStatus").textContent += "\nPreview limited to 500; export includes all.";
  } catch (e) {
    el("compareStatus").textContent = e.message;
  } finally {
    el("compareButton").disabled = false;
  }
}
function exportCompare() {
  if (!comparison.length) {
    if (!el("compareStatus").textContent.includes("No differences to export."))
      el("compareStatus").textContent += "\nNo differences to export.";
    return;
  }
  let safe = (x) => {
    x = String(x);
    if (/^[=+\-@\t\r]/.test(x)) x = "'" + x;
    return '"' + x.replace(/"/g, '""') + '"';
  };
  download(
    new Blob(
      [
        [["Identifier", "Count A", "Count B", "Status"], ...comparison]
          .map((r) => r.map(safe).join(","))
          .join("\r\n"),
      ],
      { type: "text/csv;charset=utf-8" },
    ),
    "comparison.csv",
  );
}

// PDF editing
async function processPDF() {
  let status = el("pdfStatus");
  if (el("pdfButton").disabled) return;
  el("pdfButton").disabled = true;
  status.textContent = "Processing…";
  try {
    if (!window.PDFLib) throw Error("PDF support did not load. Reload this page in Chrome or Edge.");
    let fs = [...el("pdfFiles").files];
    if (!fs.length) throw Error("Select at least one PDF.");
    let { PDFDocument, StandardFonts, rgb, degrees } = PDFLib,
      op = el("pdfOp").value,
      out = await PDFDocument.create();
    if (op === "merge") {
      for (let f of fs) {
        let p = await PDFDocument.load(await f.arrayBuffer());
        for (let page of await out.copyPages(p, p.getPageIndices())) out.addPage(page);
      }
    } else {
      let p = await PDFDocument.load(await fs[0].arrayBuffer());
      if (op === "extract") {
        let ids = [];
        for (let part of el("pages").value.split(",")) {
          let m = part.trim().match(/^(\d+)(?:-(\d+))?$/);
          if (!m) throw Error("Use page numbers like 1,3-5.");
          let a = +m[1],
            b = +(m[2] || m[1]);
          if (a < 1 || b < a || b > p.getPageCount()) throw Error("Invalid page range.");
          for (let i = a; i <= b; i++) ids.push(i - 1);
        }
        for (let page of await out.copyPages(p, [...new Set(ids)])) out.addPage(page);
      } else {
        out = p;
        let font = await out.embedFont(StandardFonts.HelveticaBold);
        let text = el("watermark").value.trim();
        if (!text) throw Error("Enter watermark text.");
        for (let page of out.getPages()) {
          let { width, height } = page.getSize();
          let size = Math.min(44, width / (Math.max(1, text.length) * 0.65));
          page.drawText(text, {
            x: width * 0.14,
            y: height * 0.36,
            size,
            font,
            color: rgb(0.35, 0.35, 0.35),
            opacity: 0.3,
            rotate: degrees(30),
          });
        }
      }
    }
    let bytes = await out.save();
    download(new Blob([bytes], { type: "application/pdf" }), "tdh-" + op + ".pdf");
    status.textContent = "PDF generated: " + out.getPageCount() + " page(s).";
  } catch (e) {
    status.textContent = "Error: " + e.message;
  } finally {
    el("pdfButton").disabled = false;
  }
}

// Field calculations
const rad = (x) => (x * Math.PI) / 180,
  deg = (x) => (x * 180) / Math.PI;
function geo() {
  let ids = ["latA", "lonA", "latB", "lonB"],
    v = ids.map((i) => (el(i).value === "" ? NaN : Number(el(i).value)));
  if (
    v.some((x) => !Number.isFinite(x)) ||
    Math.abs(v[0]) > 90 ||
    Math.abs(v[2]) > 90 ||
    Math.abs(v[1]) > 180 ||
    Math.abs(v[3]) > 180
  ) {
    el("geoResult").textContent = "Enter valid latitude and longitude values.";
    return;
  }
  let [a, b, c, d] = v.map(rad),
    h = Math.sin((c - a) / 2) ** 2 + Math.cos(a) * Math.cos(c) * Math.sin((d - b) / 2) ** 2;
  let km = 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h)))),
    bearing =
      (deg(
        Math.atan2(
          Math.sin(d - b) * Math.cos(c),
          Math.cos(a) * Math.sin(c) - Math.sin(a) * Math.cos(c) * Math.cos(d - b),
        ),
      ) +
        360) %
      360;
  el("geoResult").textContent =
    `Distance: ${km.toFixed(3)} km (${(km * 1000).toFixed(0)} m)\nInitial bearing A → B: ${km < 1e-8 ? "undefined (same point)" : bearing.toFixed(2) + "° from true north"}\nEstimated surface distance on a spherical Earth.`;
}
function sampleGeo() {
  ["latA", "lonA", "latB", "lonB"].forEach((x, i) => (el(x).value = [33.5731, -7.5898, 34.0209, -6.8416][i]));
  geo();
}
function convert() {
  let n = el("decimal").value === "" ? NaN : Number(el("decimal").value),
    lat = el("coordType").value === "lat";
  if (!Number.isFinite(n) || Math.abs(n) > (lat ? 90 : 180)) {
    el("dmsResult").textContent = "Invalid coordinate.";
    return;
  }
  let total = Math.round(Math.abs(n) * 360000) / 100,
    d = Math.floor(total / 3600),
    m = Math.floor((total - d * 3600) / 60),
    s = total - d * 3600 - m * 60;
  el("dmsResult").textContent =
    `${d}° ${m}′ ${s.toFixed(2)}″ ${lat ? (n < 0 ? "S" : "N") : n < 0 ? "W" : "E"}`;
}
// Printable reports
el("reportDate").value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 10);
function buildReport() {
  let v = (i) => el(i).value.trim() || "—";
  el("reportPreview").textContent =
    `${v("reportType").toUpperCase()}\n\nProject / site: ${v("reportProject")}\nPrepared by: ${v("reportAuthor")}\nDate: ${v("reportDate")}\n\n01  SUMMARY\n${v("reportSummary")}\n\n02  FINDINGS / COMPLETED ACTIVITIES\n${v("reportFindings")}\n\n03  NEXT ACTIONS\n${v("reportActions")}`;
}

el("pdfOp").addEventListener("change", () => {
  el("extractOptions").hidden = el("pdfOp").value !== "extract";
  el("watermarkOptions").hidden = el("pdfOp").value !== "watermark";
});
for (const id of ["taskText", "projectText"])
  el(id).addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) addTask();
  });
for (const id of ["fileA", "fileB", "keyA", "keyB"])
  el(id).addEventListener("input", () => {
    comparison = [];
    el("compareResults").replaceChildren();
    el("compareStatus").textContent = "Choose your columns or leave them blank, then compare the files.";
  });
displayTool();
