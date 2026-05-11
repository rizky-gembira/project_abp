// ── ABP Shared Filter Bar ────────────────────────────────────────────────────
// Reusable filter widget: Department + Fiscal Year + Project
// Usage:
//   const bar = new ABPFilterBar(options);
//   bar.on_change = (filters) => { /* filters = {department, fiscal_year, project} */ };
//   bar.mount("#my-container");

class ABPFilterBar {
    constructor(opts = {}) {
        this.show_project  = opts.show_project  !== false;  // default true
        this.show_dept     = opts.show_dept     !== false;
        this.show_fy       = opts.show_fy       !== false;
        this.on_change     = opts.on_change     || (() => {});

        this.filters = { department: "", fiscal_year: "", project: "" };
        this._meta   = null;
        this._el     = null;
    }

    // ── Mount into a DOM selector or element ──────────────────────────────────
    mount(container) {
        const el = typeof container === "string"
            ? document.querySelector(container)
            : container;
        if (!el) return;
        this._el = el;
        this._render_loading();
        this._load_meta();
    }

    // ── Fetch department + fiscal year options ────────────────────────────────
    _load_meta() {
        frappe.call({
            method: "project_abp.project_abp.page.abp_filters.abp_filters.get_filter_meta",
            callback: r => {
                this._meta = r.message || { departments: [], fiscal_years: [] };
                this._render();
            },
        });
    }

    // ── Render skeleton while loading ────────────────────────────────────────
    _render_loading() {
        if (!this._el) return;
        this._el.innerHTML = `<div class="abpfb-wrap abpfb-loading"><span class="abpfb-spin"></span> Loading filters…</div>`;
    }

    // ── Render filter bar ─────────────────────────────────────────────────────
    _render() {
        if (!this._el || !this._meta) return;

        const { departments, fiscal_years } = this._meta;

        const deptOpts = departments.map(d =>
            `<option value="${this._esc(d)}">${this._esc(d)}</option>`).join("");

        const fyOpts = fiscal_years.map(fy =>
            `<option value="${this._esc(fy.name)}">${this._esc(fy.name)}</option>`).join("");

        this._el.innerHTML = `
            <div class="abpfb-wrap">
                ${this.show_dept ? `
                <div class="abpfb-group">
                    <label class="abpfb-label">
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                            <path d="M2 13V6l6-4 6 4v7H10V9H6v4H2z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
                        </svg>
                        Department
                    </label>
                    <div class="abpfb-select-wrap">
                        <select class="abpfb-select" id="abpfb-dept">
                            <option value="">All Departments</option>
                            ${deptOpts}
                        </select>
                        <svg class="abpfb-chevron" width="10" height="10" viewBox="0 0 10 10">
                            <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                        </svg>
                    </div>
                </div>` : ""}

                ${this.show_fy ? `
                <div class="abpfb-group">
                    <label class="abpfb-label">
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                            <rect x="1" y="3" width="14" height="11" rx="2" stroke="currentColor" stroke-width="1.4"/>
                            <path d="M1 7h14M5 1v4M11 1v4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                        </svg>
                        Fiscal Year
                    </label>
                    <div class="abpfb-select-wrap">
                        <select class="abpfb-select" id="abpfb-fy">
                            <option value="">All Years</option>
                            ${fyOpts}
                        </select>
                        <svg class="abpfb-chevron" width="10" height="10" viewBox="0 0 10 10">
                            <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                        </svg>
                    </div>
                </div>` : ""}

                ${this.show_project ? `
                <div class="abpfb-group">
                    <label class="abpfb-label">
                        <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                            <rect x="1" y="1" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.4"/>
                            <rect x="9" y="1" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.4"/>
                            <rect x="1" y="9" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.4"/>
                            <rect x="9" y="9" width="6" height="6" rx="1.5" stroke="currentColor" stroke-width="1.4"/>
                        </svg>
                        Project
                    </label>
                    <div class="abpfb-select-wrap" id="abpfb-proj-wrap">
                        <select class="abpfb-select" id="abpfb-proj">
                            <option value="">All Projects</option>
                        </select>
                        <svg class="abpfb-chevron" width="10" height="10" viewBox="0 0 10 10">
                            <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                        </svg>
                    </div>
                </div>` : ""}

                <div class="abpfb-spacer"></div>

                <button class="abpfb-clear ${this._has_filters() ? "" : "abpfb-clear-hidden"}" id="abpfb-clear">
                    <svg width="11" height="11" viewBox="0 0 11 11">
                        <path d="M1 1l9 9M10 1L1 10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                    </svg>
                    Clear filters
                </button>

                <div class="abpfb-active-tags" id="abpfb-tags"></div>
            </div>
        `;

        this._bind();
        this._refresh_project_list();
        this._render_tags();
    }

    // ── Bind events ───────────────────────────────────────────────────────────
    _bind() {
        const dept  = this._el.querySelector("#abpfb-dept");
        const fy    = this._el.querySelector("#abpfb-fy");
        const proj  = this._el.querySelector("#abpfb-proj");
        const clear = this._el.querySelector("#abpfb-clear");

        if (dept) {
            dept.value = this.filters.department;
            dept.addEventListener("change", () => {
                this.filters.department = dept.value;
                this.filters.project    = "";   // reset project when dept changes
                this._refresh_project_list();
                this._on_change();
            });
        }

        if (fy) {
            fy.value = this.filters.fiscal_year;
            fy.addEventListener("change", () => {
                this.filters.fiscal_year = fy.value;
                this.filters.project     = "";
                this._refresh_project_list();
                this._on_change();
            });
        }

        if (proj) {
            proj.value = this.filters.project;
            proj.addEventListener("change", () => {
                this.filters.project = proj.value;
                this._on_change();
            });
        }

        if (clear) {
            clear.addEventListener("click", () => this.clear());
        }
    }

    // ── Refresh project dropdown based on dept + fy ───────────────────────────
    _refresh_project_list() {
        const projSel = this._el && this._el.querySelector("#abpfb-proj");
        if (!projSel) return;

        const prev = this.filters.project;

        frappe.call({
            method: "frappe.client.get_list",
            args: {
                doctype: "ABP Project",
                filters: this._build_proj_filters(),
                fields:  ["name", "project_name"],
                order_by: "project_name asc",
                limit:   200,
            },
            callback: r => {
                const projects = r.message || [];
                projSel.innerHTML = `<option value="">All Projects</option>` +
                    projects.map(p =>
                        `<option value="${this._esc(p.name)}">${this._esc(p.project_name)}</option>`
                    ).join("");

                // Restore previous selection if still valid
                if (prev && projects.find(p => p.name === prev)) {
                    projSel.value = prev;
                } else {
                    this.filters.project = "";
                }
            },
        });
    }

    _build_proj_filters() {
        const f = { status: ["not in", ["Cancelled"]] };
        if (this.filters.department) f.department   = this.filters.department;
        // fiscal year overlap filtering is done server-side; here just dept
        return f;
    }

    // ── Active filter tags ────────────────────────────────────────────────────
    _render_tags() {
        const tagsEl = this._el && this._el.querySelector("#abpfb-tags");
        const clearEl = this._el && this._el.querySelector("#abpfb-clear");
        if (!tagsEl) return;

        const tags = [];
        if (this.filters.department)  tags.push({ key: "department",  label: `Dept: ${this.filters.department}` });
        if (this.filters.fiscal_year) tags.push({ key: "fiscal_year", label: `FY: ${this.filters.fiscal_year}` });
        if (this.filters.project)     tags.push({ key: "project",     label: `Project: ${this.filters.project}` });

        tagsEl.innerHTML = tags.map(t => `
            <span class="abpfb-tag" data-key="${t.key}">
                ${this._esc(t.label)}
                <button class="abpfb-tag-x" data-key="${t.key}">×</button>
            </span>`).join("");

        if (clearEl) clearEl.classList.toggle("abpfb-clear-hidden", tags.length === 0);

        tagsEl.querySelectorAll(".abpfb-tag-x").forEach(btn => {
            btn.addEventListener("click", e => {
                e.stopPropagation();
                const key = btn.dataset.key;
                this.filters[key] = "";
                if (key === "department" || key === "fiscal_year") {
                    this.filters.project = "";
                    this._refresh_project_list();
                }
                this._re_sync_selects();
                this._on_change();
            });
        });
    }

    // ── Re-sync select values after programmatic change ───────────────────────
    _re_sync_selects() {
        ["dept","fy","proj"].forEach(id => {
            const el = this._el && this._el.querySelector(`#abpfb-${id}`);
            if (!el) return;
            const key = id === "dept" ? "department" : id === "fy" ? "fiscal_year" : "project";
            el.value = this.filters[key] || "";
        });
        this._render_tags();
    }

    // ── Notify parent ─────────────────────────────────────────────────────────
    _on_change() {
        this._render_tags();
        this.on_change({ ...this.filters });
    }

    // ── Public: clear all filters ─────────────────────────────────────────────
    clear() {
        this.filters = { department: "", fiscal_year: "", project: "" };
        this._re_sync_selects();
        this._refresh_project_list();
        this._on_change();
    }

    // ── Public: set a filter value programmatically ───────────────────────────
    set_filter(key, value) {
        this.filters[key] = value;
        this._re_sync_selects();
        if (key === "department" || key === "fiscal_year") this._refresh_project_list();
        this._on_change();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────
    _has_filters() {
        return !!(this.filters.department || this.filters.fiscal_year || this.filters.project);
    }
    _esc(s) {
        return (s || "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    }
}

// Make globally available
window.ABPFilterBar = ABPFilterBar;
