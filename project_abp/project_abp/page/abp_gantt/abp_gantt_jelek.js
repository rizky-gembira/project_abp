// ── ABP Gantt Chart Page ─────────────────────────────────────────────────────
// v1.3 — Fix frozen header text color (inline styles on clone)
//       + stable frozen column sync

frappe.pages["abp-gantt"].on_page_load = function (wrapper) {
    var page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project Gantt",
        single_column: true,
    });

    abp_load_gantt_assets(function () {
        frappe.abp_gantt_page = new ABPGanttPage(page, wrapper);
    });
};

// ── Asset loader ──────────────────────────────────────────────────────────────
function abp_load_gantt_assets(callback) {
    if (window.Gantt) { callback(); return; }

    const CSS_URL = "https://cdn.jsdelivr.net/npm/frappe-gantt@0.6.1/dist/frappe-gantt.min.css";
    const JS_URL  = "https://cdn.jsdelivr.net/npm/frappe-gantt@0.6.1/dist/frappe-gantt.min.js";

    if (!document.querySelector(`link[href="${CSS_URL}"]`)) {
        const link  = document.createElement("link");
        link.rel    = "stylesheet";
        link.href   = CSS_URL;
        document.head.appendChild(link);
    }

    if (!document.querySelector(`script[src="${JS_URL}"]`)) {
        const script   = document.createElement("script");
        script.src     = JS_URL;
        script.onload  = callback;
        script.onerror = () => frappe.msgprint({
            title: __("Gantt Library Not Found"), indicator: "orange",
            message: __("Cannot load frappe-gantt from CDN. See README_ADDON.md for local hosting instructions."),
        });
        document.head.appendChild(script);
    } else {
        window.Gantt ? callback()
            : document.querySelector(`script[src="${JS_URL}"]`).addEventListener("load", callback);
    }
}

// ── ABPGanttPage ──────────────────────────────────────────────────────────────
class ABPGanttPage {
    constructor(page, wrapper) {
        this.page            = page;
        this.wrapper         = wrapper;
        this.$content        = $(wrapper).find(".page-content");
        this.gantt           = null;
        this.current_project = null;
        this.view_mode       = "Week";
        this._freeze_handler = null;
        this._last_tasks     = [];
        this._task_col_width = 210;

        // Must match values passed to new Gantt()
        this._OPT = { header_height: 50, bar_height: 28, padding: 14, column_width: 40 };
        // Derived
        this._HEADER_H = this._OPT.header_height + 10; // frappe-gantt adds 10 to rect height
        this._ROW_H    = this._OPT.bar_height + this._OPT.padding; // 42

        this.setup_toolbar();
        this.render_skeleton();
        this.load_first_project();
    }

    // ── Toolbar ───────────────────────────────────────────────────────────────
    setup_toolbar() {
        this.project_field = this.page.add_field({
            label: "Project", fieldtype: "Link", fieldname: "project",
            options: "ABP Project",
            change: () => {
                const val = this.project_field.get_value();
                if (val) this.load_gantt(val);
            },
        });

        ["Day", "Week", "Month"].forEach(mode => {
            this.page.add_button(__(mode), () => {
                this.view_mode = mode;
                if (this.gantt) {
                    this.gantt.change_view_mode(mode);
                    setTimeout(() => this._rebuild_freeze(), 200);
                }
            });
        });

        this.page.add_button(__("⟳ Refresh"), () => {
            if (this.current_project) this.load_gantt(this.current_project);
        });
    }

    // ── Skeleton ──────────────────────────────────────────────────────────────
    render_skeleton() {
        this.$content.html(`
            <div id="abp-gantt-wrapper" class="abp-gantt-wrapper">
                <div id="abp-gantt-legend" class="abp-gantt-legend"></div>
                <div id="abp-gantt-outer" class="abp-gantt-outer">
                    <!-- frozen left column -->
                    <div id="abp-gantt-frozen-col" class="abp-gantt-frozen-col"></div>
                    <!-- scroll area -->
                    <div id="abp-gantt-scroll" class="abp-gantt-scroll">
                        <!-- sticky header inside scroll -->
                        <div id="abp-gantt-frozen-hdr" class="abp-gantt-frozen-hdr"></div>
                        <!-- real SVG -->
                        <div id="abp-gantt-container">
                            <div class="text-center text-muted" style="padding:80px">
                                <div class="spinner-border text-primary"></div>
                                <p class="mt-3">Loading Gantt...</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `);
    }

    // ── Load first project ────────────────────────────────────────────────────
    load_first_project() {
        frappe.call({
            method: "frappe.client.get_list",
            args: { doctype: "ABP Project", filters: { status: ["not in", ["Cancelled"]] }, fields: ["name"], limit: 1 },
            callback: r => {
                if (r.message && r.message.length) {
                    this.project_field.set_value(r.message[0].name);
                    this.load_gantt(r.message[0].name);
                } else {
                    $("#abp-gantt-container").html(
                        `<div class="text-center text-muted" style="padding:80px">
                            <p>No projects found. <a href="#" onclick="frappe.set_route('Form','ABP Project','new-abp-project-1')">Create one</a></p>
                        </div>`);
                }
            },
        });
    }

    // ── Load data ─────────────────────────────────────────────────────────────
    load_gantt(project) {
        this.current_project = project;
        this.page.set_title(`${project} — Gantt`);
        this._teardown_freeze();
        $("#abp-gantt-frozen-hdr").empty();
        $("#abp-gantt-frozen-col").empty();
        $("#abp-gantt-container").html(`<div class="text-center text-muted" style="padding:60px"><div class="spinner-border text-primary"></div></div>`);

        frappe.call({
            method: "project_abp.project_abp.page.abp_gantt.abp_gantt.get_gantt_data",
            args: { project },
            callback: r => {
                if (!r.message || !r.message.length) {
                    $("#abp-gantt-container").html(
                        `<div class="text-center text-muted" style="padding:60px">
                            <p>No tasks with dates found.<br>Add <strong>Due Date</strong> to tasks to display them here.</p>
                        </div>`);
                    return;
                }
                this._last_tasks = r.message;
                this.render_gantt(r.message);
            },
        });
    }

    // ── Render ────────────────────────────────────────────────────────────────
    render_gantt(tasks) {
        const gantt_tasks = tasks.map(t => ({
            id: t.id, name: t.name,
            start: t.start, end: t.end,
            progress: t.progress,
            dependencies: t.dependencies || "",
            custom_class: `abp-bar-${(t.priority || "medium").toLowerCase()}`,
            _meta: t,
        }));

        $("#abp-gantt-container").html('<svg id="abp-gantt-svg" style="display:block;"></svg>');

        try {
            this.gantt = new Gantt("#abp-gantt-svg", gantt_tasks, {
                ...this._OPT,
                view_mode: this.view_mode,
                date_format: "YYYY-MM-DD",
                language: "en",
                on_click: task => frappe.set_route("Form", "ABP Task", task.id),
                on_date_change: (task, start, end) => {
                    frappe.db.set_value("ABP Task", task.id, {
                        due_date: frappe.datetime.obj_to_str(end).split(" ")[0]
                    }).then(() => frappe.show_alert({ message: `${task.id} updated`, indicator: "green" }));
                },
                on_progress_change: (task, progress) => {
                    const status = progress >= 100 ? "Done" : progress >= 70 ? "In Review" : progress >= 10 ? "In Progress" : "Open";
                    frappe.db.set_value("ABP Task", task.id, { status });
                },
                custom_popup_html: task => {
                    const m = task._meta || {};
                    return `<div class="abp-gantt-popup">
                        <h6>${frappe.utils.escape_html(task.name)}</h6>
                        <p style="font-size:12px;margin:0">
                            <b>Status:</b> ${m.status || "-"}<br>
                            <b>Priority:</b> ${m.priority || "-"}<br>
                            <b>Assigned:</b> ${m.assigned_to || "Unassigned"}<br>
                            <b>Progress:</b> ${task.progress}%
                        </p>
                        <p style="font-size:11px;color:#888;margin:4px 0">${task.start} → ${task.end}</p>
                        <a href="/app/abp-task/${task.id}" class="btn btn-xs btn-primary mt-1">Open Task</a>
                    </div>`;
                },
            });
        } catch (err) {
            console.error("Gantt render error:", err);
            $("#abp-gantt-container").html(`<div class="alert alert-danger">Failed to render Gantt: ${err.message}</div>`);
            return;
        }

        this.render_legend(tasks);
        setTimeout(() => this._rebuild_freeze(), 150);
    }

    // ══════════════════════════════════════════════════════════════════════════
    //  FROZEN HEADER FIX
    //
    //  Problem: cloneNode() copies SVG elements but NOT computed styles from
    //  external stylesheets. So <text class="upper-text"> loses its fill:#555
    //  and falls back to SVG default fill="black" → text appears black.
    //
    //  Fix: after cloning, walk every text element in the clone and apply
    //  fill/font styles directly as inline attributes, sourced from the
    //  getComputedStyle() of the live (styled) originals.
    // ══════════════════════════════════════════════════════════════════════════

    _rebuild_freeze() {
        const svg = document.getElementById("abp-gantt-svg");
        if (!svg) return;

        const svgW = parseFloat(svg.getAttribute("width") || svg.getBoundingClientRect().width || 1000);
        const H    = this._HEADER_H;
        const ROW  = this._ROW_H;
        const CW   = this._task_col_width;

        this._build_frozen_header(svg, svgW, H);
        this._build_frozen_col(this._last_tasks, H, ROW, CW);

        const scrollEl = document.getElementById("abp-gantt-scroll");
        if (scrollEl) scrollEl.style.marginLeft = CW + "px";

        this._teardown_freeze();
        if (!scrollEl) return;

        this._freeze_handler = () => {
            // Sync header viewBox with horizontal scroll
            const hdrSvg = document.getElementById("abp-frozen-hdr-svg");
            if (hdrSvg) hdrSvg.setAttribute("viewBox", `${scrollEl.scrollLeft} 0 ${svgW} ${H}`);

            // Sync frozen col with vertical scroll
            const col = document.getElementById("abp-gantt-frozen-col");
            if (col) col.style.transform = `translateY(${-scrollEl.scrollTop}px)`;
        };

        scrollEl.addEventListener("scroll", this._freeze_handler, { passive: true });
        scrollEl.dispatchEvent(new Event("scroll"));
    }

    // ── Build frozen header ───────────────────────────────────────────────────
    _build_frozen_header(liveSvg, svgW, headerH) {
        const dateLayer  = liveSvg.querySelector("g.date");
        const gridLayer  = liveSvg.querySelector("g.grid");
        const headerRect = gridLayer && gridLayer.querySelector(".grid-header");
        if (!dateLayer) return;

        const ns = "http://www.w3.org/2000/svg";

        // ── Clone & FIX text colours ─────────────────────────────────────────
        // getComputedStyle on each live text node, then apply inline to clone
        const liveTexts  = [...dateLayer.querySelectorAll("text")];
        const clonedDate = dateLayer.cloneNode(true);
        const cloneTexts = [...clonedDate.querySelectorAll("text")];

        cloneTexts.forEach((cloneEl, i) => {
            const liveEl = liveTexts[i];
            if (!liveEl) return;
            const cs = window.getComputedStyle(liveEl);

            // Explicitly inline every visual property that could be overridden
            cloneEl.setAttribute("fill",        cs.fill        || (cloneEl.classList.contains("upper-text") ? "#555555" : "#333333"));
            cloneEl.setAttribute("font-size",   cs.fontSize    || "12px");
            cloneEl.setAttribute("font-family", cs.fontFamily  || "sans-serif");
            cloneEl.setAttribute("font-weight", cs.fontWeight  || "normal");
            cloneEl.setAttribute("text-anchor", cs.textAnchor  || "middle");
            cloneEl.style.fill        = cs.fill        || "";
            cloneEl.style.fontSize    = cs.fontSize    || "";
            cloneEl.style.fontFamily  = cs.fontFamily  || "";
        });

        // ── Build overlay SVG ─────────────────────────────────────────────────
        const overlaySvg = document.createElementNS(ns, "svg");
        overlaySvg.id = "abp-frozen-hdr-svg";
        overlaySvg.setAttribute("width",   "100%");
        overlaySvg.setAttribute("height",  String(headerH));
        overlaySvg.setAttribute("viewBox", `0 0 ${svgW} ${headerH}`);
        overlaySvg.style.cssText = "display:block;pointer-events:none;";

        // White bg
        const bg = document.createElementNS(ns, "rect");
        bg.setAttribute("x", "0"); bg.setAttribute("y", "0");
        bg.setAttribute("width", String(svgW)); bg.setAttribute("height", String(headerH));
        bg.setAttribute("fill", "#ffffff");
        overlaySvg.appendChild(bg);

        // Grid-header styled rect (stroke etc)
        if (headerRect) {
            const cr = headerRect.cloneNode(true);
            cr.setAttribute("height", String(headerH));
            // Inline the background fill explicitly so it stays white
            cr.setAttribute("fill",   "#ffffff");
            cr.setAttribute("stroke", "#e0e0e0");
            cr.setAttribute("stroke-width", "1.4");
            overlaySvg.appendChild(cr);
        }

        // Date texts (with fixed colours)
        overlaySvg.appendChild(clonedDate);

        // Bottom border
        const border = document.createElementNS(ns, "line");
        border.setAttribute("x1", "0"); border.setAttribute("y1", String(headerH - 1));
        border.setAttribute("x2", String(svgW)); border.setAttribute("y2", String(headerH - 1));
        border.setAttribute("stroke", "#BFDBFE"); border.setAttribute("stroke-width", "2");
        overlaySvg.appendChild(border);

        // Inject into DOM
        const container = document.getElementById("abp-gantt-frozen-hdr");
        if (container) { container.innerHTML = ""; container.appendChild(overlaySvg); }

        // Hide originals in live SVG so they don't show through
        dateLayer.querySelectorAll("text").forEach(el => { el.style.visibility = "hidden"; });
        if (headerRect) { headerRect.style.visibility = "hidden"; }
    }

    // ── Build frozen left column ──────────────────────────────────────────────
    _build_frozen_col(tasks, headerH, rowH, colW) {
        const PRIORITY_COLOR = {
            Critical: "#dc3545", Urgent: "#fd7e14", High: "#ffc107",
            Medium: "#17a2b8", Low: "#6c757d", Lowest: "#adb5bd",
        };
        const TYPE_ICON = { Bug: "🐛", Story: "📖", Epic: "⚡", Improvement: "✨", Task: "✅" };

        const frag = document.createDocumentFragment();

        // Header cell
        const hCell       = document.createElement("div");
        hCell.className   = "abp-fcol-header-cell";
        hCell.textContent = "Task";
        frag.appendChild(hCell);

        // Row cells
        (tasks || []).forEach((t, idx) => {
            const color  = PRIORITY_COLOR[t.priority] || "#6c757d";
            const icon   = TYPE_ICON[t.task_type]     || "✅";
            const cell   = document.createElement("div");
            cell.className        = "abp-fcol-row-cell";
            cell.title            = t.name;
            cell.style.background = idx % 2 === 0 ? "#ffffff" : "#f5f5f5";
            cell.innerHTML = `
                <span class="abp-fcol-priority-dot" style="background:${color}"></span>
                <span class="abp-fcol-icon">${icon}</span>
                <span class="abp-fcol-label">${frappe.utils.escape_html(t.name)}</span>
            `;
            cell.addEventListener("click", () => frappe.set_route("Form", "ABP Task", t.id));
            frag.appendChild(cell);
        });

        const col = document.getElementById("abp-gantt-frozen-col");
        if (col) {
            col.innerHTML  = "";
            col.style.width    = colW + "px";
            col.style.minWidth = colW + "px";
            col.appendChild(frag);
        }

        // Push SVG right so it doesn't hide under frozen col
        const svg = document.getElementById("abp-gantt-svg");
        if (svg) svg.style.marginLeft = "0";  // scroll area already offset by marginLeft
    }

    _teardown_freeze() {
        const scrollEl = document.getElementById("abp-gantt-scroll");
        if (scrollEl && this._freeze_handler) {
            scrollEl.removeEventListener("scroll", this._freeze_handler);
            this._freeze_handler = null;
        }
    }

    // ── Legend ────────────────────────────────────────────────────────────────
    render_legend(tasks) {
        const color_map = { Critical: "#dc3545", Urgent: "#fd7e14", High: "#ffc107", Medium: "#17a2b8", Low: "#6c757d", Lowest: "#adb5bd" };
        const priorities = [...new Set(tasks.map(t => t.priority).filter(Boolean))];
        const items = priorities.map(p =>
            `<span class="abp-legend-item">
                <span class="abp-legend-dot" style="background:${color_map[p]||"#aaa"}"></span>${p}
            </span>`).join("");
        const done = tasks.filter(t => t.status === "Done").length;
        const pct  = tasks.length ? Math.round(done / tasks.length * 100) : 0;

        $("#abp-gantt-legend").html(`
            <div class="abp-gantt-legend-bar">
                <div class="abp-legend-items">${items}</div>
                <div class="abp-gantt-progress-summary">
                    <div class="abp-gantt-progress-bar-wrap">
                        <div class="abp-gantt-progress-fill" style="width:${pct}%"></div>
                    </div>
                    <span class="abp-gantt-pct">${done}/${tasks.length} done (${pct}%)</span>
                </div>
            </div>`);
    }
}
