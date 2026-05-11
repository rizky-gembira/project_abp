// ── ABP List View v2.0 ────────────────────────────────────────────────────────
// Clean Jira-style list view: grouped by project, collapsible, inline edit

frappe.pages["abp-list"].on_page_load = function (wrapper) {
    const page = frappe.ui.make_app_page({
        parent: wrapper,
        title: "Project List",
        single_column: true,
    });
    frappe.abp_list = new ABPListView(page, wrapper);
};

class ABPListView {
    constructor(page, wrapper) {
        this.page     = page;
        this.wrapper  = wrapper;
        this.$el      = $(wrapper).find(".page-content");
        this.data     = null;
        this.collapsed = new Set();
        this.filters  = { project:"", status:"", priority:"", assignee:"", search:"" };

        this.setup_toolbar();
        this.render_shell();
        this.load_data();
    }

    setup_toolbar() {
        this.search_f = this.page.add_field({
            label:"Search", fieldtype:"Data", fieldname:"search", placeholder:"Search tasks…",
            change: frappe.utils.debounce(() => { this.filters.search = this.search_f.get_value(); this.load_data(); }, 380),
        });
        this.proj_f = this.page.add_field({
            label:"Project", fieldtype:"Link", fieldname:"project", options:"ABP Project",
            change: () => { this.filters.project = this.proj_f.get_value(); this.load_data(); },
        });
        this.status_f = this.page.add_field({
            label:"Status", fieldtype:"Select", fieldname:"status",
            options:"\nOpen\nIn Progress\nIn Review\nDone\nCancelled",
            change: () => { this.filters.status = this.status_f.get_value(); this.load_data(); },
        });
        this.priority_f = this.page.add_field({
            label:"Priority", fieldtype:"Select", fieldname:"priority",
            options:"\nLowest\nLow\nMedium\nHigh\nUrgent\nCritical",
            change: () => { this.filters.priority = this.priority_f.get_value(); this.load_data(); },
        });
        this.page.add_button(__("Clear"), () => this.clear_filters());
        this.page.add_button(__("+ Task"), () => this.show_new_task());
    }

    clear_filters() {
        this.filters = { project:"", status:"", priority:"", assignee:"", search:"" };
        [this.search_f, this.proj_f, this.status_f, this.priority_f].forEach(f => f.set_value(""));
        this.load_data();
    }

    render_shell() {
        this.$el.html(`
            <div class="ablv-root">
                <div class="ablv-topbar" id="ablv-topbar"></div>
                <div class="ablv-table-wrap" id="ablv-table-wrap">
                    <div class="ablv-loading" id="ablv-loading">
                        <div class="ablv-spinner"></div>
                        <span>Loading…</span>
                    </div>
                </div>
            </div>
        `);
    }

    load_data() {
        document.getElementById("ablv-loading") && (document.getElementById("ablv-loading").style.display = "flex");
        const f = this.filters;
        frappe.call({
            method: "project_abp.project_abp.page.abp_list.abp_list.get_list_data",
            args: { project:f.project||null, status:f.status||null, priority:f.priority||null, assignee:f.assignee||null, search:f.search||null },
            callback: r => {
                if (r.message) { this.data = r.message; this.render(); }
            },
        });
    }

    render() {
        const { projects, total_tasks } = this.data;
        this.page.set_title(`Project List — ${total_tasks} tasks`);

        // Top summary
        const allDone = projects.reduce((s,p) => s + p.done_tasks, 0);
        const pct     = total_tasks ? Math.round(allDone/total_tasks*100) : 0;
        document.getElementById("ablv-topbar").innerHTML = `
            <div class="ablv-summary">
                <div class="ablv-sum-item">
                    <span class="ablv-sum-num">${projects.length}</span>
                    <span class="ablv-sum-lbl">Projects</span>
                </div>
                <div class="ablv-sum-divider"></div>
                <div class="ablv-sum-item">
                    <span class="ablv-sum-num">${total_tasks}</span>
                    <span class="ablv-sum-lbl">Tasks</span>
                </div>
                <div class="ablv-sum-divider"></div>
                <div class="ablv-sum-item">
                    <span class="ablv-sum-num">${allDone}</span>
                    <span class="ablv-sum-lbl">Done</span>
                </div>
                <div class="ablv-sum-divider"></div>
                <div class="ablv-sum-prog-wrap">
                    <div class="ablv-sum-prog-track">
                        <div class="ablv-sum-prog-fill" style="width:${pct}%"></div>
                    </div>
                    <span class="ablv-sum-pct">${pct}% complete</span>
                </div>
            </div>
        `;

        const wrap = document.getElementById("ablv-table-wrap");

        if (!projects.length) {
            wrap.innerHTML = `<div class="ablv-empty"><div class="ablv-empty-icon">🔍</div><p>No tasks found. Try adjusting your filters.</p></div>`;
            return;
        }

        wrap.innerHTML = "";

        // Table
        const table = document.createElement("table");
        table.className = "ablv-table";
        table.innerHTML = `
            <thead>
                <tr class="ablv-thead-row">
                    <th class="ablv-th ablv-col-name">Task</th>
                    <th class="ablv-th ablv-col-type">Type</th>
                    <th class="ablv-th ablv-col-status">Status</th>
                    <th class="ablv-th ablv-col-prio">Priority</th>
                    <th class="ablv-th ablv-col-assign">Assignee</th>
                    <th class="ablv-th ablv-col-sprint">Sprint</th>
                    <th class="ablv-th ablv-col-due">Due</th>
                    <th class="ablv-th ablv-col-prog">Progress</th>
                    <th class="ablv-th ablv-col-pts">Pts</th>
                    <th class="ablv-th ablv-col-action"></th>
                </tr>
            </thead>
        `;
        const tbody = document.createElement("tbody");
        table.appendChild(tbody);

        projects.forEach(proj => {
            // Project header row
            const isOpen = !this.collapsed.has(proj.project);
            tbody.appendChild(this.make_project_row(proj, isOpen));
            if (isOpen) {
                if (proj.tasks.length === 0) {
                    tbody.appendChild(this.make_empty_row(proj.project));
                } else {
                    proj.tasks.forEach((t, i) => tbody.appendChild(this.make_task_row(t, i)));
                    tbody.appendChild(this.make_addrow(proj.project));
                }
            }
        });

        wrap.appendChild(table);
        this.bind_events(table);
    }

    // ── Project group row ─────────────────────────────────────────────────────
    make_project_row(proj, isOpen) {
        const SCOLORS = { Open:"#64748b","In Progress":"#f97316","On Hold":"#a855f7",Completed:"#22c55e",Cancelled:"#ef4444" };
        const sc  = SCOLORS[proj.status] || "#64748b";
        const pct = proj.progress;
        const col = pct===100?"#22c55e":pct>50?"#3b82f6":"#f97316";

        const tr = document.createElement("tr");
        tr.className = "ablv-proj-row";
        tr.dataset.project = proj.project;
        tr.innerHTML = `
            <td class="ablv-proj-td" colspan="10">
                <div class="ablv-proj-inner">
                    <button class="ablv-chevron ${isOpen?"ablv-open":""}" data-project="${proj.project}">
                        <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                            <path d="M2.5 4.5L6 8L9.5 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                        </svg>
                    </button>
                    <span class="ablv-proj-folder">📁</span>
                    <a class="ablv-proj-title" href="#"
                       onclick="frappe.set_route('Form','ABP Project','${proj.project}');return false">
                       ${this.esc(proj.project_name)}
                    </a>
                    <span class="ablv-proj-badge" style="background:${sc}18;color:${sc};border:1px solid ${sc}30">
                        ${proj.status}
                    </span>
                    <div class="ablv-proj-prog-wrap">
                        <div class="ablv-proj-prog-track">
                            <div class="ablv-proj-prog-fill" style="width:${pct}%;background:${col}"></div>
                        </div>
                        <span class="ablv-proj-pct">${proj.done_tasks}/${proj.total_tasks}</span>
                    </div>
                    <button class="ablv-add-task-btn" data-project="${proj.project}">
                        <svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 1v10M1 6h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                        Add task
                    </button>
                </div>
            </td>
        `;
        return tr;
    }

    // ── Task row ──────────────────────────────────────────────────────────────
    make_task_row(t, idx) {
        const PCOLOR = { Critical:"#ef4444",Urgent:"#f97316",High:"#eab308",Medium:"#3b82f6",Low:"#64748b",Lowest:"#94a3b8" };
        const SCOLOR = { Open:"#64748b","In Progress":"#f97316","In Review":"#8b5cf6",Done:"#22c55e",Cancelled:"#ef4444" };
        const ICONS  = { Bug:"🐛",Story:"📖",Epic:"⚡",Improvement:"✨",Task:"✅" };

        const pc = PCOLOR[t.priority] || "#64748b";
        const sc = SCOLOR[t.status]   || "#64748b";
        const ic = ICONS[t.task_type] || "✅";

        const isOverdue = t.due_date && new Date(t.due_date) < new Date() && t.status !== "Done";
        const dueStr    = t.due_date ? frappe.datetime.str_to_user(t.due_date) : "";

        let prog = t.status === "Done" ? 100 : t.status === "In Review" ? 70 : t.status === "In Progress" ? 40 : 0;
        if (t.estimated_hours > 0 && t.actual_hours > 0) prog = Math.min(100, Math.round(t.actual_hours / t.estimated_hours * 100));
        const progColor = prog === 100 ? "#22c55e" : "#3b82f6";

        const assigneeHtml = t.assigned_to
            ? `<div class="ablv-avatar" title="${this.esc(t.assigned_to)}">${t.assigned_to.charAt(0).toUpperCase()}</div><span class="ablv-assign-name">${this.esc(t.assigned_to.split("@")[0])}</span>`
            : `<span class="ablv-muted">—</span>`;

        const sprintHtml = t.sprint
            ? `<span class="ablv-sprint-tag">${this.esc(t.sprint)}</span>`
            : `<span class="ablv-muted">—</span>`;

        const tr = document.createElement("tr");
        tr.className   = "ablv-task-row" + (idx % 2 === 0 ? "" : " ablv-row-alt");
        tr.dataset.task = t.name;
        tr.innerHTML = `
            <td class="ablv-td ablv-col-name">
                <div class="ablv-name-cell">
                    <span class="ablv-prio-stripe" style="background:${pc}"></span>
                    <span class="ablv-type-icon">${ic}</span>
                    <span class="ablv-task-name" title="${this.esc(t.title)}">${this.esc(t.title)}</span>
                    <span class="ablv-task-id">${t.name}</span>
                </div>
            </td>
            <td class="ablv-td ablv-col-type">
                <span class="ablv-type-tag">${t.task_type || "Task"}</span>
            </td>
            <td class="ablv-td ablv-col-status">
                <span class="ablv-status-tag" style="background:${sc}15;color:${sc};border-color:${sc}35"
                      data-field="status" data-task="${t.name}">
                    <span class="ablv-status-dot" style="background:${sc}"></span>
                    ${t.status}
                </span>
            </td>
            <td class="ablv-td ablv-col-prio">
                <span class="ablv-prio-tag" style="color:${pc}" data-field="priority" data-task="${t.name}">
                    <span class="ablv-prio-dot" style="background:${pc}"></span>
                    ${t.priority || "—"}
                </span>
            </td>
            <td class="ablv-td ablv-col-assign">
                <div class="ablv-assign-cell">${assigneeHtml}</div>
            </td>
            <td class="ablv-td ablv-col-sprint">${sprintHtml}</td>
            <td class="ablv-td ablv-col-due">
                ${dueStr ? `<span class="${isOverdue ? "ablv-overdue" : "ablv-due"}">${isOverdue?"⚠ ":""}${dueStr}</span>` : `<span class="ablv-muted">—</span>`}
            </td>
            <td class="ablv-td ablv-col-prog">
                <div class="ablv-prog-row">
                    <div class="ablv-prog-track">
                        <div class="ablv-prog-fill" style="width:${prog}%;background:${progColor}"></div>
                    </div>
                    <span class="ablv-prog-num">${prog}%</span>
                </div>
            </td>
            <td class="ablv-td ablv-col-pts">
                ${t.story_points ? `<span class="ablv-pts">${t.story_points}</span>` : `<span class="ablv-muted">—</span>`}
            </td>
            <td class="ablv-td ablv-col-action">
                <button class="ablv-open-btn" data-task="${t.name}" title="Open">
                    <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
                        <path d="M2 11L11 2M11 2H6M11 2V7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
                    </svg>
                </button>
            </td>
        `;
        return tr;
    }

    make_empty_row(project) {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td colspan="10" class="ablv-empty-row">No tasks yet — <a href="#" class="ablv-add-task-btn" data-project="${project}">add one</a></td>`;
        return tr;
    }

    make_addrow(project) {
        const tr = document.createElement("tr");
        tr.className = "ablv-addrow";
        tr.innerHTML = `
            <td colspan="10">
                <button class="ablv-addrow-btn ablv-add-task-btn" data-project="${project}">
                    <svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 1v10M1 6h10" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
                    Add task
                </button>
            </td>
        `;
        return tr;
    }

    // ── Events ────────────────────────────────────────────────────────────────
    bind_events(table) {
        // Collapse
        table.addEventListener("click", e => {
            const btn = e.target.closest(".ablv-chevron");
            if (btn) {
                const p = btn.dataset.project;
                this.collapsed.has(p) ? this.collapsed.delete(p) : this.collapsed.add(p);
                this.render();
                return;
            }

            // Open task
            const openBtn = e.target.closest(".ablv-open-btn");
            if (openBtn) { frappe.set_route("Form","ABP Task", openBtn.dataset.task); return; }

            // Task row click
            const taskRow = e.target.closest(".ablv-task-row");
            if (taskRow && !e.target.closest("[data-field],[data-task],.ablv-open-btn")) {
                frappe.set_route("Form","ABP Task", taskRow.dataset.task);
                return;
            }

            // Add task
            const addBtn = e.target.closest(".ablv-add-task-btn");
            if (addBtn) { this.show_new_task(addBtn.dataset.project); return; }
        });

        // Inline edit — status / priority
        table.addEventListener("click", e => {
            const el = e.target.closest("[data-field]");
            if (!el) return;
            e.stopPropagation();
            this.show_inline_pop(el, el.dataset.field, el.dataset.task);
        });
    }

    show_inline_pop(anchor, field, taskName) {
        document.querySelectorAll(".ablv-pop").forEach(p => p.remove());
        const opts = field === "status"
            ? ["Open","In Progress","In Review","Done","Cancelled"]
            : ["Lowest","Low","Medium","High","Urgent","Critical"];

        const SCOLOR = { Open:"#64748b","In Progress":"#f97316","In Review":"#8b5cf6",Done:"#22c55e",Cancelled:"#ef4444" };
        const PCOLOR = { Critical:"#ef4444",Urgent:"#f97316",High:"#eab308",Medium:"#3b82f6",Low:"#64748b",Lowest:"#94a3b8" };

        const pop = document.createElement("div");
        pop.className = "ablv-pop";
        pop.innerHTML = opts.map(o => {
            const c = field === "status" ? (SCOLOR[o]||"#888") : (PCOLOR[o]||"#888");
            return `<div class="ablv-pop-item" data-val="${o}">
                <span class="ablv-pop-dot" style="background:${c}"></span>${o}
            </div>`;
        }).join("");

        document.body.appendChild(pop);
        const rect = anchor.getBoundingClientRect();
        pop.style.cssText = `top:${rect.bottom+window.scrollY+4}px;left:${rect.left+window.scrollX}px`;

        pop.addEventListener("click", e => {
            const item = e.target.closest(".ablv-pop-item");
            if (!item) return;
            const val = item.dataset.val;
            frappe.db.set_value("ABP Task", taskName, { [field]: val }).then(() => {
                frappe.show_alert({ message: `${field} → ${val}`, indicator: "green" });
                pop.remove();
                this.load_data();
            });
        });

        setTimeout(() => document.addEventListener("click", () => pop.remove(), { once: true }), 10);
    }

    show_new_task(project = null) {
        const d = new frappe.ui.Dialog({
            title: __("New Task"),
            fields: [
                { label:"Title",    fieldname:"title",    fieldtype:"Data",   reqd:1 },
                { label:"Project",  fieldname:"project",  fieldtype:"Link",   options:"ABP Project", reqd:1, default:project||"" },
                { fieldtype:"Column Break" },
                { label:"Type",     fieldname:"task_type",fieldtype:"Select", options:"Task\nBug\nStory\nEpic\nImprovement", default:"Task" },
                { label:"Priority", fieldname:"priority", fieldtype:"Select", options:"Lowest\nLow\nMedium\nHigh\nUrgent\nCritical", default:"Medium" },
                { fieldtype:"Section Break" },
                { label:"Assigned To", fieldname:"assigned_to", fieldtype:"Link", options:"User" },
                { label:"Due Date",    fieldname:"due_date",    fieldtype:"Date" },
            ],
            primary_action_label: __("Create"),
            primary_action: v => {
                d.disable_primary_action();
                frappe.call({
                    method:"frappe.client.insert",
                    args:{ doc:{ doctype:"ABP Task",...v } },
                    callback: r => {
                        if (r.message) { frappe.show_alert({message:"Task created!",indicator:"green"}); d.hide(); this.load_data(); }
                        else d.enable_primary_action();
                    },
                    error: () => d.enable_primary_action(),
                });
            },
        });
        d.show();
    }

    esc(s) { return (s||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
}
